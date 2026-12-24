import { unzipSync, strFromU8 } from 'fflate';
import { detectAmountOutliers } from '@/services/audit/auditRules';
import { normalizeLegacyCategory } from '@/services/legacy/legacyCategories';
import {
  buildDeterministicTxId,
  computeFiscalPeriod,
  formatBillingMonth,
  formatIsoDate,
  parseBrlNumber,
  round2,
  stripDiacritics,
} from '@/services/pdf/pdfUtils';
import type {
  CachedParsedFile,
  AuditFlag,
  RawParsedTransaction,
  TransactionInstallment,
  TransactionSource,
} from '@/types/schemas';

const TAB_SOURCE_MAP: Record<string, TransactionSource> = {
  bradesco: 'bradesco',
  santander: 'santander_account',
  'cartao santander': 'santander_card',
};

function colRefToIndex(ref: string): number {
  const letters = ref.match(/^[A-Z]+/)?.[0] ?? 'A';
  let idx = 0;
  for (let i = 0; i < letters.length; i += 1) {
    idx = idx * 26 + (letters.charCodeAt(i) - 64);
  }
  return idx - 1;
}

/**
 * Converte serial de data do Excel em YYYY-MM-DD usando UTC para evitar
 * deslocamento de -1 dia no fuso horário do Brasil.
 */
function parseExcelDate(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    const num = Number.parseFloat(trimmed);
    if (num > 40000 && num < 60000) {
      const utcMs = Date.UTC(1899, 11, 30) + Math.floor(num) * 86_400_000;
      const d = new Date(utcMs);
      return formatIsoDate(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
    }
  }

  const brMatch = trimmed.match(/^(\d{2})\/(\d{2})\/(\d{2,4})/);
  if (brMatch) {
    const day = Number(brMatch[1]);
    const month1 = Number(brMatch[2]);
    let year = Number(brMatch[3]);
    if (year < 100) year += 2000;
    if (day >= 1 && day <= 31 && month1 >= 1 && month1 <= 12) {
      return formatIsoDate(year, month1 - 1, day);
    }
  }

  const isoMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  }

  return null;
}

function parseInstallment(raw: string): TransactionInstallment | undefined {
  const match = raw.trim().match(/^(\d{1,2})\s*\/\s*(\d{1,2})$/);
  if (!match) return undefined;
  const current = Number(match[1]);
  const total = Number(match[2]);
  if (current >= 1 && total >= current && total <= 60) {
    return { current, total };
  }
  return undefined;
}

function parseXml(xmlText: string): Document {
  const parser = new DOMParser();
  return parser.parseFromString(xmlText, 'application/xml');
}

function findZipEntry(files: Record<string, Uint8Array>, target: string): Uint8Array | undefined {
  const cleaned = target.replace(/^\/+/, '').replace(/^\.\.\//, '');
  return files[cleaned] ?? files[`xl/${cleaned}`] ?? files[cleaned.replace(/^xl\//, '')];
}

function readSharedStrings(files: Record<string, Uint8Array>): string[] {
  const bytes = files['xl/sharedStrings.xml'];
  if (!bytes) return [];
  const doc = parseXml(strFromU8(bytes));
  const items = doc.getElementsByTagName('si');
  const result: string[] = [];
  for (let i = 0; i < items.length; i += 1) {
    const tNodes = items[i].getElementsByTagName('t');
    let text = '';
    for (let j = 0; j < tNodes.length; j += 1) {
      text += tNodes[j].textContent ?? '';
    }
    result.push(text);
  }
  return result;
}

const BUILTIN_DATE_FMT_IDS = new Set<number>([
  14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 45, 46, 47, 50, 51,
  52, 53, 54, 55, 56, 57, 58,
]);

/** Índices `s=` (cellXfs) cujo formato numérico representa data/hora. */
function readDateStyleIndexes(files: Record<string, Uint8Array>): Set<number> {
  const result = new Set<number>();
  const bytes = files['xl/styles.xml'];
  if (!bytes) return result;
  const doc = parseXml(strFromU8(bytes));

  const customDateFmtIds = new Set<number>();
  const fmts = doc.getElementsByTagName('numFmt');
  for (let i = 0; i < fmts.length; i += 1) {
    const id = Number(fmts[i].getAttribute('numFmtId'));
    const code = (fmts[i].getAttribute('formatCode') ?? '')
      .replace(/"[^"]*"/g, '')
      .replace(/\\./g, '')
      .replace(/\[[^\]]*\]/g, '');
    if (/[dmyDMY]/.test(code) && !/[0#]/.test(code)) customDateFmtIds.add(id);
  }

  const cellXfs = doc.getElementsByTagName('cellXfs')[0];
  if (!cellXfs) return result;
  const xfs = cellXfs.getElementsByTagName('xf');
  for (let i = 0; i < xfs.length; i += 1) {
    const fmtId = Number(xfs[i].getAttribute('numFmtId') ?? '0');
    if (BUILTIN_DATE_FMT_IDS.has(fmtId) || customDateFmtIds.has(fmtId)) result.add(i);
  }
  return result;
}

interface SheetRowMeta {
  /** Número da linha na planilha (1-indexado), para o relatório de auditoria. */
  excelRow: number;
  /** Colunas cujo formato é data (valor monetário lido como data = erro de digitação). */
  dateCols: Set<number>;
}

function readSheetRows(
  sheetBytes: Uint8Array,
  sharedStrings: string[],
  dateStyles: Set<number>,
): { rows: string[][]; meta: SheetRowMeta[] } {
  const doc = parseXml(strFromU8(sheetBytes));
  const rowNodes = doc.getElementsByTagName('row');
  const rows: string[][] = [];
  const meta: SheetRowMeta[] = [];

  for (let i = 0; i < rowNodes.length; i += 1) {
    const cells = rowNodes[i].getElementsByTagName('c');
    const values: string[] = [];
    const dateCols = new Set<number>();
    let hasContent = false;

    for (let j = 0; j < cells.length; j += 1) {
      const cell = cells[j];
      const ref = cell.getAttribute('r') ?? '';
      const colIdx = ref ? colRefToIndex(ref) : j;
      const cellType = cell.getAttribute('t');
      const styleIdx = Number(cell.getAttribute('s') ?? '-1');
      if (dateStyles.has(styleIdx) && cellType !== 's' && cellType !== 'inlineStr') {
        dateCols.add(colIdx);
      }

      let val = '';
      if (cellType === 'inlineStr') {
        const tNodes = cell.getElementsByTagName('t');
        for (let k = 0; k < tNodes.length; k += 1) {
          val += tNodes[k].textContent ?? '';
        }
      } else {
        const vNode = cell.getElementsByTagName('v')[0];
        if (vNode?.textContent !== null && vNode?.textContent !== undefined) {
          val = cellType === 's' ? (sharedStrings[Number(vNode.textContent)] ?? '') : vNode.textContent;
        }
      }

      values[colIdx] = val;
      if (val.trim().length > 0) hasContent = true;
    }

    if (hasContent) {
      for (let idx = 0; idx < values.length; idx += 1) {
        if (values[idx] === undefined) values[idx] = '';
      }
      rows.push(values);
      meta.push({ excelRow: Number(rowNodes[i].getAttribute('r') ?? i + 1), dateCols });
    }
  }

  return { rows, meta };
}

function parseNumericCell(raw: string): number {
  const trimmed = raw.trim();
  if (!trimmed) return NaN;
  // Valores exportados do XLSX podem vir como float JS padrão ("-1239.16") ou BR ("1.239,16")
  if (trimmed.includes(',')) {
    return parseBrlNumber(trimmed);
  }
  const n = Number.parseFloat(trimmed);
  return Number.isFinite(n) ? n : NaN;
}

export interface LegacyXlsxMeta {
  fileId: string;
  fileName: string;
  folderId: string;
  modifiedTime: string;
  fiscalStartDay?: number;
}

/**
 * Lê o arquivo .xlsx exportado da planilha `Historico-Legado-2019-2025` e gera
 * 3 registros `CachedParsedFile` (`bradesco`, `santander_account`, `santander_card`),
 * ignorando abas auxiliares como `Cópia de Santander` e `Metas`.
 */
export function parseLegacyXlsx(
  buffer: ArrayBuffer | Uint8Array,
  meta: LegacyXlsxMeta,
): CachedParsedFile[] {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const unzipped = unzipSync(bytes);
  const sharedStrings = readSharedStrings(unzipped);
  const dateStyles = readDateStyleIndexes(unzipped);

  const wbBytes = unzipped['xl/workbook.xml'];
  const relsBytes = unzipped['xl/_rels/workbook.xml.rels'];
  if (!wbBytes || !relsBytes) {
    throw new Error('Planilha legado inválida: estrutura XML não encontrada.');
  }

  const wbDoc = parseXml(strFromU8(wbBytes));
  const relsDoc = parseXml(strFromU8(relsBytes));

  const relTargets = new Map<string, string>();
  const relNodes = relsDoc.getElementsByTagName('Relationship');
  for (let i = 0; i < relNodes.length; i += 1) {
    const id = relNodes[i].getAttribute('Id');
    const target = relNodes[i].getAttribute('Target');
    if (id && target) relTargets.set(id, target);
  }

  const fiscalStartDay = meta.fiscalStartDay ?? 16;
  const results: CachedParsedFile[] = [];
  const sheetNodes = wbDoc.getElementsByTagName('sheet');

  for (let i = 0; i < sheetNodes.length; i += 1) {
    const sheetEl = sheetNodes[i];
    const sheetName = sheetEl.getAttribute('name') ?? '';
    const normName = stripDiacritics(sheetName).toLowerCase().trim();
    const source = TAB_SOURCE_MAP[normName];
    if (!source) continue; // Ignora `Cópia de Santander`, `Metas`, etc.

    const rId =
      sheetEl.getAttribute('r:id') ??
      sheetEl.getAttributeNS(
        'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
        'id',
      );
    const target = rId ? relTargets.get(rId) : undefined;
    if (!target) continue;

    const sheetBytes = findZipEntry(unzipped, target);
    if (!sheetBytes) continue;

    const { rows, meta: rowMeta } = readSheetRows(sheetBytes, sharedStrings, dateStyles);
    if (rows.length < 2) continue;

    const headers = rows[0].map((h) => stripDiacritics(h).toLowerCase().trim());
    const idx = {
      date: headers.findIndex((h) => h.includes('data')),
      type: headers.findIndex((h) => h === 'tipo'),
      desc: headers.findIndex((h) => h.includes('desc')),
      cat: headers.findIndex((h) => h.includes('categ')),
      val: headers.findIndex((h) => h.includes('valor')),
      installment: headers.findIndex((h) => h.includes('parcela')),
      balance: headers.findIndex((h) => h.includes('saldo')),
    };
    if (idx.date === -1 || idx.val === -1) continue;

    const occurrenceMap = new Map<string, number>();
    const transactions: RawParsedTransaction[] = [];
    const excelRows: number[] = [];
    let latestDate = '';
    let latestBalance: number | undefined;
    let parsedCredits = 0;
    let parsedDebits = 0;

    for (let r = 1; r < rows.length; r += 1) {
      const row = rows[r];
      const dateIso = parseExcelDate(row[idx.date] ?? '');
      if (!dateIso) continue;

      let rawVal = parseNumericCell(row[idx.val] ?? '');
      if (!Number.isFinite(rawVal) || rawVal === 0) continue;

      // Auditoria: valor monetário gravado em célula formatada como DATA (ex.: "13.11" lido
      // como 13/nov). Nunca vira dinheiro bruto: reconstruímos o valor sugerido dia,mês.
      let audit: AuditFlag | undefined;
      if (rowMeta[r]?.dateCols.has(idx.val)) {
        const asDate = parseExcelDate(String(rawVal));
        const sign = rawVal < 0 ? -1 : 1;
        const suggested = asDate
          ? sign * (Number(asDate.slice(8, 10)) + Number(asDate.slice(5, 7)) / 100)
          : 0;
        audit = {
          reason: 'date_format',
          sheetName,
          excelRow: rowMeta[r].excelRow,
          rawValue: `${asDate ? asDate.split('-').reverse().join('/') : String(rawVal)} (célula formatada como data)`,
        };
        rawVal = suggested !== 0 ? suggested : 0.01;
      }

      const typeLabel = idx.type >= 0 ? stripDiacritics(row[idx.type] ?? '').toLowerCase() : '';
      let type: 'income' | 'expense';
      if (typeLabel.includes('receita')) {
        type = 'income';
      } else if (typeLabel.includes('gasto') || typeLabel.includes('despesa')) {
        type = 'expense';
      } else if (source === 'santander_card') {
        type = rawVal > 0 ? 'expense' : 'income';
      } else {
        type = rawVal >= 0 ? 'income' : 'expense';
      }

      const amount = round2(Math.abs(rawVal));
      if (type === 'income') parsedCredits += amount;
      else parsedDebits += amount;

      const description = (idx.desc >= 0 ? (row[idx.desc] ?? '') : '').trim() || 'Registro Legado';
      const legacyCategory = idx.cat >= 0 ? (row[idx.cat] ?? '').trim() || undefined : undefined;
      const installment =
        idx.installment >= 0 ? parseInstallment(row[idx.installment] ?? '') : undefined;

      let balanceAfter: number | undefined;
      if (idx.balance >= 0 && !rowMeta[r]?.dateCols.has(idx.balance)) {
        const b = parseNumericCell(row[idx.balance] ?? '');
        if (Number.isFinite(b)) {
          balanceAfter = round2(b);
        }
      }

      // Para cartão legado, usa ciclo 16→15 para alinhar com as faturas mensais
      const billing =
        source === 'santander_card'
          ? computeFiscalPeriod(dateIso, fiscalStartDay, 'bradesco')
          : {
              fiscalYear: Number(dateIso.slice(0, 4)),
              fiscalMonth: Number(dateIso.slice(5, 7)) - 1,
            };
      const billingMonth = formatBillingMonth(billing.fiscalYear, billing.fiscalMonth);

      const occKey = `${dateIso}|${description.toLowerCase()}|${amount.toFixed(2)}|${type}`;
      const occurrenceIndex = occurrenceMap.get(occKey) ?? 0;
      occurrenceMap.set(occKey, occurrenceIndex + 1);

      const id = `leg_${buildDeterministicTxId(
        source,
        dateIso,
        description,
        amount,
        type,
        occurrenceIndex,
      )}`;

      transactions.push({
        id,
        date: dateIso,
        billingMonth,
        description,
        amount,
        balanceAfter,
        type,
        source,
        legacyCategory,
        origin: 'legacy_sheet',
        installment,
        sourceFileId: `legacy_sheet:${source}`,
        sourceFileName: `${meta.fileName} (${sheetName})`,
        occurrenceIndex,
        audit,
        sequence: r,
      });
      excelRows.push(rowMeta[r].excelRow);

      if (dateIso >= latestDate) {
        latestDate = dateIso;
        if (balanceAfter !== undefined) latestBalance = balanceAfter;
      }
    }

    if (transactions.length === 0) continue;

    // Auditoria 2: valores muito acima do esperado (limite absoluto ou vs. mediana da categoria)
    const outliers = detectAmountOutliers(
      transactions
        .map((t, i) => ({
          index: i,
          amount: t.amount,
          category: normalizeLegacyCategory(t.legacyCategory).category ?? t.legacyCategory ?? '',
          skip: normalizeLegacyCategory(t.legacyCategory).forceIgnore || t.audit !== undefined,
        }))
        .filter((item) => !item.skip),
    );
    for (const o of outliers) {
      transactions[o.index].audit = {
        reason: o.reason,
        sheetName,
        excelRow: excelRows[o.index],
        rawValue: `R$ ${transactions[o.index].amount.toFixed(2).replace('.', ',')}`,
        categoryMedian: o.categoryMedian,
      };
    }

    const refYear = Number(latestDate.slice(0, 4));
    const refMonth = Number(latestDate.slice(5, 7)) - 1;

    results.push({
      fileId: `legacy_sheet:${source}`,
      fileName: `${meta.fileName} · ${sheetName}`,
      folderId: meta.folderId,
      source,
      origin: 'legacy_sheet',
      modifiedTime: meta.modifiedTime,
      referenceYear: refYear,
      referenceMonth: refMonth,
      billingMonth: formatBillingMonth(refYear, refMonth),
      closingBalance: latestBalance,
      checksum: {
        matched: true,
        parsedCredits: round2(parsedCredits),
        parsedDebits: round2(parsedDebits),
        parsedBalance: latestBalance,
        notes: `Importado da aba "${sheetName}" (histórico legado).`,
      },
      transactions,
      parsedAt: new Date().toISOString(),
    });
  }

  return results;
}

import { unzipSync, strFromU8 } from 'fflate';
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

function readSheetRows(
  sheetBytes: Uint8Array,
  sharedStrings: string[],
): string[][] {
  const doc = parseXml(strFromU8(sheetBytes));
  const rowNodes = doc.getElementsByTagName('row');
  const rows: string[][] = [];

  for (let i = 0; i < rowNodes.length; i += 1) {
    const cells = rowNodes[i].getElementsByTagName('c');
    const values: string[] = [];
    let hasContent = false;

    for (let j = 0; j < cells.length; j += 1) {
      const cell = cells[j];
      const ref = cell.getAttribute('r') ?? '';
      const colIdx = ref ? colRefToIndex(ref) : j;
      const cellType = cell.getAttribute('t');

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
    }
  }

  return rows;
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

    const rows = readSheetRows(sheetBytes, sharedStrings);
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
    let latestDate = '';
    let latestBalance: number | undefined;
    let parsedCredits = 0;
    let parsedDebits = 0;

    for (let r = 1; r < rows.length; r += 1) {
      const row = rows[r];
      const dateIso = parseExcelDate(row[idx.date] ?? '');
      if (!dateIso) continue;

      const rawVal = parseNumericCell(row[idx.val] ?? '');
      if (!Number.isFinite(rawVal) || rawVal === 0) continue;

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
      if (idx.balance >= 0) {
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
      });

      if (dateIso >= latestDate) {
        latestDate = dateIso;
        if (balanceAfter !== undefined) latestBalance = balanceAfter;
      }
    }

    if (transactions.length === 0) continue;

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

import { zipSync, strToU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '@/config/appConfig';
import { compareOfficialBalances, detectAmountOutliers } from '@/services/audit/auditRules';
import { applyCategorization } from '@/services/categorizer/categorizer';
import { parseLegacyXlsx } from '@/services/legacy/xlsxParser';
import type { CachedParsedFile, RawParsedTransaction } from '@/types/schemas';

/** Planilha mínima: aba "Cartão Santander" com 1 valor em célula formatada como data (s="1"). */
function buildCardXlsxWithDateCell(): Uint8Array {
  const strings = ['Data', 'Tipo', 'Descrição', 'Categoria', 'Valor (R$)', 'Gasto', 'UBER TRIP', 'Uber', 'PADARIA', 'Lojas'];
  const sst = `<?xml version="1.0"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${strings
    .map((s) => `<si><t>${s}</t></si>`)
    .join('')}</sst>`;
  const styles = `<?xml version="1.0"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
    <numFmts count="1"><numFmt numFmtId="164" formatCode="d.m"/></numFmts>
    <cellXfs count="3"><xf numFmtId="0"/><xf numFmtId="164"/><xf numFmtId="14"/></cellXfs></styleSheet>`;
  const wb = `<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Cartão Santander" sheetId="1" r:id="rId1"/></sheets></workbook>`;
  const rels = `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>`;
  // 46339 = 13/11/2026 (valor "13.11" lido como data); 45750 = 2025-04-02
  const sheet = `<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>
    <row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c><c r="D1" t="s"><v>3</v></c><c r="E1" t="s"><v>4</v></c></row>
    <row r="2"><c r="A2" s="2"><v>45750</v></c><c r="B2" t="s"><v>5</v></c><c r="C2" t="s"><v>6</v></c><c r="D2" t="s"><v>7</v></c><c r="E2" s="1"><v>46339</v></c></row>
    <row r="3"><c r="A3" s="2"><v>45751</v></c><c r="B3" t="s"><v>5</v></c><c r="C3" t="s"><v>8</v></c><c r="D3" t="s"><v>9</v></c><c r="E3"><v>25.5</v></c></row>
  </sheetData></worksheet>`;
  return zipSync({
    'xl/sharedStrings.xml': strToU8(sst),
    'xl/styles.xml': strToU8(styles),
    'xl/workbook.xml': strToU8(wb),
    'xl/_rels/workbook.xml.rels': strToU8(rels),
    'xl/worksheets/sheet1.xml': strToU8(sheet),
  });
}

const META = { fileId: 'f', fileName: 'Legado', folderId: 'd', modifiedTime: '2026-01-01T00:00:00Z' };

describe('Auditoria do histórico legado (v0.5.1)', () => {
  it('não converte célula de data em dinheiro: sugere dia,mês e põe em quarentena', () => {
    const files = parseLegacyXlsx(buildCardXlsxWithDateCell(), META);
    const txs = files[0].transactions;
    const uber = txs.find((t) => t.description === 'UBER TRIP');
    expect(uber?.audit?.reason).toBe('date_format');
    expect(uber?.amount).toBe(13.11);
    expect(txs.find((t) => t.description === 'PADARIA')?.audit).toBeUndefined();

    const [tx] = applyCategorization([uber as RawParsedTransaction], DEFAULT_SETTINGS, [], {});
    expect(tx.quarantined).toBe(true);
    expect(tx.isIgnored).toBe(true);
  });

  it('respeita decisões: aprovar, corrigir valor e descartar', () => {
    const uber = parseLegacyXlsx(buildCardXlsxWithDateCell(), META)[0].transactions[0];
    const now = new Date().toISOString();
    const run = (o: Record<string, import('@/types/schemas').ManualTransactionOverride>) =>
      applyCategorization([uber], DEFAULT_SETTINGS, [], o)[0];

    const approved = run({ [uber.id]: { auditDecision: 'approved', updatedAt: now } });
    expect(approved.isIgnored).toBe(false);
    expect(approved.amount).toBe(13.11);

    const corrected = run({ [uber.id]: { auditDecision: 'corrected', correctedAmount: 11.13, updatedAt: now } });
    expect(corrected.isIgnored).toBe(false);
    expect(corrected.amount).toBe(11.13);

    expect(run({ [uber.id]: { auditDecision: 'rejected', updatedAt: now } }).isIgnored).toBe(true);
  });

  it('detecta outliers por limite absoluto e por mediana da categoria', () => {
    const base = [10, 12, 9, 11, 10].map((amount, i) => ({ index: i, amount, category: 'Uber' }));
    const bigMedian = [200, 250, 220, 210, 230].map((amount, i) => ({ index: 10 + i, amount, category: 'Mercado' }));
    const result = detectAmountOutliers([
      ...base,
      ...bigMedian,
      { index: 20, amount: 46339, category: 'Uber' },
      { index: 21, amount: 6000, category: 'Mercado' },
      { index: 22, amount: 400, category: 'Mercado' },
    ]);
    expect(result.find((r) => r.index === 20)?.reason).toBe('outlier_abs');
    expect(result.find((r) => r.index === 21)?.reason).toBe('outlier_median');
    expect(result.find((r) => r.index === 22)).toBeUndefined();
  });

  it('transferências: só entre minhas contas é ignorada; recebido de terceiro é receita, enviado é gasto', () => {
    const mk = (id: string, description: string, type: 'income' | 'expense'): RawParsedTransaction => ({
      id,
      date: '2025-06-10',
      description,
      amount: 100,
      type,
      source: 'santander_account',
    });
    const out = applyCategorization(
      [
        mk('a', 'PIX RECEBIDO 237/2297/0000000000000001', 'income'),
        mk('b', 'PIX RECEBIDO FULANO DE TAL', 'income'),
        mk('c', 'PIX ENVIADO Beltrano Silva', 'expense'),
        mk('d', 'Transfe Pix Des: Beltrano Silva', 'expense'),
        mk('e', 'TRANSF SALDO C/SAL P/CC BCO:237', 'income'),
        mk('f', 'PIX RECEBIDO TITULAR EXEMPLO SILVA', 'income'),
      ],
      DEFAULT_SETTINGS,
      [],
      {},
      'Titular Exemplo Silva',
    );
    const by = Object.fromEntries(out.map((t) => [t.id, t]));
    expect(by.a.isIgnored).toBe(true);
    expect(by.f.isIgnored).toBe(true);
    expect(by.b.isIgnored).toBe(false);
    expect(by.c.isIgnored).toBe(false);
    expect(by.d.isIgnored).toBe(false);
    expect(by.e.isIgnored).toBe(false);
  });

  it('compara saldo calculado × saldo oficial do PDF', () => {
    const legacy = {
      fileId: 'l',
      source: 'santander_account',
      origin: 'legacy_sheet',
      billingMonth: '2025-12',
      transactions: [
        { id: '1', date: '2025-12-29', amount: 1, type: 'income', source: 'santander_account', description: 'x', balanceAfter: 144.27 },
      ],
    } as unknown as CachedParsedFile;
    const pdf = {
      fileId: 'p',
      fileName: 'jan',
      source: 'santander_account',
      origin: 'pdf',
      billingMonth: '2026-01',
      closingBalance: 1854.47,
      transactions: [
        { id: '2', date: '2026-01-19', amount: 1599.19, type: 'income', source: 'santander_account', description: 'a' },
        { id: '3', date: '2026-01-20', amount: 2971.01, type: 'expense', source: 'santander_account', description: 'b' },
      ],
    } as unknown as CachedParsedFile;
    const [row] = compareOfficialBalances([legacy, pdf]);
    expect(row.calculated).toBe(-1227.55);
    expect(row.difference).toBe(3082.02);
    expect(row.ok).toBe(false);
  });
});

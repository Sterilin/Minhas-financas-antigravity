import { zipSync, strToU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import { normalizeLegacyCategory } from '@/services/legacy/legacyCategories';
import { mergePdfAndLegacyTransactions } from '@/services/legacy/mergeSources';
import { parseLegacyXlsx } from '@/services/legacy/xlsxParser';
import type { CachedParsedFile } from '@/types/schemas';

function buildSyntheticLegacyXlsx(): Uint8Array {
  const sharedStrings = [
    'Data',
    'Tipo',
    'Descrição',
    'Categoria',
    'Valor',
    'Parcela',
    'Saldo',
    'Receita',
    'Gasto',
    'Salário Mensal',
    'Salário',
    'Mercado Exemplo',
    'Supermercado',
    'Corrida App',
    'Uber',
    'Fatura cartão Santander',
    'Fatura cartão',
    'Compra Antiga',
    'Compra Jan 26 Overlap',
    'Lojas',
    'Compra Cartão Dup',
    'Restaurante',
  ];

  const ssXml = `<?xml version="1.0" encoding="UTF-8"?>
    <sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${sharedStrings.length}" uniqueCount="${sharedStrings.length}">
      ${sharedStrings.map((s) => `<si><t>${s}</t></si>`).join('')}
    </sst>`;

  const workbookXml = `<?xml version="1.0" encoding="UTF-8"?>
    <workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"
              xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
      <sheets>
        <sheet name="Santander" sheetId="1" r:id="rId1"/>
        <sheet name="Cópia de Santander" sheetId="2" r:id="rId2"/>
        <sheet name="Cartão Santander" sheetId="3" r:id="rId3"/>
        <sheet name="Bradesco" sheetId="4" r:id="rId4"/>
        <sheet name="Metas" sheetId="5" r:id="rId5"/>
      </sheets>
    </workbook>`;

  const relsXml = `<?xml version="1.0" encoding="UTF-8"?>
    <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
      <Relationship Id="rId1" Target="worksheets/sheet1.xml"/>
      <Relationship Id="rId2" Target="worksheets/sheet2.xml"/>
      <Relationship Id="rId3" Target="worksheets/sheet3.xml"/>
      <Relationship Id="rId4" Target="worksheets/sheet4.xml"/>
      <Relationship Id="rId5" Target="worksheets/sheet5.xml"/>
    </Relationships>`;

  // Excel serials: 45992 = 2025-12-01, 46009 = 2025-12-18, 46027 = 2026-01-05
  const santanderSheet = `<?xml version="1.0" encoding="UTF-8"?>
    <worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>
      <row r="1">
        <c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c>
        <c r="D1" t="s"><v>3</v></c><c r="E1" t="s"><v>4</v></c><c r="F1" t="s"><v>6</v></c>
      </row>
      <row r="2">
        <c r="A2"><v>45992</v></c><c r="B2" t="s"><v>7</v></c><c r="C2" t="s"><v>9</v></c>
        <c r="D2" t="s"><v>10</v></c><c r="E2"><v>5000</v></c><c r="F2"><v>5200.50</v></c>
      </row>
      <row r="3">
        <c r="A3"><v>46027</v></c><c r="B3" t="s"><v>8</v></c><c r="C3" t="s"><v>18</v></c>
        <c r="D3" t="s"><v>19</v></c><c r="E3"><v>-150</v></c><c r="F3"><v>5050.50</v></c>
      </row>
    </sheetData></worksheet>`;

  const copiaSheet = `<?xml version="1.0" encoding="UTF-8"?>
    <worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>
      <row r="1"><c r="A1" t="s"><v>0</v></c><c r="E1" t="s"><v>4</v></c></row>
      <row r="2"><c r="A2"><v>45992</v></c><c r="E2"><v>99999</v></c></row>
    </sheetData></worksheet>`;

  const cardSheet = `<?xml version="1.0" encoding="UTF-8"?>
    <worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>
      <row r="1">
        <c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c>
        <c r="D1" t="s"><v>3</v></c><c r="E1" t="s"><v>4</v></c><c r="F1" t="s"><v>5</v></c>
      </row>
      <row r="2">
        <c r="A2"><v>45992</v></c><c r="B2" t="s"><v>8</v></c><c r="C2" t="s"><v>11</v></c>
        <c r="D2" t="s"><v>12</v></c><c r="E2"><v>240.75</v></c><c r="F2" t="inlineStr"><is><t>01/03</t></is></c>
      </row>
      <row r="3">
        <c r="A3"><v>46009</v></c><c r="B3" t="s"><v>8</v></c><c r="C3" t="s"><v>20</v></c>
        <c r="D3" t="s"><v>21</v></c><c r="E3"><v>99.9</v></c>
      </row>
    </sheetData></worksheet>`;

  const bradescoSheet = `<?xml version="1.0" encoding="UTF-8"?>
    <worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>
      <row r="1">
        <c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c>
        <c r="D1" t="s"><v>3</v></c><c r="E1" t="s"><v>4</v></c><c r="F1" t="s"><v>6</v></c>
      </row>
      <row r="2">
        <c r="A2"><v>45992</v></c><c r="B2" t="s"><v>8</v></c><c r="C2" t="s"><v>13</v></c>
        <c r="D2" t="s"><v>14</v></c><c r="E2"><v>-42.50</v></c><c r="F2"><v>10000</v></c>
      </row>
      <row r="3">
        <c r="A3"><v>45993</v></c><c r="B3" t="s"><v>8</v></c><c r="C3" t="s"><v>15</v></c>
        <c r="D3" t="s"><v>16</v></c><c r="E3"><v>-1500</v></c><c r="F3"><v>8500</v></c>
      </row>
    </sheetData></worksheet>`;

  const metasSheet = `<?xml version="1.0" encoding="UTF-8"?>
    <worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>
      <row r="1"><c r="A1" t="inlineStr"><is><t>Reserva</t></is></c></row>
    </sheetData></worksheet>`;

  return zipSync({
    'xl/sharedStrings.xml': strToU8(ssXml),
    'xl/workbook.xml': strToU8(workbookXml),
    'xl/_rels/workbook.xml.rels': strToU8(relsXml),
    'xl/worksheets/sheet1.xml': strToU8(santanderSheet),
    'xl/worksheets/sheet2.xml': strToU8(copiaSheet),
    'xl/worksheets/sheet3.xml': strToU8(cardSheet),
    'xl/worksheets/sheet4.xml': strToU8(bradescoSheet),
    'xl/worksheets/sheet5.xml': strToU8(metasSheet),
  });
}

describe('normalizeLegacyCategory', () => {
  it('normaliza variações equivalentes e sinaliza categorias ignoradas', () => {
    expect(normalizeLegacyCategory('Supermercado')).toEqual({
      category: 'Mercado',
      forceIgnore: false,
    });
    expect(normalizeLegacyCategory('Uber')).toEqual({
      category: 'Transporte',
      forceIgnore: false,
    });
    expect(normalizeLegacyCategory('investimento')).toEqual({
      category: 'Investimento',
      forceIgnore: false,
    });
    expect(normalizeLegacyCategory('internet')).toEqual({
      category: 'Internet',
      forceIgnore: false,
    });
    expect(normalizeLegacyCategory('Casa')).toEqual({
      category: 'Moradia',
      forceIgnore: false,
    });
    expect(normalizeLegacyCategory('Tarifa conta de banco')).toEqual({
      category: 'Serviços',
      forceIgnore: false,
    });
    expect(normalizeLegacyCategory('Cotação/IOF')).toEqual({
      category: 'Serviços',
      forceIgnore: false,
    });
    expect(normalizeLegacyCategory('Outros')).toEqual({ forceIgnore: false });
    expect(normalizeLegacyCategory('transação')).toEqual({ forceIgnore: false });
    expect(normalizeLegacyCategory('fatura cartão').forceIgnore).toBe(true);
    expect(normalizeLegacyCategory('movimentação entre contas').forceIgnore).toBe(true);
    expect(normalizeLegacyCategory('cartao credito').forceIgnore).toBe(true);
  });
});

describe('parseLegacyXlsx & mergePdfAndLegacyTransactions', () => {
  it('lê datas UTC sem deslocamento, ignora Cópia de Santander/Metas e captura parcelas', () => {
    const xlsxBytes = buildSyntheticLegacyXlsx();
    const parsed = parseLegacyXlsx(xlsxBytes, {
      fileId: 'legacy-1',
      fileName: 'Historico-Legado-2019-2025',
      folderId: 'backup-folder',
      modifiedTime: '2026-12-23T12:00:00.000Z',
      fiscalStartDay: 16,
    });

    expect(parsed.map((f) => f.source).sort()).toEqual([
      'bradesco',
      'santander_account',
      'santander_card',
    ]);

    const santander = parsed.find((f) => f.source === 'santander_account')!;
    expect(santander.transactions[0].date).toBe('2025-12-01');
    expect(santander.transactions[0].type).toBe('income');
    expect(santander.transactions[0].balanceAfter).toBe(5200.5);

    const card = parsed.find((f) => f.source === 'santander_card')!;
    expect(card.transactions[0].installment).toEqual({ current: 1, total: 3 });
    expect(card.transactions[0].legacyCategory).toBe('Supermercado');
    expect(card.transactions[1].billingMonth).toBe('2026-01'); // 2025-12-18 com corte 16→15
  });

  it('descarta linhas legado sobrepostas pelos PDFs de 2026 (PDFs sempre vencem)', () => {
    const xlsxBytes = buildSyntheticLegacyXlsx();
    const legacyFiles = parseLegacyXlsx(xlsxBytes, {
      fileId: 'legacy-1',
      fileName: 'Historico-Legado-2019-2025',
      folderId: 'backup-folder',
      modifiedTime: '2026-12-23T12:00:00.000Z',
      fiscalStartDay: 16,
    });

    const pdfFiles: CachedParsedFile[] = [
      {
        fileId: 'pdf-sant-jan26',
        fileName: 'santander-2026-01.pdf',
        folderId: 'sant-folder',
        source: 'santander_account',
        origin: 'pdf',
        modifiedTime: '2026-02-01T00:00:00Z',
        referenceYear: 2026,
        referenceMonth: 0,
        billingMonth: '2026-01',
        closingBalance: 4900,
        checksum: { matched: true, parsedCredits: 0, parsedDebits: 150 },
        parsedAt: '2026-12-23T12:00:00Z',
        transactions: [
          {
            id: 'pdf_sant_1',
            date: '2026-01-05',
            billingMonth: '2026-01',
            description: 'Compra Jan 26 Oficial PDF',
            amount: 150,
            balanceAfter: 4900,
            type: 'expense',
            source: 'santander_account',
            origin: 'pdf',
            sourceFileId: 'pdf-sant-jan26',
            sourceFileName: 'santander-2026-01.pdf',
            occurrenceIndex: 0,
          },
        ],
      },
      {
        fileId: 'pdf-card-jan26',
        fileName: 'cartao-2026-01.pdf',
        folderId: 'card-folder',
        source: 'santander_card',
        origin: 'pdf',
        modifiedTime: '2026-02-01T00:00:00Z',
        referenceYear: 2026,
        referenceMonth: 0,
        billingMonth: '2026-01',
        checksum: { matched: true, parsedCredits: 0, parsedDebits: 99.9 },
        parsedAt: '2026-12-23T12:00:00Z',
        transactions: [
          {
            id: 'pdf_card_1',
            date: '2025-12-18',
            billingMonth: '2026-01',
            description: 'Compra Cartão Oficial PDF',
            amount: 99.9,
            type: 'expense',
            source: 'santander_card',
            origin: 'pdf',
            sourceFileId: 'pdf-card-jan26',
            sourceFileName: 'cartao-2026-01.pdf',
            occurrenceIndex: 0,
          },
        ],
      },
    ];

    const merged = mergePdfAndLegacyTransactions([...legacyFiles, ...pdfFiles]);

    expect(merged.some((t) => t.description === 'Compra Jan 26 Overlap')).toBe(false);
    expect(merged.some((t) => t.description === 'Compra Cartão Dup')).toBe(false);
    expect(merged.some((t) => t.description === 'Compra Jan 26 Oficial PDF' && t.origin === 'pdf')).toBe(true);
    expect(merged.some((t) => t.description === 'Compra Cartão Oficial PDF' && t.origin === 'pdf')).toBe(true);
    expect(merged.some((t) => t.description === 'Salário Mensal' && t.origin === 'legacy_sheet')).toBe(true);
    expect(merged.some((t) => t.description === 'Mercado Exemplo' && t.origin === 'legacy_sheet')).toBe(true);
  });
});

import { describe, expect, it } from 'vitest';
import {
  buildSuggestedFileName,
  computeFiscalPeriod,
  detectPdfSource,
  parseBrlNumber,
  parsePdfPages,
  type PdfPageData,
} from '@/services/pdf';

describe('PDF utils', () => {
  it('converte números brasileiros positivos e negativos (sinal antes ou depois)', () => {
    expect(parseBrlNumber('1.239,16')).toBe(1239.16);
    expect(parseBrlNumber('1.239,16-')).toBe(-1239.16);
    expect(parseBrlNumber('-5.398,87')).toBe(-5398.87);
    expect(parseBrlNumber('R$ 42,50')).toBe(42.5);
  });

  it('respeita o modo Mês da Fatura vs Data da Compra no cartão', () => {
    const byInvoice = computeFiscalPeriod('2026-05-18', 16, 'santander_card', '2026-05', 'invoice_month');
    expect(byInvoice).toEqual({ fiscalYear: 2026, fiscalMonth: 4 });

    const byPurchase = computeFiscalPeriod('2026-05-18', 16, 'santander_card', '2026-05', 'purchase_date');
    expect(byPurchase).toEqual({ fiscalYear: 2026, fiscalMonth: 5 });

    const decemberRoll = computeFiscalPeriod('2026-12-20', 16, 'bradesco');
    expect(decemberRoll).toEqual({ fiscalYear: 2027, fiscalMonth: 0 });
  });

  it('gera sugestões de nome padronizadas para o Google Drive', () => {
    expect(buildSuggestedFileName('bradesco', 2026, 9)).toBe('Banco-Brad-out-26.pdf');
    expect(buildSuggestedFileName('santander_account', 2026, 9)).toBe('Banco-san-out-26.pdf');
    expect(buildSuggestedFileName('santander_card', 2026, 9)).toBe('Cartao-sant-out-26.pdf');
  });
});

describe('Parsers sintéticos dos 3 formatos reais', () => {
  it('detecta e lê Bradesco Celular conferindo Crédito, Débito e Saldo', () => {
    const page: PdfPageData = {
      pageNumber: 1,
      width: 595,
      height: 842,
      items: [
        { str: 'Bradesco Celular', x: 180, y: 790, width: 100, height: 12 },
        { str: 'Movimentação entre: 01/05/2026 e 31/05/2026', x: 40, y: 740, width: 220, height: 10 },
        { str: 'Data', x: 40, y: 700, width: 24, height: 10 },
        { str: 'Histórico', x: 110, y: 700, width: 45, height: 10 },
        { str: 'Docto.', x: 290, y: 700, width: 32, height: 10 },
        { str: 'Crédito (R$)', x: 365, y: 700, width: 55, height: 10 },
        { str: 'Débito (R$)', x: 440, y: 700, width: 50, height: 10 },
        { str: 'Saldo (R$)', x: 510, y: 700, width: 50, height: 10 },
        // Abertura
        { str: '30/04/2026', x: 40, y: 670, width: 48, height: 9 },
        { str: 'COD. LANC. 0', x: 110, y: 670, width: 70, height: 9 },
        { str: '0,00', x: 400, y: 670, width: 20, height: 9 },
        { str: '1.000,00', x: 525, y: 670, width: 35, height: 9 },
        // Crédito
        { str: '05/05/2026', x: 40, y: 640, width: 48, height: 9 },
        { str: 'RENTAB.INVEST FACILCRED*', x: 110, y: 640, width: 120, height: 9 },
        { str: '10,50', x: 396, y: 640, width: 24, height: 9 },
        { str: '1.010,50', x: 525, y: 640, width: 35, height: 9 },
        // Débito em 2 linhas sem data
        { str: 'PIX ENVIADO', x: 110, y: 615, width: 65, height: 9 },
        { str: 'DES: LOJA TESTE 05/05', x: 110, y: 604, width: 95, height: 9 },
        { str: '200,00', x: 462, y: 604, width: 28, height: 9 },
        { str: '810,50', x: 530, y: 604, width: 30, height: 9 },
        // Rodapé Total
        { str: 'Total', x: 40, y: 560, width: 24, height: 9 },
        { str: '10,50', x: 396, y: 560, width: 24, height: 9 },
        { str: '200,00', x: 462, y: 560, width: 28, height: 9 },
        { str: '810,50', x: 530, y: 560, width: 30, height: 9 },
      ],
    };

    expect(detectPdfSource([page])).toBe('bradesco');
    const parsed = parsePdfPages([page]);
    expect(parsed.source).toBe('bradesco');
    expect(parsed.billingMonth).toBe('2026-05');
    expect(parsed.transactions).toHaveLength(2);
    expect(parsed.checksum.matched).toBe(true);
    expect(parsed.closingBalance).toBe(810.5);
  });

  it('mantém sublinhas DES:/BCO: presas ao lançamento correto no Bradesco sem vazar para a próxima linha', () => {
    const page: PdfPageData = {
      pageNumber: 1,
      width: 595,
      height: 842,
      items: [
        { str: 'Bradesco Celular', x: 180, y: 790, width: 100, height: 12 },
        { str: 'Movimentação entre: 01/04/2026 e 30/04/2026', x: 40, y: 740, width: 220, height: 10 },
        { str: 'Data', x: 40, y: 700, width: 24, height: 10 },
        { str: 'Histórico', x: 110, y: 700, width: 45, height: 10 },
        { str: 'Docto.', x: 290, y: 700, width: 32, height: 10 },
        { str: 'Crédito (R$)', x: 365, y: 700, width: 55, height: 10 },
        { str: 'Débito (R$)', x: 440, y: 700, width: 50, height: 10 },
        { str: 'Saldo (R$)', x: 510, y: 700, width: 50, height: 10 },
        // Abertura
        { str: '31/03/2026', x: 40, y: 645, width: 48, height: 9 },
        { str: 'COD. LANC. 0', x: 110, y: 645, width: 70, height: 9 },
        { str: '0,00', x: 400, y: 645, width: 20, height: 9 },
        { str: '5.000,00', x: 520, y: 645, width: 40, height: 9 },
        // Débito com topo 4px acima e DES: 5px abaixo da linha do valor
        { str: '06/04/2026', x: 40, y: 614, width: 48, height: 9 },
        { str: 'RENTAB.INVEST FACILCRED*', x: 110, y: 614, width: 120, height: 9 },
        { str: '6,00', x: 400, y: 614, width: 20, height: 9 },
        { str: '5.006,00', x: 520, y: 614, width: 40, height: 9 },
        { str: 'PIX ENVIADO', x: 110, y: 588, width: 65, height: 9 },
        { str: '1.500,00', x: 460, y: 584, width: 32, height: 9 },
        { str: '3.506,00', x: 520, y: 584, width: 40, height: 9 },
        { str: 'DES: TITULAR EXEMPLO 06/04', x: 110, y: 579, width: 130, height: 9 },
        // Linha seguinte não pode herdar o DES: anterior
        { str: 'TRANSF SALDO C/SAL P/CC', x: 110, y: 553, width: 120, height: 9 },
        { str: '2.000,00', x: 390, y: 549, width: 32, height: 9 },
        { str: '5.506,00', x: 520, y: 549, width: 40, height: 9 },
        { str: 'BCO:237 AGE:00001 CTA:0000001-0', x: 110, y: 544, width: 135, height: 9 },
        // Total
        { str: 'Total', x: 40, y: 500, width: 24, height: 9 },
        { str: '2.006,00', x: 390, y: 500, width: 32, height: 9 },
        { str: '1.500,00', x: 460, y: 500, width: 32, height: 9 },
        { str: '5.506,00', x: 520, y: 500, width: 40, height: 9 },
      ],
    };

    const parsed = parsePdfPages([page]);
    expect(parsed.transactions).toHaveLength(3);
    expect(parsed.transactions[1].description).toBe('PIX ENVIADO DES: TITULAR EXEMPLO 06/04');
    expect(parsed.transactions[2].description).toBe(
      'TRANSF SALDO C/SAL P/CC BCO:237 AGE:00001 CTA:0000001-0',
    );
    expect(parsed.checksum.matched).toBe(true);
  });

  it('detecta e lê Santander Conta parando antes de Comprovantes de Pagamento', () => {
    const page: PdfPageData = {
      pageNumber: 2,
      width: 595,
      height: 842,
      items: [
        { str: 'EXTRATO CONSOLIDADO INTELIGENTE', x: 380, y: 800, width: 160, height: 10 },
        { str: 'Resumo - maio/2026', x: 40, y: 760, width: 110, height: 10 },
        { str: 'Saldo de Conta Corrente em 30/04', x: 40, y: 740, width: 150, height: 9 },
        { str: '500,00', x: 410, y: 740, width: 30, height: 9 },
        { str: 'Total de Créditos', x: 40, y: 724, width: 80, height: 9 },
        { str: '100,00', x: 410, y: 724, width: 30, height: 9 },
        { str: 'Total de Débitos', x: 40, y: 708, width: 80, height: 9 },
        { str: '150,00', x: 410, y: 708, width: 30, height: 9 },
        { str: 'Saldo de Conta Corrente em 31/05', x: 40, y: 692, width: 150, height: 9 },
        { str: '450,00', x: 410, y: 692, width: 30, height: 9 },
        { str: 'Movimentação', x: 40, y: 660, width: 70, height: 10 },
        { str: 'Data', x: 40, y: 642, width: 24, height: 9 },
        { str: 'Descrição', x: 75, y: 642, width: 45, height: 9 },
        { str: 'Nº Documento', x: 310, y: 642, width: 60, height: 9 },
        { str: 'Movimento (R$)', x: 405, y: 642, width: 65, height: 9 },
        { str: 'Saldo (R$)', x: 505, y: 642, width: 50, height: 9 },
        { str: 'SALDO EM 30/04', x: 75, y: 624, width: 80, height: 9 },
        { str: '500,00', x: 525, y: 624, width: 30, height: 9 },
        { str: '04/05', x: 40, y: 606, width: 24, height: 9 },
        { str: 'PIX ENVIADO TESTE', x: 75, y: 606, width: 100, height: 9 },
        { str: '150,00-', x: 435, y: 606, width: 35, height: 9 },
        { str: '10/05', x: 40, y: 588, width: 24, height: 9 },
        { str: 'REMUNERACAO APLICACAO AUTOMATICA', x: 75, y: 588, width: 160, height: 9 },
        { str: '100,00', x: 440, y: 588, width: 30, height: 9 },
        { str: '450,00', x: 525, y: 588, width: 30, height: 9 },
        { str: 'SALDO EM 31/05', x: 75, y: 570, width: 80, height: 9 },
        { str: '450,00', x: 525, y: 570, width: 30, height: 9 },
        // Seção posterior que NÃO pode duplicar o Pix
        { str: 'Comprovantes de Pagamento', x: 40, y: 530, width: 130, height: 10 },
        { str: '04/05', x: 40, y: 510, width: 24, height: 9 },
        { str: 'PIX ENVIADO TESTE', x: 75, y: 510, width: 100, height: 9 },
        { str: '150,00', x: 435, y: 510, width: 35, height: 9 },
      ],
    };

    expect(detectPdfSource([page])).toBe('santander_account');
    const parsed = parsePdfPages([page]);
    expect(parsed.transactions).toHaveLength(2);
    expect(parsed.checksum.matched).toBe(true);
    expect(parsed.closingBalance).toBe(450);
  });

  it('detecta e lê Cartão Santander em 2 colunas com parcela, virada de ano e estorno', () => {
    const page1: PdfPageData = {
      pageNumber: 2,
      width: 595.3,
      height: 841.9,
      items: [
        { str: 'Vencimento 25/01/2026', x: 350, y: 780, width: 120, height: 10 },
        { str: 'Total a Pagar', x: 300, y: 760, width: 60, height: 10 },
        { str: 'Melhor data para compra', x: 450, y: 760, width: 100, height: 10 },
        { str: 'Santander', x: 30, y: 800, width: 50, height: 12 },
      ],
    };

    const page2: PdfPageData = {
      pageNumber: 3,
      width: 595.3,
      height: 841.9,
      items: [
        { str: 'Detalhamento da Fatura', x: 14, y: 780, width: 102, height: 10 },
        { str: 'TITULAR TESTE - 5428 XXXX XXXX 0316', x: 14, y: 754, width: 180, height: 10 },
        { str: 'Pagamento e Demais Créditos', x: 15, y: 733, width: 110, height: 9 },
        { str: '19/12 PAGAMENTO DE FATURA', x: 39, y: 709, width: 120, height: 9 },
        { str: '-500,00', x: 204, y: 709, width: 30, height: 9 },
        { str: '19/12 ESTORNO LOJA', x: 39, y: 695, width: 100, height: 9 },
        { str: '-20,00', x: 208, y: 695, width: 26, height: 9 },
        { str: 'Parcelamentos', x: 15, y: 650, width: 60, height: 9 },
        { str: '01/12 INGRESSE TESTE', x: 39, y: 626, width: 90, height: 9 },
        { str: '02/03', x: 174, y: 626, width: 18, height: 9 },
        { str: '100,00', x: 210, y: 626, width: 24, height: 9 },
        // Coluna direita começa em x=296 (abaixo de 595.3/2 = 297.65!)
        { str: 'Despesas', x: 296, y: 747, width: 30, height: 9 },
        { str: '10/01 ANUIDADE TESTE', x: 320, y: 723, width: 90, height: 9 },
        { str: '22,00', x: 495, y: 723, width: 20, height: 9 },
        { str: 'Resumo da Fatura', x: 296, y: 687, width: 60, height: 9 },
        { str: '(+) Total Despesas/Débitos no Brasil', x: 319, y: 651, width: 120, height: 9 },
        { str: '122,00', x: 486, y: 651, width: 25, height: 9 },
        { str: '(-) Total de créditos', x: 319, y: 616, width: 70, height: 9 },
        { str: '20,00', x: 490, y: 616, width: 21, height: 9 },
        { str: '(=) Saldo Desta Fatura', x: 319, y: 600, width: 80, height: 9 },
        { str: '102,00', x: 486, y: 600, width: 25, height: 9 },
      ],
    };

    expect(detectPdfSource([page1, page2])).toBe('santander_card');
    const parsed = parsePdfPages([page1, page2]);
    expect(parsed.billingMonth).toBe('2026-01');
    expect(parsed.transactions).toHaveLength(4);
    expect(parsed.checksum.matched).toBe(true);
    expect(parsed.checksum.parsedBalance).toBe(102);

    const parcelTx = parsed.transactions.find((t) => t.installment);
    expect(parcelTx?.date).toBe('2025-12-01'); // Virada de ano!
    expect(parcelTx?.installment).toEqual({ current: 2, total: 3 });
    expect(parcelTx?.cardLast4).toBe('0316');
  });
});

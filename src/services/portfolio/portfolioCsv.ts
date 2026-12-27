import { round2, stripDiacritics } from '@/services/pdf/pdfUtils';
import type {
  AssetClassId,
  AssetLiquidity,
  PortfolioAsset,
  PortfolioBucketId,
} from '@/types/schemas';

export type PortfolioAssetDraft = Omit<PortfolioAsset, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>;

export interface PortfolioCsvParseResult {
  assets: PortfolioAssetDraft[];
  warnings: string[];
}

const CSV_HEADER = 'Nome;Instituicao;Classe;Balde;Liquidez;Vencimento;ValorInvestido;ValorAtual;Notas';

export function buildPortfolioCsvTemplate(): string {
  const rows = [
    CSV_HEADER,
    'Tesouro Selic Exemplo;Corretora;reserve_d0;reserve;d0;;15000,00;16250,00;Reserva imediata',
    'ETF Global Exemplo;Corretora;etf_ext;long_term;d1;;8000,00;8920,00;Exposicao internacional',
  ];
  return `\uFEFF${rows.join('\n')}`;
}

function escapeCsvCell(value: string): string {
  if (/[;"\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

function formatBrlCsv(value: number): string {
  return round2(value).toFixed(2).replace('.', ',');
}

export function exportPortfolioToCsv(assets: PortfolioAsset[]): string {
  const active = assets.filter((a) => !a.deletedAt);
  const lines = [CSV_HEADER];
  for (const a of active) {
    lines.push(
      [
        escapeCsvCell(a.name),
        escapeCsvCell(a.institution),
        a.assetClass,
        a.bucket,
        a.liquidity,
        a.maturityDate ?? '',
        formatBrlCsv(a.investedAmount),
        formatBrlCsv(a.currentValue),
        escapeCsvCell(a.notes ?? ''),
      ].join(';'),
    );
  }
  return `\uFEFF${lines.join('\n')}`;
}

function splitCsvLine(line: string, delimiter: string): string[] {
  const out: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      out.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  out.push(current.trim());
  return out;
}

function parseFlexibleAmount(raw: string): number {
  const cleaned = raw.replace(/[R$\s\u00a0"]/g, '').trim();
  if (!cleaned) return NaN;
  const lastComma = cleaned.lastIndexOf(',');
  const lastDot = cleaned.lastIndexOf('.');
  let normalized = cleaned;
  if (lastComma > lastDot) {
    normalized = cleaned.replace(/\./g, '').replace(',', '.');
  } else if (lastDot > lastComma && lastComma !== -1) {
    normalized = cleaned.replace(/,/g, '');
  }
  const num = Number.parseFloat(normalized);
  return Number.isFinite(num) && num >= 0 ? round2(num) : NaN;
}

function mapAssetClass(raw: string): AssetClassId {
  const norm = stripDiacritics(raw).toLowerCase().trim();
  if (norm === 'reserve_d0' || norm.includes('reserva') || norm.includes('liquidez')) return 'reserve_d0';
  if (norm === 'rf_pos' || norm.includes('pos') || norm.includes('cdi') || norm.includes('selic')) return 'rf_pos';
  if (norm === 'ipca' || norm.includes('inflac')) return 'ipca';
  if (norm === 'prefixado' || norm.includes('pref')) return 'prefixado';
  if (norm === 'fiis' || norm.includes('fii') || norm.includes('imobil')) return 'fiis';
  if (norm === 'acoes_br' || norm.includes('acao') || norm.includes('acoes')) return 'acoes_br';
  if (norm === 'etf_ext' || norm.includes('etf') || norm.includes('exterior') || norm.includes('global')) {
    return 'etf_ext';
  }
  return 'rf_pos';
}

function mapBucket(raw: string): PortfolioBucketId {
  const norm = stripDiacritics(raw).toLowerCase().trim();
  if (norm === 'reserve' || norm.includes('reserva') || norm.includes('emerg')) return 'reserve';
  if (norm === 'housing' || norm.includes('casa') || norm.includes('imovel') || norm.includes('medio')) {
    return 'housing';
  }
  return 'long_term';
}

function mapLiquidity(raw: string): AssetLiquidity {
  const norm = stripDiacritics(raw).toLowerCase().trim();
  if (norm === 'd0' || norm.includes('d+0') || norm.includes('imediat')) return 'd0';
  if (norm === 'd1' || norm.includes('d+1')) return 'd1';
  if (norm === 'd30' || norm.includes('d+30')) return 'd30';
  return 'maturity';
}

function parseOptionalDate(raw: string): string | undefined {
  const clean = raw.trim();
  if (!clean) return undefined;
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) return clean;
  const br = clean.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (br) return `${br[3]}-${br[2].padStart(2, '0')}-${br[1].padStart(2, '0')}`;
  return undefined;
}

export function parsePortfolioCsv(rawText: string): PortfolioCsvParseResult {
  const warnings: string[] = [];
  const cleaned = rawText.replace(/^\uFEFF/, '').trim();
  if (!cleaned) return { assets: [], warnings: ['Arquivo CSV vazio.'] };

  const lines = cleaned.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) {
    return { assets: [], warnings: ['O CSV precisa de cabeçalho e pelo menos 1 linha de ativo.'] };
  }

  const delimiter = lines[0].includes(';') ? ';' : ',';
  const headers = splitCsvLine(lines[0], delimiter).map((h) =>
    stripDiacritics(h).toLowerCase().replace(/[^a-z0-9]/g, ''),
  );

  const findCol = (candidates: string[]) =>
    headers.findIndex((h) => candidates.some((c) => h.includes(c)));

  const idxName = findCol(['nome', 'ativo', 'name', 'asset']);
  const idxInst = findCol(['instituicao', 'corretora', 'banco', 'institution']);
  const idxClass = findCol(['classe', 'class', 'categoria']);
  const idxBucket = findCol(['balde', 'prazo', 'objetivo', 'bucket']);
  const idxLiq = findCol(['liquidez', 'liquidity']);
  const idxMat = findCol(['vencimento', 'maturity']);
  const idxInv = findCol(['valorinvestido', 'investido', 'aportado', 'custo', 'invested']);
  const idxCur = findCol(['valoratual', 'atual', 'mercado', 'saldo', 'currentvalue', 'value']);
  const idxNotes = findCol(['nota', 'obs', 'note']);

  if (idxName === -1 || idxCur === -1) {
    return {
      assets: [],
      warnings: ['Colunas obrigatórias não encontradas. Use o modelo baixável (Nome e ValorAtual).'],
    };
  }

  const assets: PortfolioAssetDraft[] = [];
  for (let i = 1; i < lines.length; i += 1) {
    const cols = splitCsvLine(lines[i], delimiter);
    const name = (cols[idxName] ?? '').trim();
    if (!name) continue;

    const currentValue = parseFlexibleAmount(cols[idxCur] ?? '');
    if (Number.isNaN(currentValue)) {
      warnings.push(`Linha ${i + 1}: valor atual inválido para "${name}".`);
      continue;
    }

    const investedRaw = idxInv !== -1 ? parseFlexibleAmount(cols[idxInv] ?? '') : NaN;
    const investedAmount = Number.isNaN(investedRaw) ? currentValue : investedRaw;

    assets.push({
      name: name.slice(0, 100),
      institution: (idxInst !== -1 ? cols[idxInst] : 'Corretora')?.trim().slice(0, 60) || 'Corretora',
      assetClass: mapAssetClass(idxClass !== -1 ? (cols[idxClass] ?? '') : 'rf_pos'),
      bucket: mapBucket(idxBucket !== -1 ? (cols[idxBucket] ?? '') : 'long_term'),
      liquidity: mapLiquidity(idxLiq !== -1 ? (cols[idxLiq] ?? '') : 'd1'),
      maturityDate: idxMat !== -1 ? parseOptionalDate(cols[idxMat] ?? '') : undefined,
      investedAmount,
      currentValue,
      notes: idxNotes !== -1 && cols[idxNotes]?.trim() ? cols[idxNotes].trim().slice(0, 300) : undefined,
    });
  }

  return { assets, warnings };
}

import { round2 } from '@/services/pdf/pdfUtils';
import type { PortfolioBenchmarks } from '@/types/schemas';

export const BCB_CACHE_KEY = 'mf_pro_bcb_benchmarks_v1';
export const BCB_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

const BCB_CDI_MONTHLY_URL =
  'https://api.bcb.gov.br/dados/serie/bcdata.sgs.4391/dados/ultimos/12?formato=json';
const BCB_IPCA_MONTHLY_URL =
  'https://api.bcb.gov.br/dados/serie/bcdata.sgs.433/dados/ultimos/12?formato=json';

export interface BcbSeriesPoint {
  data: string;
  valor: string;
}

/**
 * Converte série mensal do Banco Central (`"01/12/2026"`, `"0.87"`) em mapa `YYYY-MM -> %`.
 */
export function parseBcbSeries(items: BcbSeriesPoint[]): Record<string, number> {
  const out: Record<string, number> = {};
  if (!Array.isArray(items)) return out;

  for (const item of items) {
    if (!item || typeof item.data !== 'string' || typeof item.valor !== 'string') continue;
    const match = item.data.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (!match) continue;
    const monthKey = `${match[3]}-${match[2]}`;
    const num = Number.parseFloat(item.valor.replace(',', '.'));
    if (Number.isFinite(num)) {
      out[monthKey] = round2(num);
    }
  }
  return out;
}

/**
 * Acumula taxas mensais (%) em uma taxa anualizada equivalente (%).
 */
export function compoundMonthlyRatesPct(monthlyRates: number[]): number {
  if (monthlyRates.length === 0) return 0;
  let factor = 1;
  for (const rate of monthlyRates) {
    if (!Number.isFinite(rate)) continue;
    factor *= 1 + rate / 100;
  }
  return round2((factor - 1) * 100);
}

function readCachedBenchmarks(): PortfolioBenchmarks | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(BCB_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PortfolioBenchmarks;
    if (!parsed.fetchedAt) return null;
    const ageMs = Date.now() - Date.parse(parsed.fetchedAt);
    if (Number.isNaN(ageMs) || ageMs > BCB_CACHE_TTL_MS) return null;
    if (typeof parsed.cdiAnnualPct !== 'number' || typeof parsed.ipcaAnnualPct !== 'number') {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function writeCachedBenchmarks(value: PortfolioBenchmarks): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(BCB_CACHE_KEY, JSON.stringify(value));
  } catch {
    // ignora caso localStorage esteja indisponível
  }
}

async function fetchJsonWithTimeout<T>(
  url: string,
  fetchImpl: typeof fetch,
  timeoutMs = 5000,
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, { signal: controller.signal });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Busca CDI (SGS 4391) e IPCA (SGS 433) públicos no Banco Central sem enviar nenhum dado do usuário.
 * Possui cache local de 24h e fallback silencioso (`null`) quando offline ou indisponível.
 */
export async function fetchBcbBenchmarks(options?: {
  forceRefresh?: boolean;
  fetchImpl?: typeof fetch;
}): Promise<PortfolioBenchmarks | null> {
  const forceRefresh = Boolean(options?.forceRefresh);
  if (!forceRefresh) {
    const cached = readCachedBenchmarks();
    if (cached) return cached;
  }

  const fetchImpl = options?.fetchImpl ?? (typeof fetch === 'function' ? fetch : null);
  if (!fetchImpl) return null;

  try {
    const [cdiRaw, ipcaRaw] = await Promise.all([
      fetchJsonWithTimeout<BcbSeriesPoint[]>(BCB_CDI_MONTHLY_URL, fetchImpl),
      fetchJsonWithTimeout<BcbSeriesPoint[]>(BCB_IPCA_MONTHLY_URL, fetchImpl),
    ]);

    const monthlyCdi = parseBcbSeries(cdiRaw);
    const monthlyIpca = parseBcbSeries(ipcaRaw);
    const cdiValues = Object.values(monthlyCdi);
    const ipcaValues = Object.values(monthlyIpca);
    if (cdiValues.length === 0 || ipcaValues.length === 0) return null;

    const result: PortfolioBenchmarks = {
      cdiAnnualPct: compoundMonthlyRatesPct(cdiValues),
      ipcaAnnualPct: compoundMonthlyRatesPct(ipcaValues),
      source: 'bcb',
      fetchedAt: new Date().toISOString(),
      monthlyCdi,
      monthlyIpca,
    };

    writeCachedBenchmarks(result);
    return result;
  } catch {
    return null;
  }
}

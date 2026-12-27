import { DEFAULT_PORTFOLIO_TARGETS, MONTHS_SHORT_PT } from '@/config/appConfig';
import { round2 } from '@/services/pdf/pdfUtils';
import type {
  AssetClassId,
  AssetLiquidity,
  PortfolioAsset,
  PortfolioBucketId,
  PortfolioSnapshot,
  PortfolioState,
  RebalanceScope,
} from '@/types/schemas';

export const ASSET_CLASS_ORDER: AssetClassId[] = [
  'reserve_d0',
  'rf_pos',
  'ipca',
  'prefixado',
  'fiis',
  'acoes_br',
  'etf_ext',
];

export const ASSET_CLASS_META: Record<
  AssetClassId,
  { label: string; shortLabel: string; lightColor: string; darkColor: string }
> = {
  reserve_d0: {
    label: 'Reserva D+0',
    shortLabel: 'Reserva',
    lightColor: '#0e9f6e',
    darkColor: '#30d158',
  },
  rf_pos: {
    label: 'Renda Fixa Pós (CDI)',
    shortLabel: 'RF Pós',
    lightColor: '#007aff',
    darkColor: '#0a84ff',
  },
  ipca: {
    label: 'IPCA+',
    shortLabel: 'IPCA+',
    lightColor: '#0d9488',
    darkColor: '#2dd4bf',
  },
  prefixado: {
    label: 'Prefixado',
    shortLabel: 'Prefix.',
    lightColor: '#0284c7',
    darkColor: '#38bdf8',
  },
  fiis: {
    label: 'FIIs',
    shortLabel: 'FIIs',
    lightColor: '#d97706',
    darkColor: '#ff9f0a',
  },
  acoes_br: {
    label: 'Ações BR',
    shortLabel: 'Ações',
    lightColor: '#e03e52',
    darkColor: '#ff453a',
  },
  etf_ext: {
    label: 'ETFs / Exterior',
    shortLabel: 'Exterior',
    lightColor: '#64748b',
    darkColor: '#94a3b8',
  },
};

export const PORTFOLIO_BUCKET_LABELS: Record<PortfolioBucketId, string> = {
  reserve: 'Reserva de Emergência',
  housing: 'Médio Prazo · Casa Própria',
  long_term: 'Longo Prazo · FIRE',
};

export const LIQUIDITY_LABELS: Record<AssetLiquidity, string> = {
  d0: 'D+0 (Imediata)',
  d1: 'D+1',
  d30: 'D+30',
  maturity: 'No vencimento',
};

export const PORTFOLIO_TARGET_PRESETS: Array<{
  id: 'conservative_home' | 'balanced' | 'growth_fire';
  label: string;
  targets: Record<AssetClassId, number>;
}> = [
  {
    id: 'conservative_home',
    label: 'Conservador / Casa Própria',
    targets: { ...DEFAULT_PORTFOLIO_TARGETS },
  },
  {
    id: 'balanced',
    label: 'Equilibrado',
    targets: {
      reserve_d0: 15,
      rf_pos: 20,
      ipca: 20,
      prefixado: 5,
      fiis: 10,
      acoes_br: 15,
      etf_ext: 15,
    },
  },
  {
    id: 'growth_fire',
    label: 'Longo Prazo / Crescimento',
    targets: {
      reserve_d0: 10,
      rf_pos: 10,
      ipca: 20,
      prefixado: 0,
      fiis: 15,
      acoes_br: 20,
      etf_ext: 25,
    },
  },
];

export interface AssetClassBreakdownItem {
  assetClass: AssetClassId;
  label: string;
  investedAmount: number;
  currentValue: number;
  actualPct: number;
  targetPct: number;
  diffPct: number;
}

export interface UpcomingMaturityItem {
  asset: PortfolioAsset;
  daysLeft: number;
  isExpired: boolean;
}

export interface PortfolioSummary {
  activeAssets: PortfolioAsset[];
  totalInvested: number;
  totalValue: number;
  totalGain: number;
  totalGainPct: number;
  liquidD0Total: number;
  bucketTotals: Record<PortfolioBucketId, number>;
  classBreakdown: AssetClassBreakdownItem[];
  upcomingMaturities: UpcomingMaturityItem[];
  targetSumPct: number;
  adherenceScorePct: number;
}

export interface RebalanceSuggestion {
  assetClass: AssetClassId;
  label: string;
  currentValue: number;
  currentPct: number;
  targetPct: number;
  suggestedBuy: number;
  postValue: number;
  postPct: number;
}

export interface RebalancePlan {
  scope: RebalanceScope;
  scopedTotalBefore: number;
  contributionAmount: number;
  scopedTotalAfter: number;
  suggestions: RebalanceSuggestion[];
}

export interface PortfolioHistoryPoint {
  month: string;
  label: string;
  totalInvested: number;
  totalValue: number;
  portfolioReturnPct: number;
  cdiReturnPct: number;
  ipcaReturnPct: number;
}

export function normalizePortfolioTargets(
  raw?: Partial<Record<AssetClassId, number>>,
): Record<AssetClassId, number> {
  const out = {} as Record<AssetClassId, number>;
  for (const cls of ASSET_CLASS_ORDER) {
    const val = raw?.[cls];
    out[cls] =
      typeof val === 'number' && Number.isFinite(val)
        ? round2(Math.min(100, Math.max(0, val)))
        : 0;
  }
  return out;
}

export function computePortfolioSummary(
  portfolio: PortfolioState,
  nowDate: Date = new Date(),
): PortfolioSummary {
  const activeAssets = portfolio.assets.filter((a) => !a.deletedAt);
  const targets = normalizePortfolioTargets(portfolio.targetAllocation);

  let totalInvested = 0;
  let totalValue = 0;
  let liquidD0Total = 0;
  const bucketTotals: Record<PortfolioBucketId, number> = {
    reserve: 0,
    housing: 0,
    long_term: 0,
  };
  const classInv = new Map<AssetClassId, number>();
  const classVal = new Map<AssetClassId, number>();
  const upcomingMaturities: UpcomingMaturityItem[] = [];

  const todayMs = new Date(
    nowDate.getFullYear(),
    nowDate.getMonth(),
    nowDate.getDate(),
  ).getTime();

  for (const asset of activeAssets) {
    const inv = Math.max(0, asset.investedAmount);
    const val = Math.max(0, asset.currentValue);
    totalInvested += inv;
    totalValue += val;
    bucketTotals[asset.bucket] = round2((bucketTotals[asset.bucket] ?? 0) + val);
    classInv.set(asset.assetClass, (classInv.get(asset.assetClass) ?? 0) + inv);
    classVal.set(asset.assetClass, (classVal.get(asset.assetClass) ?? 0) + val);

    if (asset.liquidity === 'd0') {
      liquidD0Total += val;
    }

    if (asset.maturityDate && /^\d{4}-\d{2}-\d{2}$/.test(asset.maturityDate)) {
      const [y, m, d] = asset.maturityDate.split('-').map(Number);
      const matMs = new Date(y, m - 1, d).getTime();
      const daysLeft = Math.round((matMs - todayMs) / 86_400_000);
      if (daysLeft <= 90) {
        upcomingMaturities.push({
          asset,
          daysLeft,
          isExpired: daysLeft < 0,
        });
      }
    }
  }

  upcomingMaturities.sort((a, b) => a.daysLeft - b.daysLeft);

  const totalInvestedR = round2(totalInvested);
  const totalValueR = round2(totalValue);
  const totalGain = round2(totalValueR - totalInvestedR);
  const totalGainPct =
    totalInvestedR > 0 ? round2((totalGain / totalInvestedR) * 100) : 0;

  let targetSum = 0;
  let absDeviationSum = 0;

  const classBreakdown: AssetClassBreakdownItem[] = ASSET_CLASS_ORDER.map((cls) => {
    const curVal = round2(classVal.get(cls) ?? 0);
    const curInv = round2(classInv.get(cls) ?? 0);
    const actualPct = totalValueR > 0 ? round2((curVal / totalValueR) * 100) : 0;
    const targetPct = targets[cls];
    targetSum += targetPct;
    absDeviationSum += Math.abs(actualPct - targetPct);
    return {
      assetClass: cls,
      label: ASSET_CLASS_META[cls].label,
      investedAmount: curInv,
      currentValue: curVal,
      actualPct,
      targetPct,
      diffPct: round2(actualPct - targetPct),
    };
  });

  // Aderência simples: 100% - metade da soma das diferenças absolutas (teto em 0..100)
  const adherenceScorePct =
    totalValueR > 0 ? round2(Math.max(0, Math.min(100, 100 - absDeviationSum / 2))) : 0;

  return {
    activeAssets,
    totalInvested: totalInvestedR,
    totalValue: totalValueR,
    totalGain,
    totalGainPct,
    liquidD0Total: round2(liquidD0Total),
    bucketTotals,
    classBreakdown,
    upcomingMaturities,
    targetSumPct: round2(targetSum),
    adherenceScorePct,
  };
}

/**
 * Calculadora de Rebalanceamento somente por novos aportes (zero sugestões de venda).
 * No escopo `long_term`, exclui Reserva e Casa Própria e renormaliza os alvos restantes.
 */
export function computeRebalancePlan(params: {
  portfolio: PortfolioState;
  contributionAmount: number;
  scope: RebalanceScope;
}): RebalancePlan {
  const { portfolio, scope } = params;
  const contributionAmount = round2(Math.max(0, params.contributionAmount));
  const rawTargets = normalizePortfolioTargets(portfolio.targetAllocation);

  const scopedAssets = portfolio.assets.filter(
    (a) => !a.deletedAt && (scope === 'all' || a.bucket === 'long_term'),
  );

  const byClass = new Map<AssetClassId, number>();
  let scopedTotalBefore = 0;
  for (const asset of scopedAssets) {
    const val = Math.max(0, asset.currentValue);
    scopedTotalBefore += val;
    byClass.set(asset.assetClass, (byClass.get(asset.assetClass) ?? 0) + val);
  }
  scopedTotalBefore = round2(scopedTotalBefore);

  // Calcula alvos efetivos renormalizados para 100% dentro do escopo
  const activeClasses =
    scope === 'long_term'
      ? ASSET_CLASS_ORDER.filter((cls) => cls !== 'reserve_d0')
      : [...ASSET_CLASS_ORDER];

  const weightSum = activeClasses.reduce((acc, cls) => acc + rawTargets[cls], 0);
  const effectiveTargets = {} as Record<AssetClassId, number>;
  for (const cls of ASSET_CLASS_ORDER) {
    if (!activeClasses.includes(cls)) {
      effectiveTargets[cls] = 0;
    } else if (weightSum > 0) {
      effectiveTargets[cls] = (rawTargets[cls] / weightSum) * 100;
    } else {
      effectiveTargets[cls] = 100 / activeClasses.length;
    }
  }

  const scopedTotalAfter = round2(scopedTotalBefore + contributionAmount);
  const deficits = new Map<AssetClassId, number>();
  let totalDeficit = 0;

  for (const cls of activeClasses) {
    const cur = byClass.get(cls) ?? 0;
    const ideal = scopedTotalAfter * (effectiveTargets[cls] / 100);
    const deficit = Math.max(0, ideal - cur);
    deficits.set(cls, deficit);
    totalDeficit += deficit;
  }

  let allocatedSoFar = 0;
  const nonzeroClasses = activeClasses.filter((cls) => (deficits.get(cls) ?? 0) > 0);
  const lastNonzero = nonzeroClasses[nonzeroClasses.length - 1];

  const suggestions: RebalanceSuggestion[] = activeClasses.map((cls) => {
    const currentValue = round2(byClass.get(cls) ?? 0);
    const currentPct =
      scopedTotalBefore > 0 ? round2((currentValue / scopedTotalBefore) * 100) : 0;
    const targetPct = round2(effectiveTargets[cls]);

    let suggestedBuy = 0;
    if (contributionAmount > 0 && totalDeficit > 0) {
      const def = deficits.get(cls) ?? 0;
      if (def > 0) {
        if (cls === lastNonzero) {
          suggestedBuy = round2(Math.max(0, contributionAmount - allocatedSoFar));
        } else {
          suggestedBuy = round2((contributionAmount * def) / totalDeficit);
          allocatedSoFar = round2(allocatedSoFar + suggestedBuy);
        }
      }
    }

    const postValue = round2(currentValue + suggestedBuy);
    const postPct = scopedTotalAfter > 0 ? round2((postValue / scopedTotalAfter) * 100) : 0;

    return {
      assetClass: cls,
      label: ASSET_CLASS_META[cls].label,
      currentValue,
      currentPct,
      targetPct,
      suggestedBuy,
      postValue,
      postPct,
    };
  });

  suggestions.sort((a, b) => b.suggestedBuy - a.suggestedBuy || b.targetPct - a.targetPct);

  return {
    scope,
    scopedTotalBefore,
    contributionAmount,
    scopedTotalAfter,
    suggestions,
  };
}

export function buildSnapshotFromPortfolio(
  portfolio: PortfolioState,
  yearMonth?: string,
): PortfolioSnapshot {
  const now = new Date();
  const month =
    yearMonth && /^\d{4}-(0[1-9]|1[0-2])$/.test(yearMonth)
      ? yearMonth
      : `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const summary = computePortfolioSummary(portfolio, now);

  const byClass: Record<string, number> = {};
  for (const item of summary.classBreakdown) {
    if (item.currentValue > 0) byClass[item.assetClass] = item.currentValue;
  }

  return {
    month,
    recordedAt: now.toISOString(),
    totalInvested: summary.totalInvested,
    totalValue: summary.totalValue,
    byClass,
    byBucket: { ...summary.bucketTotals },
  };
}

function formatYearMonthShort(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m) return ym;
  return `${MONTHS_SHORT_PT[m - 1] ?? m}/${String(y).slice(-2)}`;
}

/**
 * Monta série histórica mensal a partir dos snapshots salvos, comparando rentabilidade
 * acumulada da carteira (indexada em 0%) contra CDI e IPCA.
 */
export function buildPortfolioHistorySeries(portfolio: PortfolioState): PortfolioHistoryPoint[] {
  const sorted = [...portfolio.snapshots].sort((a, b) => a.month.localeCompare(b.month));
  if (sorted.length === 0) return [];

  const cdiMonthlyFallback =
    Math.pow(1 + Math.max(0, portfolio.benchmarks.cdiAnnualPct) / 100, 1 / 12) - 1;
  const ipcaMonthlyFallback =
    Math.pow(1 + Math.max(-0.5, portfolio.benchmarks.ipcaAnnualPct / 100), 1 / 12) - 1;

  const baseReturnRatio =
    sorted[0].totalInvested > 0 ? sorted[0].totalValue / sorted[0].totalInvested : 1;

  let cdiFactor = 1;
  let ipcaFactor = 1;

  return sorted.map((snap, idx) => {
    if (idx > 0) {
      const mCdi = portfolio.benchmarks.monthlyCdi?.[snap.month];
      const mIpca = portfolio.benchmarks.monthlyIpca?.[snap.month];
      cdiFactor *= 1 + (typeof mCdi === 'number' ? mCdi / 100 : cdiMonthlyFallback);
      ipcaFactor *= 1 + (typeof mIpca === 'number' ? mIpca / 100 : ipcaMonthlyFallback);
    }

    const ratio = snap.totalInvested > 0 ? snap.totalValue / snap.totalInvested : 1;
    const relativeReturnPct = baseReturnRatio > 0 ? round2(((ratio / baseReturnRatio) - 1) * 100) : 0;

    return {
      month: snap.month,
      label: formatYearMonthShort(snap.month),
      totalInvested: round2(snap.totalInvested),
      totalValue: round2(snap.totalValue),
      portfolioReturnPct: relativeReturnPct,
      cdiReturnPct: round2((cdiFactor - 1) * 100),
      ipcaReturnPct: round2((ipcaFactor - 1) * 100),
    };
  });
}

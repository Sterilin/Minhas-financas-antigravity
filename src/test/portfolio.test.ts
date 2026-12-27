import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PORTFOLIO_STATE, DEFAULT_SETTINGS } from '@/config/appConfig';
import {
  computeRunwayStats,
  computeWealthAllocationSummary,
} from '@/services/analytics/goalStats';
import {
  buildPortfolioHistorySeries,
  buildSnapshotFromPortfolio,
  computePortfolioSummary,
  computeRebalancePlan,
} from '@/services/analytics/portfolioStats';
import {
  applyBackupToState,
  buildSafeBackupExport,
  validateAndParseBackupJson,
} from '@/services/backup/backupService';
import {
  BCB_CACHE_KEY,
  compoundMonthlyRatesPct,
  fetchBcbBenchmarks,
  parseBcbSeries,
} from '@/services/portfolio/bcbBenchmarks';
import {
  buildPortfolioCsvTemplate,
  exportPortfolioToCsv,
  parsePortfolioCsv,
} from '@/services/portfolio/portfolioCsv';
import { mergePortfolioStates } from '@/services/sync/syncOrchestrator';
import type {
  FinancialGoal,
  PortfolioAsset,
  PortfolioState,
  Transaction,
} from '@/types/schemas';

function makeAsset(overrides: Partial<PortfolioAsset>): PortfolioAsset {
  return {
    id: overrides.id ?? 'a1',
    name: overrides.name ?? 'Ativo Teste',
    institution: overrides.institution ?? 'Corretora Demo',
    assetClass: overrides.assetClass ?? 'rf_pos',
    bucket: overrides.bucket ?? 'housing',
    liquidity: overrides.liquidity ?? 'd1',
    investedAmount: overrides.investedAmount ?? 1000,
    currentValue: overrides.currentValue ?? 1100,
    createdAt: overrides.createdAt ?? '2026-01-10T12:00:00.000Z',
    updatedAt: overrides.updatedAt ?? '2026-01-10T12:00:00.000Z',
    ...overrides,
  };
}

describe('Portfolio Analytics, Rebalancing, Sync, BCB, CSV & Backup (v0.9.0)', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('calcula resumo consolidado, liquidez D+0, baldes, aderência e vencimentos próximos (<=90d)', () => {
    const now = new Date('2026-12-01T12:00:00.000Z');
    const portfolio: PortfolioState = {
      ...DEFAULT_PORTFOLIO_STATE,
      assets: [
        makeAsset({
          id: 'selic',
          assetClass: 'reserve_d0',
          bucket: 'reserve',
          liquidity: 'd0',
          investedAmount: 10000,
          currentValue: 11000,
        }),
        makeAsset({
          id: 'cdb_soon',
          assetClass: 'rf_pos',
          bucket: 'housing',
          liquidity: 'maturity',
          maturityDate: '2027-01-15',
          investedAmount: 20000,
          currentValue: 22000,
        }),
        makeAsset({
          id: 'cdb_far',
          assetClass: 'ipca',
          bucket: 'long_term',
          liquidity: 'maturity',
          maturityDate: '2029-05-10',
          investedAmount: 15000,
          currentValue: 17000,
        }),
        makeAsset({
          id: 'deleted',
          assetClass: 'acoes_br',
          bucket: 'long_term',
          liquidity: 'd1',
          investedAmount: 99999,
          currentValue: 99999,
          deletedAt: '2026-11-01T00:00:00.000Z',
        }),
      ],
    };

    const summary = computePortfolioSummary(portfolio, now);
    expect(summary.activeAssets).toHaveLength(3);
    expect(summary.totalInvested).toBe(45000);
    expect(summary.totalValue).toBe(50000);
    expect(summary.totalGain).toBe(5000);
    expect(summary.totalGainPct).toBeCloseTo(11.11, 2);
    expect(summary.liquidD0Total).toBe(11000);
    expect(summary.bucketTotals).toEqual({
      reserve: 11000,
      housing: 22000,
      long_term: 17000,
    });
    expect(summary.targetSumPct).toBe(100);
    expect(summary.adherenceScorePct).toBeGreaterThan(0);
    expect(summary.adherenceScorePct).toBeLessThanOrEqual(100);
    expect(summary.upcomingMaturities).toHaveLength(1);
    expect(summary.upcomingMaturities[0].asset.id).toBe('cdb_soon');
    expect(summary.upcomingMaturities[0].daysLeft).toBe(45);
  });

  it('gera plano de rebalanceamento somente de compra para escopos all e long_term', () => {
    const portfolio: PortfolioState = {
      ...DEFAULT_PORTFOLIO_STATE,
      targetAllocation: {
        reserve_d0: 25,
        rf_pos: 30,
        ipca: 20,
        prefixado: 5,
        fiis: 5,
        acoes_br: 5,
        etf_ext: 10,
      },
      assets: [
        makeAsset({ id: 'r1', assetClass: 'reserve_d0', bucket: 'reserve', liquidity: 'd0', currentValue: 20000 }),
        makeAsset({ id: 'lt1', assetClass: 'fiis', bucket: 'long_term', liquidity: 'd1', currentValue: 10000 }),
      ],
    };

    const planAll = computeRebalancePlan({
      portfolio,
      contributionAmount: 5000,
      scope: 'all',
    });
    const sumAll = planAll.suggestions.reduce((acc, s) => acc + s.suggestedBuy, 0);
    expect(sumAll).toBeCloseTo(5000, 2);
    expect(planAll.suggestions.every((s) => s.suggestedBuy >= 0)).toBe(true);

    const planLt = computeRebalancePlan({
      portfolio,
      contributionAmount: 4000,
      scope: 'long_term',
    });
    expect(planLt.suggestions.some((s) => s.assetClass === 'reserve_d0')).toBe(false);
    const sumTargets = planLt.suggestions.reduce((acc, s) => acc + s.targetPct, 0);
    expect(sumTargets).toBeCloseTo(100, 1);
    const sumLt = planLt.suggestions.reduce((acc, s) => acc + s.suggestedBuy, 0);
    expect(sumLt).toBeCloseTo(4000, 2);
    expect(planLt.suggestions.every((s) => s.suggestedBuy >= 0)).toBe(true);
  });

  it('integra D+0 ao Runway e portfolio_bucket às metas sem dupla contagem contra o caixa', () => {
    const txs: Transaction[] = [
      {
        id: 't1',
        date: '2026-10-10',
        fiscalYear: 2026,
        fiscalMonth: 9,
        description: 'SALARIO',
        amount: 6000,
        balanceAfter: 10000,
        type: 'income',
        source: 'bradesco',
        category: 'Salário',
        categorySource: 'rule',
        isIgnored: false,
      },
      {
        id: 't2',
        date: '2026-10-11',
        fiscalYear: 2026,
        fiscalMonth: 9,
        description: 'ALUGUEL',
        amount: 2000,
        type: 'expense',
        source: 'bradesco',
        category: 'Aluguel',
        categorySource: 'rule',
        isIgnored: false,
      },
    ];

    const runwayWithoutD0 = computeRunwayStats(txs, DEFAULT_SETTINGS, 'lifestyle', 0);
    const runwayWithD0 = computeRunwayStats(txs, DEFAULT_SETTINGS, 'lifestyle', 15000);
    expect(runwayWithoutD0.cashBalance).toBe(10000);
    expect(runwayWithoutD0.realBalance).toBe(10000);
    expect(runwayWithD0.cashBalance).toBe(10000);
    expect(runwayWithD0.portfolioLiquidD0).toBe(15000);
    expect(runwayWithD0.realBalance).toBe(25000);

    const goals: FinancialGoal[] = [
      {
        id: 'g_house',
        title: 'Entrada Casa',
        targetAmount: 100000,
        currentAmount: 0,
        priority: 'alta',
        allocationMode: 'portfolio_bucket',
        linkedBucket: 'housing',
      },
    ];

    const alloc = computeWealthAllocationSummary({
      goals,
      runway: runwayWithD0,
      runwayTargetMonths: 6,
      portfolioBucketTotals: { reserve: 15000, housing: 40000, long_term: 20000 },
    });

    expect(alloc.effectiveCurrentByGoalId.g_house).toBe(40000);
    expect(alloc.totalAllocatedFromPortfolio).toBe(40000);
    expect(alloc.totalAllocatedFromCash).toBe(0);
    expect(alloc.overAllocatedAmount).toBe(0);
  });

  it('mescla carteiras (updatedAt, tombstone 90d e snapshot único por mês) e constrói série histórica', () => {
    const nowIso = new Date().toISOString();
    const oldTombstoneIso = new Date(Date.now() - 120 * 86_400_000).toISOString();

    const local: PortfolioState = {
      ...DEFAULT_PORTFOLIO_STATE,
      assets: [
        makeAsset({ id: 'a1', currentValue: 1000, updatedAt: '2026-10-01T10:00:00.000Z' }),
        makeAsset({ id: 'old_del', deletedAt: oldTombstoneIso, updatedAt: oldTombstoneIso }),
      ],
      snapshots: [
        {
          month: '2026-09',
          recordedAt: '2026-09-30T10:00:00.000Z',
          totalInvested: 10000,
          totalValue: 10500,
          byClass: { rf_pos: 10500 },
          byBucket: { housing: 10500 },
        },
        {
          month: '2026-10',
          recordedAt: '2026-10-15T10:00:00.000Z',
          totalInvested: 11000,
          totalValue: 11600,
          byClass: { rf_pos: 11600 },
          byBucket: { housing: 11600 },
        },
      ],
      updatedAt: '2026-10-15T10:00:00.000Z',
    };

    const remote: PortfolioState = {
      ...DEFAULT_PORTFOLIO_STATE,
      assets: [
        makeAsset({ id: 'a1', currentValue: 2500, updatedAt: '2026-11-01T10:00:00.000Z' }),
        makeAsset({ id: 'a2', currentValue: 5000, updatedAt: nowIso }),
      ],
      snapshots: [
        {
          month: '2026-10',
          recordedAt: '2026-10-30T10:00:00.000Z',
          totalInvested: 11000,
          totalValue: 11900,
          byClass: { rf_pos: 11900 },
          byBucket: { housing: 11900 },
        },
      ],
      updatedAt: '2026-11-01T10:00:00.000Z',
    };

    const merged = mergePortfolioStates(local, remote);
    expect(merged.assets.find((a) => a.id === 'a1')?.currentValue).toBe(2500);
    expect(merged.assets.some((a) => a.id === 'a2')).toBe(true);
    expect(merged.assets.some((a) => a.id === 'old_del')).toBe(false);
    expect(merged.snapshots).toHaveLength(2);
    expect(merged.snapshots.find((s) => s.month === '2026-10')?.totalValue).toBe(11900);

    const series = buildPortfolioHistorySeries(merged);
    expect(series).toHaveLength(2);
    expect(series[0].portfolioReturnPct).toBe(0);
    expect(series[1].portfolioReturnPct).toBeGreaterThan(0);
    expect(series[1].cdiReturnPct).toBeGreaterThan(0);

    const snap = buildSnapshotFromPortfolio(merged, '2026-12');
    expect(snap.month).toBe('2026-12');
    expect(snap.totalValue).toBe(7500);
  });

  it('converte séries BCB, aplica cache 24h e faz fallback silencioso em erro', async () => {
    const parsed = parseBcbSeries([
      { data: '01/11/2026', valor: '0.85' },
      { data: '01/12/2026', valor: '0.90' },
      { data: 'invalido', valor: '1.0' },
    ]);
    expect(parsed).toEqual({ '2026-11': 0.85, '2026-12': 0.9 });
    expect(compoundMonthlyRatesPct([1, 1, 1])).toBeCloseTo(3.03, 2);

    const fetchOk = vi.fn().mockImplementation(async (url: string) => ({
      ok: true,
      json: async () =>
        url.includes('4391')
          ? [{ data: '01/12/2026', valor: '0.87' }]
          : [{ data: '01/12/2026', valor: '0.35' }],
    }));

    const first = await fetchBcbBenchmarks({ forceRefresh: true, fetchImpl: fetchOk as unknown as typeof fetch });
    expect(first?.source).toBe('bcb');
    expect(first?.cdiAnnualPct).toBeCloseTo(0.87, 2);
    expect(window.localStorage.getItem(BCB_CACHE_KEY)).toBeTruthy();

    // Deve usar cache sem chamar fetch novamente
    const cached = await fetchBcbBenchmarks({ forceRefresh: false, fetchImpl: fetchOk as unknown as typeof fetch });
    expect(cached?.cdiAnnualPct).toBeCloseTo(0.87, 2);
    expect(fetchOk).toHaveBeenCalledTimes(2);

    // Erro de rede retorna null silenciosamente
    const fetchFail = vi.fn().mockRejectedValue(new Error('offline'));
    const failed = await fetchBcbBenchmarks({ forceRefresh: true, fetchImpl: fetchFail as unknown as typeof fetch });
    expect(failed).toBeNull();
  });

  it('faz roundtrip de CSV da carteira e de Backup JSON seguro (merge e replace)', () => {
    const template = buildPortfolioCsvTemplate();
    expect(template).toContain('Tesouro Selic Exemplo');

    const original = [
      makeAsset({
        id: 'csv1',
        name: 'Tesouro IPCA+',
        institution: 'Corretora A',
        assetClass: 'ipca',
        bucket: 'housing',
        liquidity: 'd1',
        maturityDate: '2029-05-15',
        investedAmount: 10000.5,
        currentValue: 11250.75,
        notes: 'Entrada',
      }),
    ];
    const csv = exportPortfolioToCsv(original);
    const parsedCsv = parsePortfolioCsv(csv);
    expect(parsedCsv.assets).toHaveLength(1);
    expect(parsedCsv.assets[0].name).toBe('Tesouro IPCA+');
    expect(parsedCsv.assets[0].assetClass).toBe('ipca');
    expect(parsedCsv.assets[0].investedAmount).toBe(10000.5);
    expect(parsedCsv.assets[0].currentValue).toBe(11250.75);

    const portfolio: PortfolioState = {
      ...DEFAULT_PORTFOLIO_STATE,
      assets: original,
      snapshots: [
        {
          month: '2026-10',
          recordedAt: '2026-10-30T10:00:00.000Z',
          totalInvested: 10000.5,
          totalValue: 11250.75,
          byClass: { ipca: 11250.75 },
          byBucket: { housing: 11250.75 },
        },
      ],
    };

    const exported = buildSafeBackupExport({
      settings: DEFAULT_SETTINGS,
      categoryRules: [],
      manualOverrides: {},
      goals: [],
      portfolio,
    });
    const parseRes = validateAndParseBackupJson(JSON.stringify(exported));
    expect(parseRes.ok).toBe(true);
    if (!parseRes.ok) return;
    expect(parseRes.preview.counts.portfolioAssets).toBe(1);

    const replaced = applyBackupToState(
      {
        settings: { ...DEFAULT_SETTINGS, allowedEmail: 'user@example.com' },
        categoryRules: [],
        manualOverrides: {},
        goals: [],
      },
      parseRes.preview.payload,
      'replace',
    );
    expect(replaced.settings.allowedEmail).toBe('user@example.com');
    expect(replaced.portfolio.assets).toHaveLength(1);
    expect(replaced.portfolio.snapshots).toHaveLength(1);

    const merged = applyBackupToState(
      {
        settings: { ...DEFAULT_SETTINGS, allowedEmail: 'user@example.com' },
        categoryRules: [],
        manualOverrides: {},
        goals: [],
        portfolio: {
          ...DEFAULT_PORTFOLIO_STATE,
          assets: [makeAsset({ id: 'local_only', currentValue: 500 })],
        },
      },
      parseRes.preview.payload,
      'merge',
    );
    expect(merged.portfolio.assets).toHaveLength(2);
  });
});

import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  Download,
  Edit3,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';
import { HelpTip } from '@/components/ui/HelpTip';
import { PortfolioAssetModal } from '@/features/goals/PortfolioAssetModal';
import {
  PortfolioHistoryChart,
  type PortfolioChartMode,
} from '@/features/goals/PortfolioHistoryChart';
import {
  ASSET_CLASS_META,
  ASSET_CLASS_ORDER,
  buildPortfolioHistorySeries,
  computeRebalancePlan,
  LIQUIDITY_LABELS,
  PORTFOLIO_BUCKET_LABELS,
  PORTFOLIO_TARGET_PRESETS,
  type PortfolioSummary,
} from '@/services/analytics/portfolioStats';
import { fetchBcbBenchmarks } from '@/services/portfolio/bcbBenchmarks';
import {
  buildPortfolioCsvTemplate,
  exportPortfolioToCsv,
  parsePortfolioCsv,
} from '@/services/portfolio/portfolioCsv';
import { useFinanceData } from '@/state/FinanceDataContext';
import { useSettings } from '@/state/SettingsContext';
import type { AssetClassId, PortfolioAsset, PortfolioBucketId } from '@/types/schemas';
import '@/features/goals/PortfolioTab.css';

const currencyFmt = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

const pct1Fmt = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

function formatDatePt(iso?: string): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '—';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

function downloadTextFile(content: string, fileName: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

interface PortfolioTabProps {
  summary: PortfolioSummary;
  suggestedContribution?: number;
}

export function PortfolioTab({ summary, suggestedContribution = 0 }: PortfolioTabProps) {
  const { resolvedTheme } = useSettings();
  const {
    portfolio,
    savePortfolioAsset,
    deletePortfolioAsset,
    batchUpdatePortfolioAssets,
    recordPortfolioSnapshot,
    setPortfolioTargetAllocation,
    setPortfolioRebalanceScope,
    setPortfolioBenchmarks,
    importPortfolioAssets,
  } = useFinanceData();

  const csvInputRef = useRef<HTMLInputElement | null>(null);
  const bcbTriedRef = useRef(false);

  const [isAssetModalOpen, setIsAssetModalOpen] = useState(false);
  const [editingAsset, setEditingAsset] = useState<PortfolioAsset | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [batchMode, setBatchMode] = useState(false);
  const [batchDrafts, setBatchDrafts] = useState<
    Record<string, { investedAmount: string; currentValue: string }>
  >({});

  const [rebalanceAmount, setRebalanceAmount] = useState(() =>
    suggestedContribution > 0 ? String(Math.round(suggestedContribution)) : '2000',
  );
  const [chartMode, setChartMode] = useState<PortfolioChartMode>('value');
  const [bcbLoading, setBcbLoading] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const showFeedback = (msg: string) => {
    setErrorMsg(null);
    setFeedbackMsg(msg);
    window.setTimeout(() => {
      setFeedbackMsg((curr) => (curr === msg ? null : curr));
    }, 3400);
  };

  // Busca automática pública CDI/IPCA do Banco Central (cache 24h, fallback silencioso)
  const handleRefreshBcb = async (forceRefresh: boolean) => {
    setBcbLoading(true);
    try {
      const result = await fetchBcbBenchmarks({ forceRefresh });
      if (result) {
        setPortfolioBenchmarks(result);
        if (forceRefresh) {
          showFeedback(
            `CDI (${pct1Fmt.format(result.cdiAnnualPct)}%) e IPCA (${pct1Fmt.format(result.ipcaAnnualPct)}%) atualizados via Banco Central.`,
          );
        }
      } else if (forceRefresh) {
        setErrorMsg(
          'Não foi possível consultar o Banco Central agora. Você pode editar CDI e IPCA manualmente.',
        );
      }
    } finally {
      setBcbLoading(false);
    }
  };

  useEffect(() => {
    if (bcbTriedRef.current) return;
    bcbTriedRef.current = true;
    void handleRefreshBcb(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const rebalancePlan = useMemo(
    () =>
      computeRebalancePlan({
        portfolio,
        contributionAmount: Math.max(0, Number(rebalanceAmount) || 0),
        scope: portfolio.rebalanceScope,
      }),
    [portfolio, rebalanceAmount],
  );

  const historyPoints = useMemo(
    () => buildPortfolioHistorySeries(portfolio),
    [portfolio],
  );

  const activePresetId = useMemo(() => {
    for (const preset of PORTFOLIO_TARGET_PRESETS) {
      const matches = ASSET_CLASS_ORDER.every(
        (cls) => Math.abs((portfolio.targetAllocation[cls] ?? 0) - preset.targets[cls]) < 0.01,
      );
      if (matches) return preset.id;
    }
    return null;
  }, [portfolio.targetAllocation]);

  const handleOpenBatchEdit = () => {
    const drafts: Record<string, { investedAmount: string; currentValue: string }> = {};
    for (const a of summary.activeAssets) {
      drafts[a.id] = {
        investedAmount: String(a.investedAmount),
        currentValue: String(a.currentValue),
      };
    }
    setBatchDrafts(drafts);
    setBatchMode(true);
  };

  const handleSaveBatch = () => {
    const updates = summary.activeAssets.map((a) => {
      const d = batchDrafts[a.id];
      const inv = d ? Math.max(0, Number(d.investedAmount) || 0) : a.investedAmount;
      const cur = d ? Math.max(0, Number(d.currentValue) || 0) : a.currentValue;
      return { id: a.id, investedAmount: inv, currentValue: cur };
    });
    batchUpdatePortfolioAssets(updates, true);
    setBatchMode(false);
    showFeedback('Saldos atualizados e snapshot mensal salvo na evolução patrimonial!');
  };

  const handleTargetChange = (cls: AssetClassId, raw: string) => {
    const num = Math.max(0, Math.min(100, Number(raw) || 0));
    setPortfolioTargetAllocation({
      ...portfolio.targetAllocation,
      [cls]: num,
    });
  };

  const handleImportCsv = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parsePortfolioCsv(text);
      if (parsed.assets.length === 0) {
        setErrorMsg(parsed.warnings[0] ?? 'Nenhuma posição válida encontrada no CSV.');
        return;
      }
      importPortfolioAssets(parsed.assets, 'append');
      showFeedback(
        `${parsed.assets.length} posição(ões) importada(s) do CSV.${parsed.warnings.length > 0 ? ` (${parsed.warnings[0]})` : ''}`,
      );
    } catch {
      setErrorMsg('Não foi possível ler o arquivo CSV selecionado.');
    }
  };

  const bucketOrder: PortfolioBucketId[] = ['reserve', 'housing', 'long_term'];
  const effectiveSummary = summary;
  const currentMonthLabel = new Date().toISOString().slice(0, 7);

  return (
    <div id="portfolio-tab-root" className="portfolio-stack">
      {feedbackMsg && (
        <div
          className="glass-surface"
          role="status"
          style={{
            padding: '10px 14px',
            borderRadius: 'var(--radius-md)',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            fontSize: '0.84rem',
            color: 'var(--color-income)',
          }}
        >
          <Check size={15} style={{ flexShrink: 0 }} />
          <span>{feedbackMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div className="sync-error-box" role="alert">
          {errorMsg}
        </div>
      )}

      {/* Barra de benchmarks públicos (BCB CDI/IPCA + edição manual) */}
      <div className="glass-surface portfolio-bench-bar">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <strong className="title-with-help" style={{ fontSize: '0.84rem' }}>
            <span>Benchmarks (CDI &amp; IPCA 12m)</span>
            <HelpTip label="Benchmarks (CDI e IPCA)">
              Referências anuais usadas para comparar a evolução da sua carteira. Os valores podem
              ser atualizados automaticamente pelo Banco Central ou ajustados manualmente.
            </HelpTip>
          </strong>
          <span className="section-caption">
            Fonte: {portfolio.benchmarks.source === 'bcb' ? 'Banco Central' : 'Manual'}
          </span>
        </div>

        <div className="portfolio-bench-inputs">
          <label className="portfolio-bench-field" htmlFor="bench-cdi-input">
            <span>CDI % a.a.</span>
            <input
              id="bench-cdi-input"
              type="number"
              step="0.1"
              min="0"
              max="100"
              className="glass-input tabular-nums"
              value={portfolio.benchmarks.cdiAnnualPct}
              onChange={(e) =>
                setPortfolioBenchmarks({
                  ...portfolio.benchmarks,
                  cdiAnnualPct: Math.max(0, Number(e.target.value) || 0),
                  source: 'manual',
                })
              }
            />
          </label>
          <label className="portfolio-bench-field" htmlFor="bench-ipca-input">
            <span>IPCA % a.a.</span>
            <input
              id="bench-ipca-input"
              type="number"
              step="0.1"
              min="-20"
              max="100"
              className="glass-input tabular-nums"
              value={portfolio.benchmarks.ipcaAnnualPct}
              onChange={(e) =>
                setPortfolioBenchmarks({
                  ...portfolio.benchmarks,
                  ipcaAnnualPct: Number(e.target.value) || 0,
                  source: 'manual',
                })
              }
            />
          </label>
          <button
            id="btn-refresh-bcb"
            type="button"
            className="glass-button"
            disabled={bcbLoading}
            onClick={() => void handleRefreshBcb(true)}
            style={{ padding: '6px 12px', fontSize: '0.8rem' }}
          >
            <RefreshCw size={14} style={{ flexShrink: 0 }} />
            <span>{bcbLoading ? 'Consultando...' : 'Atualizar BCB'}</span>
          </button>
        </div>
      </div>

      {/* 4 KPIs principais */}
      <div className="portfolio-kpi-grid">
        <article className="glass-card portfolio-kpi-card">
          <span className="portfolio-kpi-label">Carteira Investida</span>
          <strong id="port-kpi-total" className="portfolio-kpi-value tabular-nums privacy-value">
            {currencyFmt.format(effectiveSummary.totalValue)}
          </strong>
          <span className="section-caption">
            {effectiveSummary.activeAssets.length} posição(ões) ativa(s)
          </span>
        </article>

        <article className="glass-card portfolio-kpi-card">
          <span className="portfolio-kpi-label">Total Aportado</span>
          <strong id="port-kpi-invested" className="portfolio-kpi-value tabular-nums privacy-value">
            {currencyFmt.format(effectiveSummary.totalInvested)}
          </strong>
          <span className="section-caption">Custo base registrado</span>
        </article>

        <article className="glass-card portfolio-kpi-card">
          <span className="portfolio-kpi-label">Rentabilidade</span>
          <strong
            id="port-kpi-gain"
            className="portfolio-kpi-value tabular-nums privacy-value"
            style={{
              color:
                effectiveSummary.totalGain >= 0 ? 'var(--color-income)' : 'var(--color-expense)',
            }}
          >
            {effectiveSummary.totalGain >= 0 ? '+' : ''}
            {currencyFmt.format(effectiveSummary.totalGain)}
          </strong>
          <span className="section-caption tabular-nums">
            {effectiveSummary.totalGainPct >= 0 ? '+' : ''}
            {pct1Fmt.format(effectiveSummary.totalGainPct)}% acumulado
          </span>
        </article>

        <article className="glass-card portfolio-kpi-card">
          <span className="portfolio-kpi-label">Liquidez D+0 &amp; Aderência</span>
          <strong id="port-kpi-d0" className="portfolio-kpi-value tabular-nums privacy-value" style={{ color: 'var(--color-balance)' }}>
            {currencyFmt.format(effectiveSummary.liquidD0Total)}
          </strong>
          <span className="section-caption tabular-nums">
            Aderência ao alvo: {pct1Fmt.format(effectiveSummary.adherenceScorePct)}%
          </span>
        </article>
      </div>

      {/* Alerta de vencimentos próximos (<= 90 dias) */}
      {effectiveSummary.upcomingMaturities.length > 0 && (
        <div id="portfolio-maturities-alert" className="portfolio-alert-banner" role="alert">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            <AlertTriangle size={17} style={{ flexShrink: 0, color: 'var(--color-warning)' }} />
            <div>
              <strong>
                {effectiveSummary.upcomingMaturities.length} vencimento(s) próximo(s) (≤ 90 dias)
              </strong>
              <div className="section-caption">
                {effectiveSummary.upcomingMaturities
                  .slice(0, 3)
                  .map((m) =>
                    m.isExpired
                      ? `${m.asset.name} (venceu em ${formatDatePt(m.asset.maturityDate)})`
                      : `${m.asset.name} em ${m.daysLeft}d (${formatDatePt(m.asset.maturityDate)})`,
                  )
                  .join(' · ')}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 3 Baldes de Patrimônio */}
      <div className="portfolio-buckets-grid">
        {bucketOrder.map((bucket) => {
          const val = effectiveSummary.bucketTotals[bucket] ?? 0;
          const pct = effectiveSummary.totalValue > 0 ? (val / effectiveSummary.totalValue) * 100 : 0;
          const count = effectiveSummary.activeAssets.filter((a) => a.bucket === bucket).length;
          return (
            <article key={bucket} className="glass-card portfolio-bucket-card">
              <div className="portfolio-bucket-head">
                <span className="portfolio-kpi-label">{PORTFOLIO_BUCKET_LABELS[bucket]}</span>
                <span className="glass-pill tabular-nums">{pct1Fmt.format(pct)}%</span>
              </div>
              <strong className="portfolio-bucket-val tabular-nums privacy-value">
                {currencyFmt.format(val)}
              </strong>
              <span className="section-caption">{count} ativo(s) vinculado(s)</span>
            </article>
          );
        })}
      </div>

      {/* Alvo vs Real & Rebalanceamento por Novos Aportes */}
      <section className="glass-card portfolio-section-card" aria-labelledby="port-rebalance-title">
        <div className="portfolio-section-head">
          <div>
            <h2 id="port-rebalance-title" className="section-heading title-with-help">
              <span>Alvo vs Real &amp; Rebalanceamento (Apenas Aportes)</span>
              <HelpTip label="Rebalanceamento por Aportes">
                Defina sua alocação ideal por classe. O cálculo nunca sugere vendas — direciona o
                próximo aporte para as classes abaixo do alvo.
              </HelpTip>
            </h2>
          </div>
          <span
            id="port-target-sum-badge"
            className={`glass-pill ${
              Math.abs(effectiveSummary.targetSumPct - 100) < 0.05
                ? 'glass-pill-income'
                : 'glass-pill-warning'
            }`}
          >
            Soma dos alvos: {pct1Fmt.format(effectiveSummary.targetSumPct)}%
          </span>
        </div>

        <div className="portfolio-preset-row" role="group" aria-label="Perfis de alocação">
          {PORTFOLIO_TARGET_PRESETS.map((preset) => (
            <button
              key={preset.id}
              id={`btn-port-preset-${preset.id}`}
              type="button"
              className="portfolio-preset-btn"
              aria-pressed={activePresetId === preset.id}
              onClick={() => {
                setPortfolioTargetAllocation(preset.targets);
                showFeedback(`Perfil "${preset.label}" aplicado aos alvos.`);
              }}
            >
              {preset.label}
            </button>
          ))}
        </div>

        <div className="portfolio-targets-grid">
          {effectiveSummary.classBreakdown.map((item) => {
            const meta = ASSET_CLASS_META[item.assetClass];
            const color = resolvedTheme === 'dark' ? meta.darkColor : meta.lightColor;
            return (
              <div key={item.assetClass} className="portfolio-target-row">
                <div className="portfolio-class-label">
                  <span
                    className="portfolio-class-dot"
                    style={{ backgroundColor: color }}
                    aria-hidden="true"
                  />
                  <span>{item.label}</span>
                </div>

                <div className="portfolio-bar-track" title={`Real: ${pct1Fmt.format(item.actualPct)}% | Alvo: ${pct1Fmt.format(item.targetPct)}%`}>
                  <div
                    className="portfolio-bar-fill"
                    style={{
                      width: `${Math.min(100, item.actualPct)}%`,
                      backgroundColor: color,
                    }}
                  />
                  <div
                    className="portfolio-bar-target-marker"
                    style={{ left: `${Math.min(99, item.targetPct)}%` }}
                  />
                </div>

                <span className="portfolio-actual-cell tabular-nums" style={{ fontSize: '0.82rem', textAlign: 'right' }}>
                  {pct1Fmt.format(item.actualPct)}%
                </span>

                <input
                  id={`port-target-${item.assetClass}`}
                  type="number"
                  min="0"
                  max="100"
                  step="1"
                  aria-label={`Alvo percentual para ${item.label}`}
                  className="glass-input portfolio-target-input tabular-nums"
                  value={portfolio.targetAllocation[item.assetClass] ?? 0}
                  onChange={(e) => handleTargetChange(item.assetClass, e.target.value)}
                />

                <span
                  className="portfolio-diff-cell tabular-nums"
                  style={{
                    textAlign: 'right',
                    fontSize: '0.8rem',
                    fontWeight: 600,
                    color:
                      Math.abs(item.diffPct) < 1
                        ? 'var(--text-secondary)'
                        : item.diffPct > 0
                          ? 'var(--color-warning)'
                          : 'var(--color-income)',
                  }}
                >
                  {item.diffPct >= 0 ? '+' : ''}
                  {pct1Fmt.format(item.diffPct)} pp
                </span>
              </div>
            );
          })}
        </div>

        <div className="portfolio-rebal-controls">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span className="goal-field-label">Escopo do rebalanceamento</span>
            <div className="goals-segmented" role="group" aria-label="Escopo de rebalanceamento">
              <button
                id="rebal-scope-all"
                type="button"
                className="goals-segmented-btn"
                aria-pressed={portfolio.rebalanceScope === 'all'}
                onClick={() => setPortfolioRebalanceScope('all')}
              >
                Carteira Completa
              </button>
              <button
                id="rebal-scope-long_term"
                type="button"
                className="goals-segmented-btn"
                aria-pressed={portfolio.rebalanceScope === 'long_term'}
                onClick={() => setPortfolioRebalanceScope('long_term')}
              >
                Longo Prazo (sem Reserva)
              </button>
            </div>
          </div>

          <label className="goal-form-field" style={{ minWidth: 200 }} htmlFor="rebalance-amount-input">
            <span className="goal-field-label">Novo aporte (R$)</span>
            <input
              id="rebalance-amount-input"
              type="number"
              min="0"
              step="50"
              className="glass-input tabular-nums"
              value={rebalanceAmount}
              onChange={(e) => setRebalanceAmount(e.target.value)}
            />
          </label>
        </div>

        {rebalancePlan.contributionAmount > 0 && (
          <div id="portfolio-rebal-suggestions" className="portfolio-rebal-list">
            {rebalancePlan.suggestions
              .filter((s) => s.suggestedBuy > 0 || s.targetPct > 0)
              .map((s) => (
                <div key={s.assetClass} className="portfolio-rebal-item">
                  <strong>{s.label}</strong>
                  <span className="section-caption tabular-nums">
                    {pct1Fmt.format(s.currentPct)}% → {pct1Fmt.format(s.postPct)}% (alvo {pct1Fmt.format(s.targetPct)}%)
                  </span>
                  <strong
                    className="tabular-nums privacy-value"
                    style={{
                      textAlign: 'right',
                      color: s.suggestedBuy > 0 ? 'var(--color-income)' : 'var(--text-tertiary)',
                    }}
                  >
                    {s.suggestedBuy > 0
                      ? `Comprar ${currencyFmt.format(s.suggestedBuy)}`
                      : 'Aguardar'}
                  </strong>
                </div>
              ))}
          </div>
        )}
      </section>

      {/* Posições, Edição em Lote & CSV */}
      <section className="glass-card portfolio-section-card" aria-labelledby="port-assets-title">
        <div className="portfolio-toolbar">
          <div>
            <h2 id="port-assets-title" className="section-heading title-with-help">
              <span>Posições da Carteira ({effectiveSummary.activeAssets.length})</span>
              <HelpTip label="Posições e Snapshot">
                Atualize seus saldos uma vez por mês e salve um <strong>Snapshot</strong> para
                registrar o fechamento mensal e acompanhar a evolução patrimonial.
              </HelpTip>
            </h2>
          </div>

          <div className="portfolio-actions-group">
            <input
              ref={csvInputRef}
              id="input-import-portfolio-csv"
              type="file"
              accept=".csv,text/csv"
              className="sr-only"
              onChange={(e) => void handleImportCsv(e)}
            />

            <button
              id="btn-download-portfolio-template"
              type="button"
              className="glass-button"
              style={{ padding: '7px 11px', fontSize: '0.78rem' }}
              onClick={() => {
                downloadTextFile(
                  buildPortfolioCsvTemplate(),
                  'modelo-carteira-minhas-financas.csv',
                  'text/csv;charset=utf-8',
                );
                showFeedback('Modelo CSV baixado.');
              }}
            >
              <Download size={14} style={{ flexShrink: 0 }} />
              <span>Modelo CSV</span>
            </button>

            <button
              id="btn-export-portfolio-csv"
              type="button"
              className="glass-button"
              style={{ padding: '7px 11px', fontSize: '0.78rem' }}
              onClick={() => {
                downloadTextFile(
                  exportPortfolioToCsv(effectiveSummary.activeAssets),
                  `carteira-${currentMonthLabel}.csv`,
                  'text/csv;charset=utf-8',
                );
                showFeedback('Posições exportadas em CSV.');
              }}
            >
              <Download size={14} style={{ flexShrink: 0 }} />
              <span>Exportar CSV</span>
            </button>

            <button
              type="button"
              className="glass-button"
              style={{ padding: '7px 11px', fontSize: '0.78rem' }}
              onClick={() => csvInputRef.current?.click()}
            >
              <Upload size={14} style={{ flexShrink: 0 }} />
              <span>Importar CSV</span>
            </button>

            {effectiveSummary.activeAssets.length > 0 && !batchMode && (
              <button
                id="btn-batch-edit-assets"
                type="button"
                className="glass-button"
                style={{ padding: '7px 12px', fontSize: '0.8rem' }}
                onClick={handleOpenBatchEdit}
              >
                <Edit3 size={14} style={{ flexShrink: 0 }} />
                <span>Atualizar Saldos do Mês</span>
              </button>
            )}

            {batchMode && (
              <>
                <button
                  type="button"
                  className="glass-button"
                  style={{ padding: '7px 12px', fontSize: '0.8rem' }}
                  onClick={() => setBatchMode(false)}
                >
                  Cancelar
                </button>
                <button
                  id="btn-save-batch-snapshot"
                  type="button"
                  className="glass-button-primary"
                  style={{ padding: '7px 12px', fontSize: '0.8rem' }}
                  onClick={handleSaveBatch}
                >
                  <Check size={14} style={{ flexShrink: 0 }} />
                  <span>Salvar &amp; Registrar Snapshot</span>
                </button>
              </>
            )}

            <button
              id="btn-record-snapshot"
              type="button"
              className="glass-button"
              style={{ padding: '7px 12px', fontSize: '0.8rem' }}
              onClick={() => {
                recordPortfolioSnapshot();
                showFeedback(`Snapshot de ${currentMonthLabel} salvo na evolução patrimonial.`);
              }}
            >
              <Camera size={14} style={{ flexShrink: 0 }} />
              <span>Registrar Snapshot</span>
            </button>

            <button
              id="btn-add-asset"
              type="button"
              className="glass-button-primary"
              style={{ padding: '7px 14px', fontSize: '0.82rem' }}
              onClick={() => {
                setEditingAsset(null);
                setIsAssetModalOpen(true);
              }}
            >
              <Plus size={15} style={{ flexShrink: 0 }} />
              <span>Nova Posição</span>
            </button>
          </div>
        </div>

        {effectiveSummary.activeAssets.length === 0 ? (
          <div style={{ padding: '18px 4px', display: 'flex', flexDirection: 'column', gap: 10 }}>
            <p className="section-caption" style={{ margin: 0 }}>
              Nenhuma posição cadastrada ainda. Adicione seu primeiro ativo ou importe um CSV para
              acompanhar Alvo vs Real e rebalanceamento sem dupla contagem.
            </p>
          </div>
        ) : (
          <div className="portfolio-table-wrap">
            <table className="portfolio-table">
              <thead>
                <tr>
                  <th>Ativo / Instituição</th>
                  <th>Classe</th>
                  <th>Balde</th>
                  <th>Liquidez</th>
                  <th className="is-num">Aportado</th>
                  <th className="is-num">Valor Atual</th>
                  <th className="is-num">Retorno</th>
                  <th className="is-num">Ações</th>
                </tr>
              </thead>
              <tbody>
                {effectiveSummary.activeAssets.map((asset) => {
                  const gain = asset.currentValue - asset.investedAmount;
                  const gainPct =
                    asset.investedAmount > 0 ? (gain / asset.investedAmount) * 100 : 0;
                  const draft = batchDrafts[asset.id];
                  const isConfirmDel = confirmDeleteId === asset.id;

                  return (
                    <tr key={asset.id} id={`port-asset-row-${asset.id}`}>
                      <td>
                        <div style={{ fontWeight: 600 }}>{asset.name}</div>
                        <div className="section-caption">
                          {asset.institution}
                          {asset.maturityDate ? ` · Vence ${formatDatePt(asset.maturityDate)}` : ''}
                        </div>
                      </td>
                      <td>{ASSET_CLASS_META[asset.assetClass].shortLabel}</td>
                      <td>
                        <span className="glass-pill">
                          {asset.bucket === 'reserve'
                            ? 'Reserva'
                            : asset.bucket === 'housing'
                              ? 'Casa Própria'
                              : 'Longo Prazo'}
                        </span>
                      </td>
                      <td>{LIQUIDITY_LABELS[asset.liquidity]}</td>
                      <td className="is-num tabular-nums">
                        {batchMode ? (
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            aria-label={`Aportado de ${asset.name}`}
                            className="glass-input portfolio-batch-input tabular-nums"
                            value={draft?.investedAmount ?? String(asset.investedAmount)}
                            onChange={(e) =>
                              setBatchDrafts((prev) => ({
                                ...prev,
                                [asset.id]: {
                                  investedAmount: e.target.value,
                                  currentValue:
                                    prev[asset.id]?.currentValue ?? String(asset.currentValue),
                                },
                              }))
                            }
                          />
                        ) : (
                          <span className="privacy-value">
                            {currencyFmt.format(asset.investedAmount)}
                          </span>
                        )}
                      </td>
                      <td className="is-num tabular-nums">
                        {batchMode ? (
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            aria-label={`Valor atual de ${asset.name}`}
                            className="glass-input portfolio-batch-input tabular-nums"
                            value={draft?.currentValue ?? String(asset.currentValue)}
                            onChange={(e) =>
                              setBatchDrafts((prev) => ({
                                ...prev,
                                [asset.id]: {
                                  investedAmount:
                                    prev[asset.id]?.investedAmount ?? String(asset.investedAmount),
                                  currentValue: e.target.value,
                                },
                              }))
                            }
                          />
                        ) : (
                          <strong className="privacy-value">
                            {currencyFmt.format(asset.currentValue)}
                          </strong>
                        )}
                      </td>
                      <td
                        className="is-num tabular-nums"
                        style={{
                          color: gain >= 0 ? 'var(--color-income)' : 'var(--color-expense)',
                          fontWeight: 600,
                        }}
                      >
                        <span className="privacy-value">
                          {gain >= 0 ? '+' : ''}
                          {pct1Fmt.format(gainPct)}%
                        </span>
                      </td>
                      <td className="is-num" style={{ whiteSpace: 'nowrap' }}>
                        <div style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                          <button
                            id={`btn-edit-asset-${asset.id}`}
                            type="button"
                            className="glass-icon-btn"
                            aria-label={`Editar ${asset.name}`}
                            onClick={() => {
                              setEditingAsset(asset);
                              setIsAssetModalOpen(true);
                            }}
                          >
                            <Edit3 size={14} />
                          </button>
                          {isConfirmDel ? (
                            <button
                              id={`btn-confirm-delete-asset-${asset.id}`}
                              type="button"
                              className="glass-button"
                              style={{
                                padding: '4px 8px',
                                fontSize: '0.72rem',
                                color: 'var(--color-expense)',
                                borderColor: 'var(--color-expense)',
                              }}
                              onClick={() => {
                                deletePortfolioAsset(asset.id);
                                setConfirmDeleteId(null);
                                showFeedback(`Posição "${asset.name}" removida.`);
                              }}
                            >
                              Confirmar
                            </button>
                          ) : (
                            <button
                              id={`btn-delete-asset-${asset.id}`}
                              type="button"
                              className="glass-icon-btn"
                              aria-label={`Remover ${asset.name}`}
                              onClick={() => setConfirmDeleteId(asset.id)}
                            >
                              <Trash2 size={14} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Evolução Patrimonial */}
      <section className="glass-card portfolio-section-card" aria-labelledby="port-history-title">
        <div className="portfolio-section-head">
          <div>
            <h2 id="port-history-title" className="section-heading title-with-help">
              <span>Evolução Patrimonial ({portfolio.snapshots.length} snapshot(s))</span>
              <HelpTip label="Evolução Patrimonial">
                Histórico mensal salvo a partir dos seus Snapshots. Alterne entre valor em reais e
                retorno percentual comparado ao CDI e IPCA.
              </HelpTip>
            </h2>
          </div>

          <div className="goals-segmented" role="group" aria-label="Modo do gráfico da carteira">
            <button
              id="btn-port-chart-value"
              type="button"
              className="goals-segmented-btn"
              aria-pressed={chartMode === 'value'}
              onClick={() => setChartMode('value')}
            >
              Valor (R$)
            </button>
            <button
              id="btn-port-chart-return"
              type="button"
              className="goals-segmented-btn"
              aria-pressed={chartMode === 'return'}
              onClick={() => setChartMode('return')}
            >
              % vs CDI/IPCA
            </button>
          </div>
        </div>

        {historyPoints.length === 0 ? (
          <p className="section-caption" style={{ margin: 0 }}>
            Clique em <strong>Registrar Snapshot</strong> para iniciar a curva mensal da sua
            carteira.
          </p>
        ) : (
          <PortfolioHistoryChart
            points={historyPoints}
            mode={chartMode}
            theme={resolvedTheme}
          />
        )}
      </section>

      <PortfolioAssetModal
        isOpen={isAssetModalOpen}
        editingAsset={editingAsset}
        onClose={() => {
          setIsAssetModalOpen(false);
          setEditingAsset(null);
        }}
        onSave={(input) => {
          savePortfolioAsset(input);
          showFeedback(editingAsset ? 'Posição atualizada.' : 'Nova posição adicionada à carteira.');
        }}
      />
    </div>
  );
}

import { useMemo, useState } from 'react';
import {
  CalendarCheck2,
  ChevronDown,
  ChevronUp,
  CreditCard,
  FileUp,
  Layers,
  Search,
  Sparkles,
  Wallet,
} from 'lucide-react';
import { APP_VERSION } from '@/config/appConfig';
import { InstallmentsTimelineChart } from '@/features/installments/InstallmentsTimelineChart';
import { ensureAccountsFromSettings } from '@/services/accounts/accountRegistry';
import {
  ensureCategoryDefinitions,
  getCategoryColor,
} from '@/services/analytics/categoryColors';
import {
  computeInstallmentsSummary,
  formatBillingMonthShort,
} from '@/services/analytics/installmentStats';
import { normalizeText } from '@/services/categorizer/categorizer';
import { useFinanceData } from '@/state/FinanceDataContext';
import { useSettings } from '@/state/SettingsContext';
import type { ModuleId } from '@/types/schemas';
import './InstallmentsPage.css';

type StatusTab = 'active' | 'completed' | 'all';
type SortKey = 'remaining_desc' | 'finishing_asc' | 'monthly_desc';

const currencyFmt = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

function formatDatePt(iso: string): string {
  const [y, m, d] = iso.split('-');
  if (!y || !m || !d) return iso;
  return `${d}/${m}/${y}`;
}

interface InstallmentsPageProps {
  onNavigate: (id: ModuleId) => void;
}

export function InstallmentsPage({ onNavigate }: InstallmentsPageProps) {
  const { settings, resolvedTheme } = useSettings();
  const { transactions, pdfFileCount, legacyFileCount, loadDevSampleData } = useFinanceData();
  const accounts = useMemo(() => ensureAccountsFromSettings(settings), [settings]);
  const categoryDefinitions = useMemo(() => ensureCategoryDefinitions(settings), [settings]);

  const [statusTab, setStatusTab] = useState<StatusTab>('active');
  const [cardFilter, setCardFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<SortKey>('remaining_desc');
  const [expandedPlanIds, setExpandedPlanIds] = useState<Record<string, boolean>>({});

  const summary = useMemo(
    () => computeInstallmentsSummary(transactions, accounts, cardFilter),
    [transactions, accounts, cardFilter],
  );

  const filteredPlans = useMemo(() => {
    const base =
      statusTab === 'active'
        ? summary.activePlans
        : statusTab === 'completed'
          ? summary.completedPlans
          : summary.allPlans;

    const query = normalizeText(search);
    const matching = query
      ? base.filter((plan) => {
          const hay = normalizeText(`${plan.merchant} ${plan.category} ${plan.cardLast4 ?? ''}`);
          return hay.includes(query);
        })
      : base;

    return [...matching].sort((a, b) => {
      if (sortBy === 'finishing_asc') {
        if (a.status !== b.status) return a.status === 'active' ? -1 : 1;
        return a.lastInstallmentMonth.localeCompare(b.lastInstallmentMonth);
      }
      if (sortBy === 'monthly_desc') {
        return b.monthlyAmount - a.monthlyAmount;
      }
      return b.remainingAmount - a.remainingAmount;
    });
  }, [summary, statusTab, search, sortBy]);

  const toggleExpand = (planId: string) => {
    setExpandedPlanIds((prev) => ({ ...prev, [planId]: !prev[planId] }));
  };

  const dataBadgeLabel =
    pdfFileCount > 0 && legacyFileCount > 0
      ? `${pdfFileCount} PDFs + Histórico`
      : pdfFileCount > 0
        ? `${pdfFileCount} PDFs`
        : legacyFileCount > 0
          ? 'Histórico 2019–2025'
          : 'Aguardando dados';

  if (transactions.length === 0) {
    return (
      <div className="page-stack">
        <header className="page-header">
          <div>
            <span className="glass-pill glass-pill-balance" style={{ marginBottom: 12 }}>
              <Layers size={12} />
              Ativo na v{APP_VERSION}
            </span>
            <h1 className="page-title">Parcelas</h1>
            <p className="page-subtitle">
              Acompanhamento automático das suas compras parceladas (<code>XX/YY</code>) extraídas
              das faturas do Cartão Santander e do histórico legado.
            </p>
          </div>
        </header>

        <section className="glass-card inst-empty-card">
          <h2 className="section-heading">Nenhum dado sincronizado ainda</h2>
          <p className="page-subtitle" style={{ marginTop: 0 }}>
            Sincronize suas faturas em <strong>Enviar PDF & Sync</strong> para enxergar quanto do
            seu orçamento já está comprometido nos próximos meses e quando cada compra termina.
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <button
              id="inst-empty-open-upload"
              type="button"
              className="glass-button-primary"
              onClick={() => onNavigate('upload')}
            >
              <FileUp size={15} />
              <span>Abrir Enviar PDF & Sync</span>
            </button>
            {import.meta.env.DEV && (
              <button
                id="btn-inst-load-dev-sample"
                type="button"
                className="glass-button"
                onClick={loadDevSampleData}
              >
                <Sparkles size={15} />
                <span>Carregar dados fictícios (Modo DEV)</span>
              </button>
            )}
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
            <span className="glass-pill glass-pill-income">{dataBadgeLabel}</span>
            {summary.referenceMonth && (
              <span className="glass-pill">
                Ref. {formatBillingMonthShort(summary.referenceMonth)}
              </span>
            )}
            <span className="glass-pill">v{APP_VERSION}</span>
          </div>
          <h1 className="page-title">Parcelas</h1>
          <p className="page-subtitle">
            Agrupamento inteligente de compras parceladas do Cartão Santander com saldo restante,
            progresso e previsão de liberação do orçamento mês a mês.
          </p>
        </div>
      </header>

      {summary.allPlans.length === 0 ? (
        <section className="glass-card inst-empty-card">
          <h2 className="section-heading">Nenhuma compra parcelada encontrada</h2>
          <p className="page-subtitle" style={{ marginTop: 0 }}>
            As transações carregadas ainda não possuem marcações de parcela (ex.:{' '}
            <code>02/06</code>). Assim que uma fatura do Cartão Santander com parcelamentos for
            sincronizada, os planos aparecerão automaticamente aqui.
          </p>
        </section>
      ) : (
        <>
          {/* 4 KPI Cards */}
          <section className="inst-kpi-grid" aria-label="Indicadores de parcelamentos">
            <article className="glass-card inst-kpi-card">
              <div className="inst-kpi-top">
                <span className="inst-kpi-label">Parcelas Ativas</span>
                <span className="inst-kpi-icon inst-tone-balance" aria-hidden="true">
                  <Layers size={15} />
                </span>
              </div>
              <div id="inst-active-count" className="inst-kpi-value tabular-nums">
                {summary.activeCount}
              </div>
              <span className="inst-kpi-note">
                {summary.completedCount} quitada{summary.completedCount === 1 ? '' : 's'} no
                histórico
              </span>
            </article>

            <article className="glass-card inst-kpi-card">
              <div className="inst-kpi-top">
                <span className="inst-kpi-label">Comprometido Próx. Mês</span>
                <span className="inst-kpi-icon inst-tone-expense" aria-hidden="true">
                  <CreditCard size={15} />
                </span>
              </div>
              <div
                id="inst-next-month"
                className="inst-kpi-value tabular-nums privacy-value"
              >
                {currencyFmt.format(summary.nextMonthCommitted)}
              </div>
              <span className="inst-kpi-note">
                Fatura atual:{' '}
                <span className="tabular-nums privacy-value">
                  {currencyFmt.format(summary.currentMonthCommitted)}
                </span>
              </span>
            </article>

            <article className="glass-card inst-kpi-card">
              <div className="inst-kpi-top">
                <span className="inst-kpi-label">Saldo Total Restante</span>
                <span className="inst-kpi-icon inst-tone-neutral" aria-hidden="true">
                  <Wallet size={15} />
                </span>
              </div>
              <div
                id="inst-total-remaining"
                className="inst-kpi-value inst-kpi-value-balance tabular-nums privacy-value"
              >
                {currencyFmt.format(summary.totalRemainingAmount)}
              </div>
              <span className="inst-kpi-note">Soma de todas as parcelas futuras ativas</span>
            </article>

            <article className="glass-card inst-kpi-card">
              <div className="inst-kpi-top">
                <span className="inst-kpi-label">Próxima Liberação</span>
                <span className="inst-kpi-icon inst-tone-income" aria-hidden="true">
                  <CalendarCheck2 size={15} />
                </span>
              </div>
              <div
                id="inst-next-release"
                className="inst-kpi-value inst-kpi-value-income tabular-nums"
              >
                {summary.nextReleaseLabel ?? '—'}
              </div>
              <span className="inst-kpi-note">
                {summary.nextReleaseAmount > 0 ? (
                  <>
                    +<span className="tabular-nums privacy-value">{currencyFmt.format(summary.nextReleaseAmount)}</span>
                    /mês livres ({summary.nextReleaseCount}{' '}
                    {summary.nextReleaseCount === 1 ? 'compra' : 'compras'})
                  </>
                ) : (
                  'Nenhuma liberação pendente'
                )}
              </span>
            </article>
          </section>

          {/* Gráfico Escalonado de Comprometimento Futuro */}
          <section className="glass-card inst-panel" aria-labelledby="inst-timeline-heading">
            <div>
              <h2 id="inst-timeline-heading" className="section-heading">
                Projeção de Parcelas Comprometidas
              </h2>
              <p className="section-caption">
                Veja o valor mensal compromissado diminuindo em degraus conforme cada compra chega à
                última parcela.
              </p>
            </div>
            <InstallmentsTimelineChart timeline={summary.timeline} theme={resolvedTheme} />
          </section>

          {/* Explorador de Planos */}
          <section className="glass-card inst-panel" aria-labelledby="inst-plans-heading">
            <div>
              <h2 id="inst-plans-heading" className="section-heading">
                Compras Parceladas
              </h2>
              <p className="section-caption">
                Clique em <em>Ver lançamentos</em> para auditar todas as faturas onde cada compra
                apareceu.
              </p>
            </div>

            <div className="inst-toolbar">
              <div className="inst-segmented" role="group" aria-label="Filtrar por status">
                <button
                  id="inst-tab-active"
                  type="button"
                  className="inst-segmented-btn"
                  aria-pressed={statusTab === 'active'}
                  onClick={() => setStatusTab('active')}
                >
                  Ativas ({summary.activeCount})
                </button>
                <button
                  id="inst-tab-completed"
                  type="button"
                  className="inst-segmented-btn"
                  aria-pressed={statusTab === 'completed'}
                  onClick={() => setStatusTab('completed')}
                >
                  Quitadas ({summary.completedCount})
                </button>
                <button
                  id="inst-tab-all"
                  type="button"
                  className="inst-segmented-btn"
                  aria-pressed={statusTab === 'all'}
                  onClick={() => setStatusTab('all')}
                >
                  Todas ({summary.allPlans.length})
                </button>
              </div>

              <div className="inst-search-sort">
                <div className="inst-search-wrap">
                  <Search
                    size={15}
                    style={{
                      position: 'absolute',
                      left: 12,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      color: 'var(--text-tertiary)',
                    }}
                  />
                  <input
                    id="inst-search-input"
                    type="search"
                    className="glass-input"
                    style={{ paddingLeft: 34 }}
                    placeholder="Buscar estabelecimento ou categoria..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>

                {summary.availableCards.length > 1 && (
                  <select
                    id="inst-card-filter"
                    className="glass-input inst-sort-select"
                    aria-label="Filtrar por cartão"
                    value={cardFilter}
                    onChange={(e) => setCardFilter(e.target.value)}
                  >
                    <option value="all">Todos os cartões</option>
                    {summary.availableCards.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                )}

                <select
                  id="inst-sort-select"
                  className="glass-input inst-sort-select"
                  aria-label="Ordenar parcelas"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortKey)}
                >
                  <option value="remaining_desc">Maior saldo restante</option>
                  <option value="finishing_asc">Termina mais cedo</option>
                  <option value="monthly_desc">Maior parcela mensal</option>
                </select>
              </div>
            </div>

            {filteredPlans.length === 0 ? (
              <div className="empty-state">
                Nenhuma compra parcelada corresponde ao filtro atual.
              </div>
            ) : (
              <div className="inst-plan-list">
                {filteredPlans.map((plan) => {
                  const isExpanded = Boolean(expandedPlanIds[plan.id]);
                  const isDone = plan.status === 'completed';
                  return (
                    <article key={plan.id} className="inst-plan-card">
                      <div className="inst-plan-top">
                        <div className="inst-plan-left">
                          <span className="inst-plan-merchant">{plan.merchant}</span>
                          <div className="inst-plan-badges">
                            <span
                              className={`glass-pill tabular-nums ${
                                isDone ? 'glass-pill-income' : 'glass-pill-balance'
                              }`}
                            >
                              {String(plan.paidInstallments).padStart(2, '0')}/
                              {String(plan.totalInstallments).padStart(2, '0')}
                            </span>
                            <span className="glass-pill">
                              <span
                                style={{
                                  width: 7,
                                  height: 7,
                                  borderRadius: '50%',
                                  backgroundColor: getCategoryColor(
                                    plan.category,
                                    resolvedTheme,
                                    categoryDefinitions,
                                  ),
                                  display: 'inline-block',
                                }}
                              />
                              {plan.category}
                            </span>
                            {plan.cardLast4 && (
                              <span className="glass-pill tabular-nums">
                                •••• {plan.cardLast4}
                              </span>
                            )}
                            <span className="glass-pill">
                              {isDone ? 'Quitada' : `Faltam ${plan.remainingInstallments}`}
                            </span>
                          </div>
                        </div>

                        <div className="inst-plan-right">
                          <div className="inst-plan-monthly tabular-nums privacy-value">
                            {currencyFmt.format(plan.monthlyAmount)}/mês
                          </div>
                          <div className="inst-plan-remaining tabular-nums privacy-value">
                            {isDone
                              ? `Total pago: ${currencyFmt.format(plan.totalAmount)}`
                              : `Restante: ${currencyFmt.format(plan.remainingAmount)}`}
                          </div>
                        </div>
                      </div>

                      <div
                        className="inst-progress-track"
                        role="progressbar"
                        aria-valuenow={Math.round(plan.progressPct)}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-label={`Progresso de ${plan.merchant}`}
                      >
                        <div
                          className={`inst-progress-fill ${
                            isDone ? 'inst-progress-completed' : 'inst-progress-active'
                          }`}
                          style={{ width: `${Math.min(100, Math.max(4, plan.progressPct))}%` }}
                        />
                      </div>

                      <div className="inst-plan-footer">
                        <span>
                          Última parcela: <strong>{formatBillingMonthShort(plan.lastInstallmentMonth)}</strong>{' '}
                          · {isDone ? 'Encerrada em' : 'Libera orçamento em'}{' '}
                          <strong>{formatBillingMonthShort(plan.freeUpMonth)}</strong>
                        </span>

                        <button
                          type="button"
                          className="glass-button"
                          style={{ padding: '5px 10px', fontSize: '0.74rem' }}
                          aria-expanded={isExpanded}
                          onClick={() => toggleExpand(plan.id)}
                        >
                          {isExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                          <span>
                            {isExpanded
                              ? 'Ocultar lançamentos'
                              : `Ver lançamentos (${plan.occurrences.length})`}
                          </span>
                        </button>
                      </div>

                      {isExpanded && (
                        <div className="inst-occurrences-box">
                          {plan.occurrences.map((occ) => (
                            <div key={occ.txId} className="inst-occ-row">
                              <span className="tabular-nums">
                                Parcela {String(occ.current).padStart(2, '0')}/
                                {String(occ.total).padStart(2, '0')} · Fatura{' '}
                                {formatBillingMonthShort(occ.billingMonth)} ({formatDatePt(occ.date)})
                              </span>
                              <strong className="tabular-nums privacy-value">
                                {currencyFmt.format(occ.amount)}
                              </strong>
                            </div>
                          ))}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

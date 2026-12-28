import { useMemo, useState } from 'react';
import {
  BookmarkPlus,
  CheckCircle2,
  Eye,
  EyeOff,
  PiggyBank,
  Search,
} from 'lucide-react';
import { MONTHS_SHORT_PT } from '@/config/appConfig';
import {
  ensureAccountsFromSettings,
  getAccountDotCssVar,
  getAccountLabel,
  isCreditCardTx,
  resolveTransactionAccountId,
} from '@/services/accounts/accountRegistry';
import {
  ensureCategoryDefinitions,
  getCategoryColor,
} from '@/services/analytics/categoryColors';
import {
  PAYMENT_METHOD_LABELS,
  detectPaymentMethod,
  normalizeText,
  suggestMerchantPattern,
} from '@/services/categorizer/categorizer';
import { KNOWN_CATEGORIES } from '@/services/categorizer/defaultRules';
import { useFinanceData } from '@/state/FinanceDataContext';
import { useSettings } from '@/state/SettingsContext';
import type { Transaction } from '@/types/schemas';

const PAGE_SIZE = 100;

const currencyFmt = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

function formatDatePt(iso: string): string {
  const [y, m, d] = iso.split('-');
  return y && m && d ? `${d}/${m}/${y}` : iso;
}

function formatBillingMonthLabel(bm: string): string {
  const [y, m] = bm.split('-').map(Number);
  if (!y || !m) return bm;
  return `${MONTHS_SHORT_PT[m - 1] ?? m}/${String(y).slice(-2)}`;
}

export function AccountTablesTab() {
  const { settings, resolvedTheme } = useSettings();
  const {
    transactions,
    categoryRules,
    addCategoryRule,
    setTransactionCategory,
    setTransactionIgnored,
    setTransactionInvestmentFlow,
  } = useFinanceData();

  const accounts = useMemo(() => ensureAccountsFromSettings(settings), [settings]);
  const categoryDefinitions = useMemo(() => ensureCategoryDefinitions(settings), [settings]);

  const [selectedAccountId, setSelectedAccountId] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState(() => {
    try {
      const preset = window.sessionStorage.getItem('mf_data_category_filter');
      if (preset) {
        window.sessionStorage.removeItem('mf_data_category_filter');
        return preset;
      }
    } catch {
      // ignora erro de sessionStorage
    }
    return 'all';
  });
  const [periodFilter, setPeriodFilter] = useState('all');
  const [showIgnored, setShowIgnored] = useState(false);
  const [onlyInvestments, setOnlyInvestments] = useState(false);
  const [visibleLimit, setVisibleLimit] = useState(PAGE_SIZE);
  const [recentRuleTip, setRecentRuleTip] = useState<string | null>(null);

  const investmentFlowCount = useMemo(
    () => transactions.filter((tx) => Boolean(tx.investmentFlow)).length,
    [transactions],
  );

  const availableCategories = useMemo(() => {
    const set = new Set<string>(KNOWN_CATEGORIES);
    for (const d of categoryDefinitions) set.add(d.name);
    for (const r of categoryRules) set.add(r.category);
    for (const t of transactions) set.add(t.category);
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [categoryDefinitions, categoryRules, transactions]);

  const availablePeriods = useMemo(() => {
    const set = new Set<string>();
    for (const tx of transactions) {
      set.add(`${tx.fiscalYear}-${String(tx.fiscalMonth + 1).padStart(2, '0')}`);
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [transactions]);

  const filtered = useMemo(() => {
    const query = normalizeText(search);
    return transactions.filter((tx) => {
      if (onlyInvestments) {
        if (!tx.investmentFlow) return false;
      } else if (!showIgnored && tx.isIgnored) {
        return false;
      }
      const accId = resolveTransactionAccountId(tx, accounts);
      if (selectedAccountId !== 'all' && accId !== selectedAccountId) return false;
      if (categoryFilter !== 'all' && tx.category !== categoryFilter) return false;
      if (periodFilter !== 'all') {
        const key = `${tx.fiscalYear}-${String(tx.fiscalMonth + 1).padStart(2, '0')}`;
        if (key !== periodFilter) return false;
      }
      if (query) {
        const method = tx.paymentMethod ?? detectPaymentMethod(tx, isCreditCardTx(tx, accounts));
        const hay = normalizeText(
          `${tx.description} ${tx.category} ${PAYMENT_METHOD_LABELS[method]} ${tx.sourceFileName ?? ''} ${getAccountLabel(accId, accounts)}`,
        );
        if (!hay.includes(query)) return false;
      }
      return true;
    });
  }, [transactions, accounts, selectedAccountId, categoryFilter, periodFilter, search, showIgnored, onlyInvestments]);

  const handleQuickCreateRule = (tx: Transaction) => {
    const pattern = suggestMerchantPattern(tx.description);
    if (!pattern) return;
    addCategoryRule({
      pattern,
      matchType: 'contains',
      category: tx.category,
      priority: 90,
      enabled: true,
    });
    setRecentRuleTip(`Regra memorizada: "${pattern}" → ${tx.category}`);
    window.setTimeout(() => setRecentRuleTip(null), 4000);
  };

  return (
    <section className="glass-card data-panel" aria-label="Tabelas por conta e cartão">
      <div className="data-account-pills" role="group" aria-label="Filtrar tabela por conta ou cartão">
        <button
          id="data-acc-pill-all"
          type="button"
          className="data-acc-pill"
          aria-pressed={selectedAccountId === 'all'}
          onClick={() => {
            setSelectedAccountId('all');
            setVisibleLimit(PAGE_SIZE);
          }}
        >
          Todas ({transactions.length})
        </button>
        {accounts.map((acc) => {
          const count = transactions.filter(
            (tx) => resolveTransactionAccountId(tx, accounts) === acc.id,
          ).length;
          return (
            <button
              key={acc.id}
              id={`data-acc-pill-${acc.id}`}
              type="button"
              className="data-acc-pill"
              aria-pressed={selectedAccountId === acc.id}
              onClick={() => {
                setSelectedAccountId(acc.id);
                setVisibleLimit(PAGE_SIZE);
              }}
            >
              <span
                className="data-bal-dot"
                style={{ backgroundColor: getAccountDotCssVar(acc.colorToken) }}
                aria-hidden="true"
              />
              <span>
                {acc.cardLast4 ? `${acc.name} ••${acc.cardLast4}` : acc.name} ({count})
              </span>
            </button>
          );
        })}
      </div>

      <div className="data-filters-row">
        <div style={{ position: 'relative' }}>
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
            id="data-tx-search"
            type="search"
            className="glass-input"
            style={{ paddingLeft: 34 }}
            placeholder="Buscar estabelecimento, categoria ou arquivo..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setVisibleLimit(PAGE_SIZE);
            }}
          />
        </div>

        <select
          id="data-tx-period-filter"
          className="glass-input"
          aria-label="Filtrar por período fiscal"
          value={periodFilter}
          onChange={(e) => {
            setPeriodFilter(e.target.value);
            setVisibleLimit(PAGE_SIZE);
          }}
        >
          <option value="all">Todos os períodos</option>
          {availablePeriods.map((p) => (
            <option key={p} value={p}>
              {formatBillingMonthLabel(p)}
            </option>
          ))}
        </select>

        <select
          id="data-tx-category-filter"
          className="glass-input"
          aria-label="Filtrar por categoria"
          value={categoryFilter}
          onChange={(e) => {
            setCategoryFilter(e.target.value);
            setVisibleLimit(PAGE_SIZE);
          }}
        >
          <option value="all">Todas as categorias</option>
          {availableCategories.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>

        <button
          id="data-tx-toggle-ignored"
          type="button"
          className="glass-button"
          aria-pressed={showIgnored}
          onClick={() => {
            setOnlyInvestments(false);
            setShowIgnored((prev) => !prev);
          }}
        >
          {showIgnored ? <Eye size={14} /> : <EyeOff size={14} />}
          <span>{showIgnored ? 'Ocultar ignorados' : 'Ignorados'}</span>
        </button>

        <button
          id="data-toggle-investments"
          type="button"
          className="glass-button"
          aria-pressed={onlyInvestments}
          onClick={() => setOnlyInvestments((prev) => !prev)}
        >
          <PiggyBank size={14} />
          <span>Aportes/Resgates ({investmentFlowCount})</span>
        </button>
      </div>

      {recentRuleTip && (
        <div className="glass-pill glass-pill-income" style={{ alignSelf: 'flex-start' }}>
          <CheckCircle2 size={14} />
          <span>{recentRuleTip}</span>
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="empty-state">
          Nenhuma transação encontrada para os filtros selecionados.
        </div>
      ) : (
        <>
          <div className="tx-table-wrap">
            <table className="tx-table">
              <thead>
                <tr>
                  <th>Data</th>
                  <th>Descrição</th>
                  <th>Categoria</th>
                  <th style={{ textAlign: 'right' }}>Valor</th>
                  <th>Ações</th>
                </tr>
              </thead>
              <tbody>
                {filtered.slice(0, visibleLimit).map((tx) => {
                  const accId = resolveTransactionAccountId(tx, accounts);
                  const isCard = isCreditCardTx(tx, accounts);
                  const method = tx.paymentMethod ?? detectPaymentMethod(tx, isCard);
                  const targetFlow = tx.type === 'expense' ? 'contribution' : 'redemption';
                  const isMarkedFlow = Boolean(tx.investmentFlow);
                  return (
                    <tr key={tx.id} className={tx.isIgnored && !isMarkedFlow ? 'tx-row-ignored' : ''}>
                      <td className="tabular-nums" style={{ whiteSpace: 'nowrap' }}>
                        {formatDatePt(tx.date)}
                      </td>
                      <td>
                        <div className="tx-desc" title={tx.description}>
                          {tx.description}
                        </div>
                        <div className="tx-submeta">
                          <span>{getAccountLabel(accId, accounts)}</span>
                          <span className="method-micro-tag" style={{ marginLeft: 0 }}>
                            {PAYMENT_METHOD_LABELS[method]}
                          </span>
                          {tx.categorySource === 'learned' && (
                            <span
                              className="glass-pill glass-pill-balance"
                              style={{ padding: '1px 6px', fontSize: '0.65rem' }}
                              title="Categorizada automaticamente pelo aprendizado privado do histórico/edições"
                            >
                              Aprendida
                            </span>
                          )}
                          {tx.billingMonth && (
                            <span>· Ref {formatBillingMonthLabel(tx.billingMonth)}</span>
                          )}
                          {tx.installment && (
                            <span
                              className="glass-pill glass-pill-balance"
                              style={{ padding: '1px 7px', fontSize: '0.68rem' }}
                            >
                              {String(tx.installment.current).padStart(2, '0')}/
                              {String(tx.installment.total).padStart(2, '0')}
                            </span>
                          )}
                          {tx.investmentFlow === 'contribution' && (
                            <span
                              className="glass-pill glass-pill-income"
                              style={{ padding: '1px 7px', fontSize: '0.68rem' }}
                            >
                              Aporte Privado
                            </span>
                          )}
                          {tx.investmentFlow === 'redemption' && (
                            <span
                              className="glass-pill glass-pill-balance"
                              style={{ padding: '1px 7px', fontSize: '0.68rem' }}
                            >
                              Resgate
                            </span>
                          )}
                          {tx.isIgnored && !isMarkedFlow && <span>· Ignorada</span>}
                        </div>
                      </td>
                      <td>
                        <div className="tx-cat-cell">
                          <span
                            className="inline-cat-dot"
                            style={{
                              backgroundColor: getCategoryColor(
                                tx.category,
                                resolvedTheme,
                                categoryDefinitions,
                              ),
                              marginRight: 2,
                              flexShrink: 0,
                            }}
                            aria-hidden="true"
                          />
                          <select
                            className="glass-input tx-cat-select"
                            aria-label={`Categoria de ${tx.description}`}
                            value={tx.category}
                            onChange={(e) => setTransactionCategory(tx.id, e.target.value)}
                          >
                            {availableCategories.map((cat) => (
                              <option key={cat} value={cat}>
                                {cat}
                              </option>
                            ))}
                          </select>
                          {tx.categorySource === 'manual' && (
                            <button
                              type="button"
                              className="glass-icon-btn"
                              title="Memorizar regra para este estabelecimento"
                              aria-label="Memorizar regra para este estabelecimento"
                              onClick={() => handleQuickCreateRule(tx)}
                            >
                              <BookmarkPlus size={15} />
                            </button>
                          )}
                        </div>
                      </td>
                      <td
                        className={`tx-amount tabular-nums privacy-value ${
                          tx.type === 'income' ? 'tx-amount-income' : 'tx-amount-expense'
                        }`}
                      >
                        {tx.type === 'income' ? '+' : '-'}
                        {currencyFmt.format(tx.amount)}
                      </td>
                      <td>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          {!isCard && (
                            <button
                              type="button"
                              className="glass-icon-btn"
                              style={isMarkedFlow ? { color: 'var(--color-income)' } : undefined}
                              title={
                                isMarkedFlow
                                  ? 'Desmarcar como Aporte/Resgate privado'
                                  : tx.type === 'expense'
                                    ? 'Marcar como Aporte (Poupança Privada)'
                                    : 'Marcar como Resgate (Poupança Privada)'
                              }
                              aria-label={
                                isMarkedFlow
                                  ? 'Desmarcar como Aporte ou Resgate privado'
                                  : 'Marcar como Aporte ou Resgate privado'
                              }
                              onClick={() =>
                                setTransactionInvestmentFlow(tx.id, isMarkedFlow ? 'none' : targetFlow)
                              }
                            >
                              <PiggyBank size={15} />
                            </button>
                          )}
                          <button
                            type="button"
                            className="glass-icon-btn"
                            title={tx.isIgnored ? 'Voltar a contabilizar' : 'Ignorar transação'}
                            aria-label={
                              tx.isIgnored ? 'Voltar a contabilizar' : 'Ignorar transação'
                            }
                            onClick={() => setTransactionIgnored(tx.id, !tx.isIgnored)}
                          >
                            {tx.isIgnored ? <Eye size={15} /> : <EyeOff size={15} />}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {filtered.length > visibleLimit && (
            <div style={{ display: 'flex', justifyContent: 'center' }}>
              <button
                type="button"
                className="glass-button"
                onClick={() => setVisibleLimit((prev) => prev + PAGE_SIZE)}
              >
                Carregar mais ({filtered.length - visibleLimit} restantes)
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

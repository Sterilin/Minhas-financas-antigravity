import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  BookmarkPlus,
  CheckCircle2,
  Eye,
  EyeOff,
  PiggyBank,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import { MONTHS_SHORT_PT } from '@/config/appConfig';
import {
  ensureAccountsFromSettings,
  getAccountDotCssVar,
  getAccountLabel,
  isCreditCardTx,
  resolveTransactionAccountId,
} from '@/services/accounts/accountRegistry';
import { CategorySelect } from '@/components/ui/CategorySelect';
import {
  ensureCategoryDefinitions,
  ensureCategoryGroups,
} from '@/services/analytics/categoryColors';
import {
  PAYMENT_METHOD_LABELS,
  detectPaymentMethod,
  normalizeText,
  suggestMerchantPattern,
} from '@/services/categorizer/categorizer';
import { useFinanceData } from '@/state/FinanceDataContext';
import { useSettings } from '@/state/SettingsContext';
import type { ManualTransactionOverride, Transaction } from '@/types/schemas';
import { TransactionDetailModal } from './TransactionDetailModal';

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
  const {
    settings,
    resolvedTheme,
    addIgnorePattern,
    removeIgnorePattern,
    addNoAutoLearnPattern,
    removeNoAutoLearnPattern,
  } = useSettings();
  const {
    transactions,
    categoryRules,
    manualOverrides,
    addCategoryRule,
    setTransactionCategory,
    setTransactionIgnored,
    bulkSetTransactionCategory,
    bulkSetTransactionIgnored,
    restoreManualOverridesSnapshot,
    setTransactionInvestmentFlow,
  } = useFinanceData();

  const accounts = useMemo(() => ensureAccountsFromSettings(settings), [settings]);
  const categoryGroups = useMemo(() => ensureCategoryGroups(settings), [settings]);
  const categoryDefinitions = useMemo(() => ensureCategoryDefinitions(settings), [settings]);
  const ignorePatterns = useMemo(
    () => settings.ignorePatterns ?? [],
    [settings.ignorePatterns],
  );
  const noAutoLearnPatterns = useMemo(
    () => settings.noAutoLearnPatterns ?? [],
    [settings.noAutoLearnPatterns],
  );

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

  // Seleção múltipla, edição em lote, desfazer e inspeção detalhada
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const lastSelectedIdxRef = useRef<number | null>(null);
  const selectAllRef = useRef<HTMLInputElement | null>(null);
  const [bulkCategory, setBulkCategory] = useState<string>(() => {
    const firstValid = categoryDefinitions.find((d) => d.name !== 'Sem Categoria')?.name;
    return firstValid ?? categoryDefinitions[0]?.name ?? 'Outros';
  });
  const [undoState, setUndoState] = useState<{
    message: string;
    snapshot: Record<string, ManualTransactionOverride | undefined>;
  } | null>(null);
  const [inspectedTxId, setInspectedTxId] = useState<string | null>(null);

  useEffect(() => {
    if (!categoryDefinitions.some((d) => d.name === bulkCategory) && categoryDefinitions.length > 0) {
      const fallback = categoryDefinitions.find((d) => d.name !== 'Sem Categoria')?.name ?? categoryDefinitions[0].name;
      setBulkCategory(fallback);
    }
  }, [categoryDefinitions, bulkCategory]);

  const investmentFlowCount = useMemo(
    () => transactions.filter((tx) => Boolean(tx.investmentFlow)).length,
    [transactions],
  );

  // Inclui categorias antigas apenas se ainda existirem em alguma transação (ou filtro ativo)
  const filterExtraCategories = useMemo(() => {
    const defKeys = new Set(categoryDefinitions.map((d) => d.name.trim().toLowerCase()));
    const extras = new Set<string>();
    for (const tx of transactions) {
      const cat = tx.category.trim();
      if (cat && !defKeys.has(cat.toLowerCase())) {
        extras.add(cat);
      }
    }
    if (categoryFilter !== 'all' && !defKeys.has(categoryFilter.trim().toLowerCase())) {
      extras.add(categoryFilter);
    }
    return Array.from(extras).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [categoryDefinitions, transactions, categoryFilter]);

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
          `${tx.description} ${tx.documentNumber ?? ''} ${tx.category} ${PAYMENT_METHOD_LABELS[method]} ${tx.sourceFileName ?? ''} ${getAccountLabel(accId, accounts)}`,
        );
        if (!hay.includes(query)) return false;
      }
      return true;
    });
  }, [transactions, accounts, selectedAccountId, categoryFilter, periodFilter, search, showIgnored, onlyInvestments]);

  const visibleRows = useMemo(() => filtered.slice(0, visibleLimit), [filtered, visibleLimit]);

  // Remove da seleção linhas que saíram dos filtros atuais
  useEffect(() => {
    const visibleSet = new Set(filtered.map((tx) => tx.id));
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev;
      let changed = false;
      const next = new Set<string>();
      for (const id of prev) {
        if (visibleSet.has(id)) next.add(id);
        else changed = true;
      }
      return changed ? next : prev;
    });
  }, [filtered]);

  const selectedVisibleCount = useMemo(
    () => visibleRows.reduce((acc, tx) => acc + (selectedIds.has(tx.id) ? 1 : 0), 0),
    [visibleRows, selectedIds],
  );
  const allVisibleSelected = visibleRows.length > 0 && selectedVisibleCount === visibleRows.length;
  const someVisibleSelected = selectedVisibleCount > 0 && !allVisibleSelected;

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someVisibleSelected;
    }
  }, [someVisibleSelected]);

  const allSelectedIgnored = useMemo(() => {
    if (selectedIds.size === 0) return false;
    const txMap = new Map(transactions.map((t) => [t.id, t]));
    for (const id of selectedIds) {
      if (!txMap.get(id)?.isIgnored) return false;
    }
    return true;
  }, [selectedIds, transactions]);

  const inspectedTx = useMemo(
    () => (inspectedTxId ? (transactions.find((t) => t.id === inspectedTxId) ?? null) : null),
    [inspectedTxId, transactions],
  );

  const handleToggleSelectAllVisible = () => {
    if (allVisibleSelected) {
      setSelectedIds(new Set());
      lastSelectedIdxRef.current = null;
    } else {
      setSelectedIds(new Set(visibleRows.map((tx) => tx.id)));
      lastSelectedIdxRef.current = visibleRows.length - 1;
    }
  };

  const handleToggleRowSelect = (
    rowIdx: number,
    txId: string,
    event: MouseEvent<HTMLInputElement>,
  ) => {
    event.stopPropagation();
    const isShift = event.shiftKey && lastSelectedIdxRef.current !== null;
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (isShift && lastSelectedIdxRef.current !== null) {
        const start = Math.min(lastSelectedIdxRef.current, rowIdx);
        const end = Math.max(lastSelectedIdxRef.current, rowIdx);
        const shouldSelect = !prev.has(txId);
        for (let i = start; i <= end; i += 1) {
          const idAt = visibleRows[i]?.id;
          if (!idAt) continue;
          if (shouldSelect) next.add(idAt);
          else next.delete(idAt);
        }
      } else if (next.has(txId)) {
        next.delete(txId);
      } else {
        next.add(txId);
      }
      return next;
    });
    lastSelectedIdxRef.current = rowIdx;
  };

  const captureOverridesSnapshot = (ids: string[]) => {
    const snapshot: Record<string, ManualTransactionOverride | undefined> = {};
    for (const id of ids) {
      snapshot[id] = manualOverrides[id] ? { ...manualOverrides[id] } : undefined;
    }
    return snapshot;
  };

  const handleApplyBulkCategory = () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0 || !bulkCategory) return;
    const snapshot = captureOverridesSnapshot(ids);
    bulkSetTransactionCategory(ids, bulkCategory);
    setSelectedIds(new Set());
    lastSelectedIdxRef.current = null;
    setUndoState({
      message: `${ids.length} transação(ões) atualizada(s) para "${bulkCategory}".`,
      snapshot,
    });
  };

  const handleApplyBulkIgnored = () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    const nextIgnored = !allSelectedIgnored;
    const snapshot = captureOverridesSnapshot(ids);
    bulkSetTransactionIgnored(ids, nextIgnored);
    setSelectedIds(new Set());
    lastSelectedIdxRef.current = null;
    setUndoState({
      message: nextIgnored
        ? `${ids.length} transação(ões) marcada(s) como ignorada(s).`
        : `${ids.length} transação(ões) restaurada(s) nos totais.`,
      snapshot,
    });
  };

  const handleUndoBulk = () => {
    if (!undoState) return;
    restoreManualOverridesSnapshot(undoState.snapshot);
    setUndoState(null);
  };

  const handleQuickCreateRule = (tx: Transaction) => {
    if (normalizeText(tx.category) === 'sem categoria') {
      setRecentRuleTip('Escolha uma categoria antes de memorizar uma regra.');
      window.setTimeout(() => setRecentRuleTip(null), 4000);
      return;
    }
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

        <CategorySelect
          id="data-tx-category-filter"
          value={categoryFilter}
          onChange={(val) => {
            setCategoryFilter(val);
            setVisibleLimit(PAGE_SIZE);
          }}
          groups={categoryGroups}
          definitions={categoryDefinitions}
          extraCategories={filterExtraCategories}
          allOption={{ value: 'all', label: 'Todas as categorias' }}
          theme={resolvedTheme}
          ariaLabel="Filtrar por categoria"
        />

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

      {undoState && (
        <div className="tx-undo-banner" role="status">
          <span>{undoState.message}</span>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <button
              id="data-tx-bulk-undo"
              type="button"
              className="glass-button"
              style={{ padding: '4px 10px', fontSize: '0.76rem' }}
              onClick={handleUndoBulk}
            >
              <RotateCcw size={13} />
              <span>Desfazer</span>
            </button>
            <button
              type="button"
              className="glass-icon-btn"
              aria-label="Fechar aviso"
              onClick={() => setUndoState(null)}
            >
              <X size={14} />
            </button>
          </div>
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
                  <th className="tx-check-col">
                    <input
                      ref={selectAllRef}
                      id="data-tx-select-all"
                      type="checkbox"
                      className="tx-row-checkbox"
                      aria-label="Selecionar todas visíveis"
                      checked={allVisibleSelected}
                      onChange={handleToggleSelectAllVisible}
                    />
                  </th>
                  <th>Data</th>
                  <th>Descrição</th>
                  <th>Categoria</th>
                  <th style={{ textAlign: 'right' }}>Valor</th>
                  <th>Ações</th>
                </tr>
              </thead>
              <tbody>
                {visibleRows.map((tx, rowIdx) => {
                  const accId = resolveTransactionAccountId(tx, accounts);
                  const isCard = isCreditCardTx(tx, accounts);
                  const method = tx.paymentMethod ?? detectPaymentMethod(tx, isCard);
                  const targetFlow = tx.type === 'expense' ? 'contribution' : 'redemption';
                  const isMarkedFlow = Boolean(tx.investmentFlow);
                  const isSelected = selectedIds.has(tx.id);
                  const rowClasses = [
                    'tx-row-clickable',
                    tx.isIgnored && !isMarkedFlow ? 'tx-row-ignored' : '',
                    isSelected ? 'tx-row-selected' : '',
                  ]
                    .filter(Boolean)
                    .join(' ');
                  return (
                    <tr
                      key={tx.id}
                      className={rowClasses}
                      onClick={() => setInspectedTxId(tx.id)}
                    >
                      <td
                        className="tx-check-col"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          className="tx-row-checkbox"
                          aria-label={`Selecionar ${tx.description}`}
                          checked={isSelected}
                          onChange={() => {
                            // Manipulação principal via onClick para suportar Shift+clique
                          }}
                          onClick={(e) => handleToggleRowSelect(rowIdx, tx.id, e)}
                        />
                      </td>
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
                      <td onClick={(e) => e.stopPropagation()}>
                        <div className="tx-cat-cell">
                          <CategorySelect
                            value={tx.category}
                            onChange={(nextCat) => setTransactionCategory(tx.id, nextCat)}
                            groups={categoryGroups}
                            definitions={categoryDefinitions}
                            theme={resolvedTheme}
                            ariaLabel={`Categoria de ${tx.description}`}
                            compact
                          />
                          {tx.categorySource === 'manual' &&
                            normalizeText(tx.category) !== 'sem categoria' && (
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
                      <td onClick={(e) => e.stopPropagation()}>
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

      {selectedIds.size > 0 &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="tx-bulk-bar"
            role="toolbar"
            aria-label="Ações em lote para transações selecionadas"
          >
            <span className="glass-pill glass-pill-balance tabular-nums">
              {selectedIds.size} selecionada{selectedIds.size === 1 ? '' : 's'}
            </span>

            <CategorySelect
              id="data-tx-bulk-category-select"
              value={bulkCategory}
              onChange={setBulkCategory}
              groups={categoryGroups}
              definitions={categoryDefinitions}
              theme={resolvedTheme}
              ariaLabel="Categoria para aplicar em lote"
              compact
            />

            <button
              id="data-tx-bulk-apply-category"
              type="button"
              className="glass-button-primary"
              onClick={handleApplyBulkCategory}
            >
              Aplicar categoria
            </button>

            <button
              id="data-tx-bulk-toggle-ignore"
              type="button"
              className="glass-button"
              onClick={handleApplyBulkIgnored}
            >
              {allSelectedIgnored ? <Eye size={14} /> : <EyeOff size={14} />}
              <span>{allSelectedIgnored ? 'Restaurar' : 'Ignorar'}</span>
            </button>

            <button
              id="data-tx-bulk-clear"
              type="button"
              className="glass-icon-btn"
              aria-label="Limpar seleção"
              title="Limpar seleção"
              onClick={() => {
                setSelectedIds(new Set());
                lastSelectedIdxRef.current = null;
              }}
            >
              <X size={16} />
            </button>
          </div>,
          document.body,
        )}

      <TransactionDetailModal
        transaction={inspectedTx}
        accounts={accounts}
        groups={categoryGroups}
        definitions={categoryDefinitions}
        rules={categoryRules}
        noAutoLearnPatterns={noAutoLearnPatterns}
        ignorePatterns={ignorePatterns}
        theme={resolvedTheme}
        onClose={() => setInspectedTxId(null)}
        onChangeCategory={setTransactionCategory}
        onQuickCreateRule={handleQuickCreateRule}
        onToggleIgnored={setTransactionIgnored}
        onToggleInvestmentFlow={setTransactionInvestmentFlow}
        onAddNoAutoLearn={addNoAutoLearnPattern}
        onRemoveNoAutoLearn={removeNoAutoLearnPattern}
        onAddIgnorePattern={addIgnorePattern}
        onRemoveIgnorePattern={removeIgnorePattern}
      />
    </section>
  );
}

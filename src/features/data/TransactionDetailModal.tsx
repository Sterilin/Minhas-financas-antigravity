import { useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  Ban,
  BookmarkPlus,
  Eye,
  EyeOff,
  PiggyBank,
  UserRound,
  X,
} from 'lucide-react';
import { MONTHS_SHORT_PT } from '@/config/appConfig';
import { CategorySelect } from '@/components/ui/CategorySelect';
import { getAccountLabel, isCreditCardTx, resolveTransactionAccountId } from '@/services/accounts/accountRegistry';
import {
  DEPRECATED_IGNORE_PATTERNS,
  PAYMENT_METHOD_LABELS,
  detectPaymentMethod,
  extractCounterparty,
  extractMerchantSignature,
  findMatchingRule,
  matchesNoAutoLearn,
  normalizeText,
} from '@/services/categorizer/categorizer';
import type {
  CategoryDefinition,
  CategoryGroup,
  CategoryRule,
  DataOrigin,
  FinancialAccount,
  InvestmentFlowOverride,
  ResolvedTheme,
  Transaction,
} from '@/types/schemas';
import './TransactionDetailModal.css';

const currencyFmt = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

const ORIGIN_LABELS: Record<DataOrigin, string> = {
  pdf: 'Extrato PDF',
  legacy_sheet: 'Planilha Legado',
  ofx: 'Arquivo OFX',
  csv: 'Arquivo CSV',
};

function formatDatePt(iso: string): string {
  const [y, m, d] = iso.split('-');
  return y && m && d ? `${d}/${m}/${y}` : iso;
}

function formatBillingMonthLabel(bm: string): string {
  const [y, m] = bm.split('-').map(Number);
  if (!y || !m) return bm;
  return `${MONTHS_SHORT_PT[m - 1] ?? m}/${String(y).slice(-2)}`;
}

export interface TransactionDetailModalProps {
  transaction: Transaction | null;
  accounts: FinancialAccount[];
  groups: CategoryGroup[];
  definitions: CategoryDefinition[];
  rules: CategoryRule[];
  noAutoLearnPatterns: string[];
  ignorePatterns?: string[];
  theme: ResolvedTheme;
  onClose: () => void;
  onChangeCategory: (txId: string, category: string) => void;
  onQuickCreateRule: (tx: Transaction) => void;
  onToggleIgnored: (txId: string, isIgnored: boolean) => void;
  onToggleInvestmentFlow: (txId: string, flow: InvestmentFlowOverride) => void;
  onAddNoAutoLearn: (pattern: string) => void;
  onRemoveNoAutoLearn: (pattern: string) => void;
  onAddIgnorePattern?: (pattern: string) => void;
  onRemoveIgnorePattern?: (pattern: string) => void;
}

export function TransactionDetailModal({
  transaction: tx,
  accounts,
  groups,
  definitions,
  rules,
  noAutoLearnPatterns,
  ignorePatterns,
  theme,
  onClose,
  onChangeCategory,
  onQuickCreateRule,
  onToggleIgnored,
  onToggleInvestmentFlow,
  onAddNoAutoLearn,
  onRemoveNoAutoLearn,
  onAddIgnorePattern,
  onRemoveIgnorePattern,
}: TransactionDetailModalProps) {
  useEffect(() => {
    if (!tx) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [tx, onClose]);

  const info = useMemo(() => {
    if (!tx) return null;
    const accId = resolveTransactionAccountId(tx, accounts);
    const isCard = isCreditCardTx(tx, accounts);
    const method = tx.paymentMethod ?? detectPaymentMethod(tx, isCard);
    const counterparty = extractCounterparty(tx);
    const matchedRule = tx.categorySource === 'rule' ? findMatchingRule(tx.description, rules) : null;

    const learnCandidateRaw =
      (counterparty?.name && counterparty.name.trim().length >= 4 ? counterparty.name : '') ||
      extractMerchantSignature(tx.description);
    const learnCandidate = normalizeText(learnCandidateRaw).slice(0, 32).trim();
    const isAutoLearnBlocked = matchesNoAutoLearn(tx.description, noAutoLearnPatterns);
    const matchingBlockPattern = isAutoLearnBlocked
      ? noAutoLearnPatterns.find((p) => {
          const np = normalizeText(p);
          return np.length > 0 && normalizeText(tx.description).includes(np);
        }) ?? null
      : null;

    const normDesc = normalizeText(tx.description);
    const matchingIgnorePattern =
      (ignorePatterns ?? []).find((p) => {
        const np = normalizeText(p);
        return np.length > 0 && !DEPRECATED_IGNORE_PATTERNS.has(np) && normDesc.includes(np);
      }) ?? null;
    const isNeutralCategory = normalizeText(tx.category) === 'sem categoria';

    let classificationLabel = 'Sem Categoria (padrão)';
    if (tx.categorySource === 'manual') {
      classificationLabel = 'Edição manual';
    } else if (tx.categorySource === 'rule') {
      classificationLabel = matchedRule
        ? `Regra automática: "${matchedRule.pattern}"`
        : 'Regra automática';
    } else if (tx.categorySource === 'learned') {
      classificationLabel = 'Aprendida automaticamente';
    } else if (tx.categorySource === 'legacy') {
      classificationLabel = tx.legacyCategory
        ? `Planilha legado ("${tx.legacyCategory}")`
        : 'Planilha legado';
    } else if (tx.type === 'income') {
      classificationLabel = 'Receita (padrão)';
    }

    const fiscalLabel = `${MONTHS_SHORT_PT[tx.fiscalMonth] ?? tx.fiscalMonth + 1}/${String(tx.fiscalYear).slice(-2)}`;
    const originLabel = ORIGIN_LABELS[tx.origin ?? 'pdf'];
    const targetFlow: InvestmentFlowOverride = tx.investmentFlow
      ? 'none'
      : tx.type === 'expense'
        ? 'contribution'
        : 'redemption';

    return {
      accId,
      isCard,
      method,
      counterparty,
      learnCandidate,
      isAutoLearnBlocked,
      matchingBlockPattern,
      matchingIgnorePattern,
      isNeutralCategory,
      classificationLabel,
      fiscalLabel,
      originLabel,
      targetFlow,
    };
  }, [tx, accounts, rules, noAutoLearnPatterns, ignorePatterns]);

  if (!tx || !info || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="tx-detail-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className="tx-detail-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="tx-detail-title"
      >
        <div className="tx-detail-header">
          <div className="tx-detail-header-main">
            <div className="tx-detail-badges">
              <span
                className={`glass-pill ${
                  tx.type === 'income' ? 'glass-pill-income' : 'glass-pill-expense'
                }`}
              >
                {tx.type === 'income' ? 'Receita' : 'Despesa'}
              </span>
              {tx.isIgnored && !tx.investmentFlow && (
                <span className="glass-pill">Ignorada</span>
              )}
              {tx.investmentFlow === 'contribution' && (
                <span className="glass-pill glass-pill-income">Aporte Privado</span>
              )}
              {tx.investmentFlow === 'redemption' && (
                <span className="glass-pill glass-pill-balance">Resgate</span>
              )}
              {tx.installment && (
                <span className="glass-pill glass-pill-balance">
                  Parcela {String(tx.installment.current).padStart(2, '0')}/
                  {String(tx.installment.total).padStart(2, '0')}
                </span>
              )}
            </div>
            <h2 id="tx-detail-title" className="tx-detail-amount tabular-nums privacy-value">
              <span
                className={tx.type === 'income' ? 'tx-amount-income' : 'tx-amount-expense'}
              >
                {tx.type === 'income' ? '+' : '-'}
                {currencyFmt.format(tx.amount)}
              </span>
            </h2>
          </div>

          <button
            type="button"
            className="glass-icon-btn"
            aria-label="Fechar detalhes da transação"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        <div className="tx-detail-body">
          {/* Destinatário / Estabelecimento em destaque + texto bruto completo */}
          <div className="tx-detail-counterparty-card">
            {info.counterparty && (
              <div className="tx-detail-counterparty-top">
                <span className="tx-detail-counterparty-icon" aria-hidden="true">
                  <UserRound size={15} />
                </span>
                <div>
                  <span className="tx-detail-meta-label">{info.counterparty.label}</span>
                  <div className="tx-detail-counterparty-name">{info.counterparty.name}</div>
                </div>
              </div>
            )}
            <div className="tx-detail-raw-block">
              <span className="tx-detail-meta-label">Descrição completa no extrato</span>
              <p className="tx-detail-raw-text">{tx.description}</p>
            </div>
          </div>

          {/* Grade de metadados */}
          <dl className="tx-detail-grid">
            <div className="tx-detail-field">
              <dt>Conta / Cartão</dt>
              <dd>
                {getAccountLabel(info.accId, accounts)}
                {tx.cardLast4 && !getAccountLabel(info.accId, accounts).includes(tx.cardLast4)
                  ? ` •••• ${tx.cardLast4}`
                  : ''}
              </dd>
            </div>

            <div className="tx-detail-field">
              <dt>Método de pagamento</dt>
              <dd>{PAYMENT_METHOD_LABELS[info.method]}</dd>
            </div>

            <div className="tx-detail-field">
              <dt>Data da transação</dt>
              <dd className="tabular-nums">{formatDatePt(tx.date)}</dd>
            </div>

            <div className="tx-detail-field">
              <dt>Período fiscal{tx.billingMonth ? ' / Fatura' : ''}</dt>
              <dd className="tabular-nums">
                {info.fiscalLabel}
                {tx.billingMonth ? ` · Ref ${formatBillingMonthLabel(tx.billingMonth)}` : ''}
              </dd>
            </div>

            {tx.documentNumber && (
              <div className="tx-detail-field">
                <dt>Nº do documento</dt>
                <dd className="tabular-nums tx-detail-mono">{tx.documentNumber}</dd>
              </div>
            )}

            {typeof tx.balanceAfter === 'number' && (
              <div className="tx-detail-field">
                <dt>Saldo após lançamento</dt>
                <dd className="tabular-nums privacy-value">{currencyFmt.format(tx.balanceAfter)}</dd>
              </div>
            )}

            <div className="tx-detail-field">
              <dt>Origem &amp; arquivo</dt>
              <dd>
                <span>{info.originLabel}</span>
                {tx.sourceFileName && (
                  <span className="tx-detail-file-sub" title={tx.sourceFileName}>
                    {tx.sourceFileName}
                  </span>
                )}
              </dd>
            </div>

            <div className="tx-detail-field">
              <dt>Classificação</dt>
              <dd>{info.classificationLabel}</dd>
            </div>
          </dl>

          {/* Ações rápidas */}
          <div className="tx-detail-actions-box">
            <span className="tx-detail-meta-label">Ações rápidas</span>

            <div className="tx-detail-cat-row">
              <CategorySelect
                id="tx-detail-category-select"
                value={tx.category}
                onChange={(nextCat) => onChangeCategory(tx.id, nextCat)}
                groups={groups}
                definitions={definitions}
                theme={theme}
                ariaLabel={`Categoria de ${tx.description}`}
              />

              <button
                type="button"
                className="glass-button"
                disabled={info.isNeutralCategory}
                title={
                  info.isNeutralCategory
                    ? 'Escolha uma categoria antes de memorizar uma regra'
                    : 'Memorizar regra para este estabelecimento'
                }
                onClick={() => onQuickCreateRule(tx)}
              >
                <BookmarkPlus size={15} />
                <span>Memorizar regra</span>
              </button>
            </div>

            <div className="tx-detail-action-pills">
              {!info.isCard && (
                <button
                  type="button"
                  className="glass-button"
                  style={tx.investmentFlow ? { color: 'var(--color-income)' } : undefined}
                  onClick={() => onToggleInvestmentFlow(tx.id, info.targetFlow)}
                >
                  <PiggyBank size={15} />
                  <span>
                    {tx.investmentFlow
                      ? 'Desmarcar Aporte/Resgate'
                      : tx.type === 'expense'
                        ? 'Marcar como Aporte'
                        : 'Marcar como Resgate'}
                  </span>
                </button>
              )}

              <button
                type="button"
                className="glass-button"
                onClick={() => onToggleIgnored(tx.id, !tx.isIgnored)}
              >
                {tx.isIgnored ? <Eye size={15} /> : <EyeOff size={15} />}
                <span>{tx.isIgnored ? 'Voltar a contabilizar' : 'Ignorar transação'}</span>
              </button>

              {onAddIgnorePattern &&
                onRemoveIgnorePattern &&
                !tx.investmentFlow &&
                (info.matchingIgnorePattern || (tx.isIgnored && info.learnCandidate.length >= 6)) && (
                  <button
                    type="button"
                    className="glass-button"
                    aria-pressed={Boolean(info.matchingIgnorePattern)}
                    onClick={() => {
                      if (info.matchingIgnorePattern) {
                        onRemoveIgnorePattern(info.matchingIgnorePattern);
                      } else if (info.learnCandidate.length >= 6) {
                        onAddIgnorePattern(info.learnCandidate);
                      }
                    }}
                  >
                    {info.matchingIgnorePattern ? <Eye size={15} /> : <EyeOff size={15} />}
                    <span>
                      {info.matchingIgnorePattern
                        ? 'Padrão sempre ignorado (desfazer)'
                        : 'Sempre ignorar este padrão'}
                    </span>
                  </button>
                )}

              {(info.isAutoLearnBlocked || info.learnCandidate) && (
                <button
                  type="button"
                  className="glass-button"
                  aria-pressed={info.isAutoLearnBlocked}
                  style={info.isAutoLearnBlocked ? { color: 'var(--color-warning)' } : undefined}
                  onClick={() => {
                    if (info.isAutoLearnBlocked && info.matchingBlockPattern) {
                      onRemoveNoAutoLearn(info.matchingBlockPattern);
                    } else if (info.learnCandidate) {
                      onAddNoAutoLearn(info.learnCandidate);
                    }
                  }}
                >
                  <Ban size={15} />
                  <span>
                    {info.isAutoLearnBlocked
                      ? 'Aprendizado bloqueado (reativar)'
                      : 'Não aprender automaticamente'}
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

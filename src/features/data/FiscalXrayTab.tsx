import { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Eye,
} from 'lucide-react';
import { HelpTip } from '@/components/ui/HelpTip';
import { MONTHS_FULL_PT } from '@/config/appConfig';
import {
  ensureAccountsFromSettings,
  getAccountDotCssVar,
  getAccountLabel,
  resolveTransactionAccountId,
} from '@/services/accounts/accountRegistry';
import {
  getAvailablePeriods,
  getLatestPeriod,
} from '@/services/analytics/dashboardStats';
import { computeFiscalMonthXray } from '@/services/analytics/dataXrayStats';
import { useFinanceData } from '@/state/FinanceDataContext';
import { useSettings } from '@/state/SettingsContext';

const currencyFmt = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

function formatDatePt(iso: string): string {
  const [y, m, d] = iso.split('-');
  return y && m && d ? `${d}/${m}/${y}` : iso;
}

export function FiscalXrayTab() {
  const { settings } = useSettings();
  const { transactions, setTransactionIgnored } = useFinanceData();

  const accounts = useMemo(() => ensureAccountsFromSettings(settings), [settings]);
  const availablePeriods = useMemo(() => getAvailablePeriods(transactions), [transactions]);
  const latestPeriod = useMemo(() => getLatestPeriod(transactions), [transactions]);

  const [selectedPeriod, setSelectedPeriod] = useState(latestPeriod);
  const [userPicked, setUserPicked] = useState(false);
  const [showIgnoredList, setShowIgnoredList] = useState(false);

  useEffect(() => {
    if (!userPicked && availablePeriods.length > 0) {
      setSelectedPeriod(latestPeriod);
    }
  }, [availablePeriods.length, latestPeriod, userPicked]);

  const xray = useMemo(
    () =>
      computeFiscalMonthXray({
        transactions,
        settings,
        year: selectedPeriod.year,
        month: selectedPeriod.month,
      }),
    [transactions, settings, selectedPeriod.year, selectedPeriod.month],
  );

  const periodIdx = availablePeriods.findIndex(
    (p) => p.year === selectedPeriod.year && p.month === selectedPeriod.month,
  );
  const canPrev = periodIdx > 0;
  const canNext = periodIdx >= 0 && periodIdx < availablePeriods.length - 1;

  const stepPeriod = (delta: -1 | 1) => {
    const next = availablePeriods[periodIdx + delta];
    if (!next) return;
    setUserPicked(true);
    setSelectedPeriod(next);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <section className="glass-card data-panel" aria-label="Cabeçalho do Raio-X Fiscal">
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <div>
            <h2 className="section-heading title-with-help">
              <span>Raio-X do Mês Fiscal</span>
              <HelpTip label="Raio-X do Mês Fiscal">
                Mostra exatamente quais lançamentos entraram na conta do mês, o que foi separado
                como aporte ou resgate e o que ficou ignorado ou em quarentena.
              </HelpTip>
            </h2>
            <p className="section-caption">
              Janela: <strong>{xray.fiscalWindowLabel}</strong>
            </p>
          </div>

          <div className="month-nav glass-dock" role="group" aria-label="Selecionar mês fiscal">
            <button
              id="xray-prev-month"
              type="button"
              className="glass-icon-btn"
              disabled={!canPrev}
              aria-label="Mês fiscal anterior"
              onClick={() => stepPeriod(-1)}
            >
              <ChevronLeft size={16} />
            </button>
            <span id="xray-active-period" className="month-nav-label">
              {MONTHS_FULL_PT[selectedPeriod.month]} {selectedPeriod.year}
            </span>
            <button
              id="xray-next-month"
              type="button"
              className="glass-icon-btn"
              disabled={!canNext}
              aria-label="Próximo mês fiscal"
              onClick={() => stepPeriod(1)}
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </div>

        <div className="data-kpi-grid">
          <article className="glass-surface data-kpi-card" style={{ borderRadius: 'var(--radius-md)' }}>
            <span className="data-kpi-label">Receitas Contabilizadas</span>
            <strong id="xray-total-income" className="data-kpi-value data-val-income tabular-nums privacy-value">
              {currencyFmt.format(xray.totalIncome)}
            </strong>
            <span className="section-caption">{xray.includedIncomes.length} lançamento(s)</span>
          </article>

          <article className="glass-surface data-kpi-card" style={{ borderRadius: 'var(--radius-md)' }}>
            <span className="data-kpi-label">Gastos Contabilizados</span>
            <strong id="xray-total-expenses" className="data-kpi-value data-val-expense tabular-nums privacy-value">
              {currencyFmt.format(xray.totalExpenses)}
            </strong>
            <span className="section-caption">
              Conta: {currencyFmt.format(xray.accountExpenses)} · Cartão líq.:{' '}
              {currencyFmt.format(xray.cardExpensesNet)}
            </span>
          </article>

          <article className="glass-surface data-kpi-card" style={{ borderRadius: 'var(--radius-md)' }}>
            <span className="data-kpi-label">Fluxo Líquido</span>
            <strong
              id="xray-net-flow"
              className={`data-kpi-value tabular-nums privacy-value ${
                xray.netFlow >= 0 ? 'data-val-income' : 'data-val-expense'
              }`}
            >
              {xray.netFlow >= 0 ? '+' : ''}
              {currencyFmt.format(xray.netFlow)}
            </strong>
            <span className="section-caption">
              Saldo Real até o mês:{' '}
              <span className="privacy-value tabular-nums">
                {currencyFmt.format(xray.realBalance)}
              </span>
            </span>
          </article>

          <article className="glass-surface data-kpi-card" style={{ borderRadius: 'var(--radius-md)' }}>
            <span className="data-kpi-label">Poupança Privada (Líq.)</span>
            <strong
              id="xray-net-contribution"
              className="data-kpi-value data-val-income tabular-nums privacy-value"
            >
              {currencyFmt.format(xray.netContribution)}
            </strong>
            <span className="section-caption">
              Aportes: {currencyFmt.format(xray.grossContribution)} ({xray.investmentContributions.length}) ·
              Resgates: {currencyFmt.format(xray.redemption)} ({xray.investmentRedemptions.length})
            </span>
          </article>

          <article className="glass-surface data-kpi-card" style={{ borderRadius: 'var(--radius-md)' }}>
            <span className="data-kpi-label">Ignorados / Quarentena</span>
            <strong id="xray-ignored-count" className="data-kpi-value data-val-balance tabular-nums">
              {xray.ignoredOrQuarantined.length}
            </strong>
            <span className="section-caption">Fora de todos os totais</span>
          </article>
        </div>

        {xray.accountBalances.length > 0 && (
          <div className="data-balances-strip" aria-label="Saldos por conta">
            {xray.accountBalances.map((bal) => (
              <div key={bal.accountId} className="data-bal-chip">
                <div className="data-bal-chip-head">
                  <span
                    className="data-bal-dot"
                    style={{ backgroundColor: getAccountDotCssVar(bal.colorToken) }}
                    aria-hidden="true"
                  />
                  <span>{bal.name}</span>
                </div>
                <strong className="data-bal-val tabular-nums privacy-value">
                  {currencyFmt.format(bal.balance)}
                </strong>
                <span className="section-caption">
                  {bal.date ? `Até ${formatDatePt(bal.date)}` : 'Sem saldo neste período'}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      <div className="xray-columns">
        <section className="glass-card xray-list-card" aria-label="Receitas contabilizadas">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <h3 className="section-heading">Receitas &amp; Estornos ({xray.includedIncomes.length})</h3>
            <strong className="data-val-income tabular-nums privacy-value">
              +{currencyFmt.format(xray.includedIncomes.reduce((acc, t) => acc + t.amount, 0))}
            </strong>
          </div>
          {xray.includedIncomes.length === 0 ? (
            <p className="section-caption">Nenhuma receita contabilizada neste mês fiscal.</p>
          ) : (
            <div className="xray-list">
              {xray.includedIncomes.map((tx) => {
                const accId = resolveTransactionAccountId(tx, accounts);
                return (
                  <div key={tx.id} className="xray-item">
                    <div className="xray-item-main">
                      <div className="xray-item-desc" title={tx.description}>
                        {tx.description}
                      </div>
                      <div className="section-caption">
                        {formatDatePt(tx.date)} · {tx.category} · {getAccountLabel(accId, accounts)}
                      </div>
                    </div>
                    <span className="xray-item-amount data-val-income tabular-nums privacy-value">
                      +{currencyFmt.format(tx.amount)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="glass-card xray-list-card" aria-label="Gastos contabilizados">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <h3 className="section-heading">Gastos Contabilizados ({xray.includedExpenses.length})</h3>
            <strong className="data-val-expense tabular-nums privacy-value">
              -{currencyFmt.format(xray.includedExpenses.reduce((acc, t) => acc + t.amount, 0))}
            </strong>
          </div>
          {xray.includedExpenses.length === 0 ? (
            <p className="section-caption">Nenhum gasto contabilizado neste mês fiscal.</p>
          ) : (
            <div className="xray-list">
              {xray.includedExpenses.map((tx) => {
                const accId = resolveTransactionAccountId(tx, accounts);
                return (
                  <div key={tx.id} className="xray-item">
                    <div className="xray-item-main">
                      <div className="xray-item-desc" title={tx.description}>
                        {tx.description}
                      </div>
                      <div className="section-caption">
                        {formatDatePt(tx.date)} · {tx.category} · {getAccountLabel(accId, accounts)}
                      </div>
                    </div>
                    <span className="xray-item-amount data-val-expense tabular-nums privacy-value">
                      -{currencyFmt.format(tx.amount)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      <section className="glass-card data-panel" aria-label="Itens ignorados e quarentena">
        <button
          id="btn-xray-toggle-ignored"
          type="button"
          className="glass-button"
          aria-expanded={showIgnoredList}
          style={{ alignSelf: 'flex-start' }}
          onClick={() => setShowIgnoredList((prev) => !prev)}
        >
          {showIgnoredList ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          <span>
            {showIgnoredList ? 'Ocultar' : 'Ver'} itens ignorados / quarentena (
            {xray.ignoredOrQuarantined.length})
          </span>
        </button>

        {showIgnoredList &&
          (xray.ignoredOrQuarantined.length === 0 ? (
            <p className="section-caption">Nenhum item ignorado neste mês fiscal.</p>
          ) : (
            <div className="xray-list">
              {xray.ignoredOrQuarantined.map((tx) => {
                const accId = resolveTransactionAccountId(tx, accounts);
                return (
                  <div key={tx.id} className="xray-item" style={{ opacity: 0.78 }}>
                    <div className="xray-item-main">
                      <div className="xray-item-desc">{tx.description}</div>
                      <div className="section-caption">
                        {formatDatePt(tx.date)} · {getAccountLabel(accId, accounts)} ·{' '}
                        {tx.quarantined ? 'Em quarentena (use a aba Auditoria)' : 'Ignorado'}
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span className="xray-item-amount tabular-nums privacy-value">
                        {currencyFmt.format(tx.amount)}
                      </span>
                      {!tx.quarantined && (
                        <button
                          type="button"
                          className="glass-icon-btn"
                          title="Voltar a contabilizar"
                          aria-label={`Voltar a contabilizar ${tx.description}`}
                          onClick={() => setTransactionIgnored(tx.id, false)}
                        >
                          <Eye size={15} />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
      </section>
    </div>
  );
}

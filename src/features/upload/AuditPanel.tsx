import { useMemo, useState } from 'react';
import { AlertTriangle, Check, CheckCircle2, Undo2, X } from 'lucide-react';
import { HelpTip } from '@/components/ui/HelpTip';
import {
  ensureAccountsFromSettings,
  getAccountLabel,
  resolveTransactionAccountId,
} from '@/services/accounts/accountRegistry';
import { compareOfficialBalances } from '@/services/audit/auditRules';
import { useFinanceData } from '@/state/FinanceDataContext';
import { useSettings } from '@/state/SettingsContext';
import type { AuditReason, Transaction } from '@/types/schemas';

const currencyFmt = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

const REASON_LABELS: Record<AuditReason, string> = {
  date_format: 'Célula de data usada como valor',
  outlier_abs: 'Valor acima de R$ 10.000',
  outlier_median: 'Mais de 10× a mediana da categoria',
};

function formatDatePt(iso: string): string {
  const [y, m, d] = iso.split('-');
  return y && m && d ? `${d}/${m}/${y}` : iso;
}

function formatMonthPt(bm: string): string {
  const [y, m] = bm.split('-');
  return y && m ? `${m}/${y}` : bm;
}

/** Aba "Auditoria": valores suspeitos em quarentena + saldos calculados × oficiais dos extratos. */
export function AuditPanel() {
  const { settings } = useSettings();
  const { transactions, parsedFiles, manualOverrides, setAuditDecision } = useFinanceData();
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  const accounts = useMemo(() => ensureAccountsFromSettings(settings), [settings]);
  const flagged = useMemo(
    () => transactions.filter((tx) => tx.audit !== undefined),
    [transactions],
  );
  const pending = flagged.filter((tx) => tx.quarantined);
  const decided = flagged.filter((tx) => !tx.quarantined);
  const balanceRows = useMemo(
    () => compareOfficialBalances(parsedFiles, accounts),
    [parsedFiles, accounts],
  );
  const divergent = balanceRows.filter((row) => !row.ok);

  function renderRow(tx: Transaction, isPending: boolean) {
    const audit = tx.audit;
    if (!audit) return null;
    const decision = manualOverrides[tx.id]?.auditDecision;
    const draft = drafts[tx.id] ?? '';
    const parsedDraft = Number(draft.replace(/\./g, '').replace(',', '.'));
    const canCorrect = draft.trim() !== '' && Number.isFinite(parsedDraft) && parsedDraft > 0;
    const accId = resolveTransactionAccountId(tx, accounts);

    return (
      <tr key={tx.id} className={isPending ? '' : 'tx-row-ignored'}>
        <td className="tabular-nums" style={{ whiteSpace: 'nowrap' }}>
          {formatDatePt(tx.date)}
        </td>
        <td>
          <div className="tx-desc" title={tx.description}>
            {tx.description}
          </div>
          <div className="tx-submeta">
            <span>{getAccountLabel(accId, accounts)}</span>
            <span>
              · aba “{audit.sheetName}”, linha {audit.excelRow}
            </span>
          </div>
        </td>
        <td>
          <div>{REASON_LABELS[audit.reason]}</div>
          <div className="tx-submeta">
            <span>Lido: {audit.rawValue}</span>
            {audit.categoryMedian !== undefined && (
              <span>· mediana {currencyFmt.format(audit.categoryMedian)}</span>
            )}
          </div>
        </td>
        <td className="tx-amount tabular-nums privacy-value">{currencyFmt.format(tx.amount)}</td>
        <td>
          {isPending ? (
            <div className="audit-actions">
              <button
                type="button"
                className="glass-button"
                title={
                  audit.reason === 'date_format'
                    ? 'Aceitar o valor sugerido (dia,mês da data)'
                    : 'O valor está correto'
                }
                onClick={() => setAuditDecision(tx.id, 'approved')}
              >
                <Check size={14} /> Aprovar
              </button>
              <input
                className="glass-input audit-input"
                inputMode="decimal"
                placeholder="Valor correto"
                aria-label={`Valor correto de ${tx.description}`}
                value={draft}
                onChange={(e) => setDrafts((prev) => ({ ...prev, [tx.id]: e.target.value }))}
              />
              <button
                type="button"
                className="glass-button"
                disabled={!canCorrect}
                onClick={() => setAuditDecision(tx.id, 'corrected', parsedDraft)}
              >
                Corrigir
              </button>
              <button
                type="button"
                className="glass-button"
                onClick={() => setAuditDecision(tx.id, 'rejected')}
              >
                <X size={14} /> Descartar
              </button>
            </div>
          ) : (
            <div className="audit-actions">
              <span className="glass-pill glass-pill-balance">
                {decision === 'approved' && 'Aprovado'}
                {decision === 'corrected' && 'Corrigido'}
                {decision === 'rejected' && 'Descartado'}
              </span>
              <button
                type="button"
                className="glass-icon-btn"
                title="Desfazer decisão"
                aria-label="Desfazer decisão"
                onClick={() => setAuditDecision(tx.id, null)}
              >
                <Undo2 size={15} />
              </button>
            </div>
          )}
        </td>
      </tr>
    );
  }

  return (
    <section className="glass-card upload-panel" aria-label="Auditoria dos dados">
      <h2 className="section-heading title-with-help">
        <span>Valores suspeitos ({pending.length} pendentes)</span>
        <HelpTip label="Valores suspeitos">
          Lançamentos que parecem fora do padrão ficam <strong>fora dos totais</strong> até você
          revisar: aprovar o valor lido, corrigir ou descartar.
        </HelpTip>
      </h2>
      {flagged.length === 0 ? (
        <div className="empty-state">
          <CheckCircle2 size={16} /> Nenhum valor suspeito encontrado no histórico.
        </div>
      ) : (
        <div className="tx-table-wrap">
          <table className="tx-table">
            <thead>
              <tr>
                <th>Data</th>
                <th>Descrição</th>
                <th>Motivo</th>
                <th style={{ textAlign: 'right' }}>Valor</th>
                <th>Decisão</th>
              </tr>
            </thead>
            <tbody>
              {pending.map((tx) => renderRow(tx, true))}
              {decided.map((tx) => renderRow(tx, false))}
            </tbody>
          </table>
        </div>
      )}

      <h2 className="section-heading title-with-help" style={{ marginTop: 24 }}>
        <span>Saldos calculados × saldo oficial dos extratos</span>
        <HelpTip label="Conferência de saldos">
          Compara saldo anterior + créditos − débitos ao saldo final informado no extrato oficial
          (PDF, OFX ou CSV). Apenas confere — nada é alterado automaticamente (tolerância de R$
          0,02).
        </HelpTip>
        {divergent.length > 0 && (
          <span className="glass-pill glass-pill-expense audit-badge">
            <AlertTriangle size={13} /> {divergent.length} divergência(s)
          </span>
        )}
      </h2>
      {balanceRows.length === 0 ? (
        <div className="empty-state">
          Sincronize os extratos das suas contas para conferir os saldos oficiais.
        </div>
      ) : (
        <div className="tx-table-wrap">
          <table className="tx-table">
            <thead>
              <tr>
                <th>Mês</th>
                <th>Conta</th>
                <th style={{ textAlign: 'right' }}>Saldo anterior</th>
                <th style={{ textAlign: 'right' }}>Calculado</th>
                <th style={{ textAlign: 'right' }}>Oficial</th>
                <th style={{ textAlign: 'right' }}>Diferença</th>
              </tr>
            </thead>
            <tbody>
              {balanceRows.map((row) => (
                <tr key={`${row.accountId}-${row.billingMonth}`}>
                  <td className="tabular-nums">{formatMonthPt(row.billingMonth)}</td>
                  <td>{getAccountLabel(row.accountId, accounts)}</td>
                  <td className="tabular-nums privacy-value" style={{ textAlign: 'right' }}>
                    {row.previousBalance === null ? '—' : currencyFmt.format(row.previousBalance)}
                    <span className="tx-submeta">
                      {' '}
                      {row.previousBalanceOrigin === 'legacy' ? '(planilha)' : ''}
                    </span>
                  </td>
                  <td className="tabular-nums privacy-value" style={{ textAlign: 'right' }}>
                    {row.calculated === null ? '—' : currencyFmt.format(row.calculated)}
                  </td>
                  <td className="tabular-nums privacy-value" style={{ textAlign: 'right' }}>
                    {currencyFmt.format(row.official)}
                  </td>
                  <td
                    className={`tabular-nums privacy-value ${row.ok ? '' : 'tx-amount-expense'}`}
                    style={{ textAlign: 'right' }}
                  >
                    {row.difference === null ? '—' : currencyFmt.format(row.difference)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

import { MONTHS_SHORT_PT } from '@/config/appConfig';
import {
  getAccountLabel,
  isCreditCardTx,
  resolveTransactionAccountId,
} from '@/services/accounts/accountRegistry';
import { round2, stripDiacritics } from '@/services/pdf/pdfUtils';
import type { FinancialAccount, Transaction } from '@/types/schemas';

export type InstallmentStatus = 'active' | 'completed';

export interface InstallmentOccurrence {
  txId: string;
  date: string;
  billingMonth: string;
  current: number;
  total: number;
  amount: number;
}

export interface InstallmentPlan {
  id: string;
  merchant: string;
  normalizedMerchant: string;
  category: string;
  accountId?: string;
  accountName?: string;
  cardLast4?: string;
  totalInstallments: number;
  paidInstallments: number;
  remainingInstallments: number;
  progressPct: number;
  monthlyAmount: number;
  totalAmount: number;
  paidAmount: number;
  remainingAmount: number;
  startBillingMonth: string;
  latestBillingMonth: string;
  lastInstallmentMonth: string;
  freeUpMonth: string;
  status: InstallmentStatus;
  isInLatestInvoice: boolean;
  occurrences: InstallmentOccurrence[];
}

export interface InstallmentMonthCommitment {
  billingMonth: string;
  year: number;
  month: number; // 0..11
  label: string;
  totalAmount: number;
  planCount: number;
  finishingMerchants: string[];
  isCurrentReference: boolean;
}

export interface InstallmentsSummary {
  referenceMonth: string | null;
  availableCards: Array<{ id: string; label: string }>;
  activePlans: InstallmentPlan[];
  completedPlans: InstallmentPlan[];
  allPlans: InstallmentPlan[];
  activeCount: number;
  completedCount: number;
  currentMonthCommitted: number;
  nextMonthCommitted: number;
  totalRemainingAmount: number;
  nextReleaseMonth: string | null;
  nextReleaseLabel: string | null;
  nextReleaseAmount: number;
  nextReleaseCount: number;
  timeline: InstallmentMonthCommitment[];
}

interface PlanCluster {
  id: string;
  merchant: string;
  normalizedMerchant: string;
  category: string;
  accountId?: string;
  accountName?: string;
  cardLast4?: string;
  total: number;
  startSerial: number;
  monthlyAmount: number;
  occurrences: Array<InstallmentOccurrence & { invoiceSerial: number }>;
}

function getTxBillingSerial(tx: Transaction): number {
  if (tx.billingMonth && /^\d{4}-\d{2}$/.test(tx.billingMonth)) {
    const [y, m] = tx.billingMonth.split('-').map(Number);
    return y * 12 + (m - 1);
  }
  return tx.fiscalYear * 12 + tx.fiscalMonth;
}

function serialToBillingMonth(serial: number): string {
  const year = Math.floor(serial / 12);
  const month0 = ((serial % 12) + 12) % 12;
  return `${year}-${String(month0 + 1).padStart(2, '0')}`;
}

function serialToYearMonth(serial: number): { year: number; month: number; label: string } {
  const year = Math.floor(serial / 12);
  const month = ((serial % 12) + 12) % 12;
  return {
    year,
    month,
    label: `${MONTHS_SHORT_PT[month]}/${String(year).slice(-2)}`,
  };
}

export function normalizeMerchantName(description: string): string {
  return stripDiacritics(description)
    .toUpperCase()
    .replace(/\bPARC(?:ELA)?\.?\s*\d{1,2}\s*\/\s*\d{1,2}\b/g, '')
    .replace(/\b\d{1,2}\s*\/\s*\d{1,2}\b/g, '')
    .replace(/[^A-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function formatBillingMonthShort(billingMonth: string): string {
  const match = billingMonth.match(/^(\d{4})-(\d{2})$/);
  if (!match) return billingMonth;
  const year = Number(match[1]);
  const month0 = Number(match[2]) - 1;
  return `${MONTHS_SHORT_PT[month0] ?? match[2]}/${String(year).slice(-2)}`;
}

/**
 * Agrupa compras parceladas (`XX/YY`) de todos os cartões cadastrados em planos distintos,
 * suportando filtro por cartão (`accountFilter`) e projetando o escalonamento de liberações.
 */
export function computeInstallmentsSummary(
  transactions: Transaction[],
  accounts?: FinancialAccount[],
  accountFilter = 'all',
): InstallmentsSummary {
  const empty: InstallmentsSummary = {
    referenceMonth: null,
    availableCards: [],
    activePlans: [],
    completedPlans: [],
    allPlans: [],
    activeCount: 0,
    completedCount: 0,
    currentMonthCommitted: 0,
    nextMonthCommitted: 0,
    totalRemainingAmount: 0,
    nextReleaseMonth: null,
    nextReleaseLabel: null,
    nextReleaseAmount: 0,
    nextReleaseCount: 0,
    timeline: [],
  };

  const allCardTxs = transactions.filter((tx) => isCreditCardTx(tx, accounts));
  if (allCardTxs.length === 0) return empty;

  const cardsMap = new Map<string, string>();
  for (const tx of allCardTxs) {
    if (!tx.installment || tx.installment.total < 2) continue;
    const accId = accounts ? resolveTransactionAccountId(tx, accounts) : (tx.accountId ?? tx.source);
    if (!cardsMap.has(accId)) {
      cardsMap.set(
        accId,
        accounts ? getAccountLabel(accId, accounts) : (tx.cardLast4 ? `Cartão ••${tx.cardLast4}` : 'Cartão'),
      );
    }
  }
  const availableCards = Array.from(cardsMap.entries()).map(([id, label]) => ({ id, label }));

  const cardTxs =
    accountFilter && accountFilter !== 'all'
      ? allCardTxs.filter((tx) => {
          const accId = accounts
            ? resolveTransactionAccountId(tx, accounts)
            : (tx.accountId ?? tx.source);
          return accId === accountFilter;
        })
      : allCardTxs;

  if (cardTxs.length === 0) {
    return { ...empty, availableCards };
  }

  let referenceSerial = Number.NEGATIVE_INFINITY;
  for (const tx of cardTxs) {
    const serial = getTxBillingSerial(tx);
    if (serial > referenceSerial) referenceSerial = serial;
  }

  const installmentTxs = cardTxs
    .filter(
      (tx) =>
        tx.type === 'expense' &&
        !tx.isIgnored &&
        tx.installment &&
        tx.installment.total >= 2 &&
        tx.installment.current >= 1 &&
        tx.installment.current <= tx.installment.total,
    )
    .map((tx) => {
      const accountId = accounts
        ? resolveTransactionAccountId(tx, accounts)
        : (tx.accountId ?? tx.source);
      const accountName = accounts
        ? getAccountLabel(accountId, accounts)
        : undefined;
      return {
        tx,
        accountId,
        accountName,
        invoiceSerial: getTxBillingSerial(tx),
        billingMonth: serialToBillingMonth(getTxBillingSerial(tx)),
        current: tx.installment!.current,
        total: tx.installment!.total,
        normMerchant: normalizeMerchantName(tx.description) || tx.description.toUpperCase().trim(),
      };
    })
    .sort((a, b) => {
      if (a.invoiceSerial !== b.invoiceSerial) return a.invoiceSerial - b.invoiceSerial;
      if (a.current !== b.current) return a.current - b.current;
      return a.tx.amount - b.tx.amount;
    });

  if (installmentTxs.length === 0) {
    return {
      ...empty,
      availableCards,
      referenceMonth: Number.isFinite(referenceSerial)
        ? serialToBillingMonth(referenceSerial)
        : null,
    };
  }

  const clusters: PlanCluster[] = [];

  for (const entry of installmentTxs) {
    const { tx, accountId, accountName, invoiceSerial, billingMonth, current, total, normMerchant } = entry;
    const imputedStart = invoiceSerial - (current - 1);

    let matched: PlanCluster | undefined;
    for (const cluster of clusters) {
      if (cluster.normalizedMerchant !== normMerchant) continue;
      if (cluster.total !== total) continue;

      // Compatibilidade de final de cartão / conta (se ambos estiverem presentes)
      if (cluster.cardLast4 && tx.cardLast4 && cluster.cardLast4 !== tx.cardLast4) continue;
      if (cluster.accountId && accountId && cluster.accountId !== accountId) continue;

      // Início estimado dentro de +/- 1 mês (cobre virada de data de fechamento)
      if (Math.abs(cluster.startSerial - imputedStart) > 1) continue;

      // Valor da parcela dentro de +/- R$2 ou 5% (cobre centavo de ajuste da 1ª parcela)
      const tolerance = Math.max(2, cluster.monthlyAmount * 0.05);
      if (Math.abs(tx.amount - cluster.monthlyAmount) > tolerance) continue;

      // Nunca agrupa duas ocorrências da mesma parcela na mesma fatura (compras iguais simultâneas)
      const alreadyHasSameSlot = cluster.occurrences.some(
        (occ) => occ.billingMonth === billingMonth && occ.current === current,
      );
      if (alreadyHasSameSlot) continue;

      matched = cluster;
      break;
    }

    if (matched) {
      if (!matched.cardLast4 && tx.cardLast4) matched.cardLast4 = tx.cardLast4;
      matched.occurrences.push({
        txId: tx.id,
        date: tx.date,
        billingMonth,
        current,
        total,
        amount: tx.amount,
        invoiceSerial,
      });
      matched.monthlyAmount = tx.amount;
      matched.category = tx.category;
    } else {
      clusters.push({
        id: `plan_${clusters.length + 1}_${normMerchant.slice(0, 14).replace(/\s+/g, '_')}`,
        merchant: tx.description.trim(),
        normalizedMerchant: normMerchant,
        category: tx.category,
        accountId,
        accountName,
        cardLast4: tx.cardLast4,
        total,
        startSerial: imputedStart,
        monthlyAmount: tx.amount,
        occurrences: [
          {
            txId: tx.id,
            date: tx.date,
            billingMonth,
            current,
            total,
            amount: tx.amount,
            invoiceSerial,
          },
        ],
      });
    }
  }

  // Constrói planos finais calculando status contra `referenceSerial`
  interface InternalPlanMeta {
    plan: InstallmentPlan;
    latestInvoiceSerial: number;
    endSerial: number;
  }

  const planMetas: InternalPlanMeta[] = clusters.map((cluster) => {
    const sortedOccs = [...cluster.occurrences].sort((a, b) => {
      if (a.current !== b.current) return a.current - b.current;
      return a.invoiceSerial - b.invoiceSerial;
    });

    const latestOcc = sortedOccs[sortedOccs.length - 1];
    const endSerial = latestOcc.invoiceSerial + (cluster.total - latestOcc.current);
    const startSerial = latestOcc.invoiceSerial - (latestOcc.current - 1);

    let paidInstallments = latestOcc.current;
    let remainingInstallments = Math.max(0, cluster.total - latestOcc.current);
    let status: InstallmentStatus = 'active';

    if (latestOcc.current >= cluster.total || endSerial < referenceSerial) {
      paidInstallments = cluster.total;
      remainingInstallments = 0;
      status = 'completed';
    } else {
      const elapsed = Math.max(0, referenceSerial - latestOcc.invoiceSerial);
      paidInstallments = Math.min(cluster.total, latestOcc.current + elapsed);
      remainingInstallments = Math.max(0, cluster.total - paidInstallments);
      status = remainingInstallments === 0 ? 'completed' : 'active';
    }

    const monthlyAmount = round2(latestOcc.amount);
    const totalAmount = round2(monthlyAmount * cluster.total);
    const paidAmount = round2(monthlyAmount * paidInstallments);
    const remainingAmount = round2(monthlyAmount * remainingInstallments);
    const progressPct = round2((paidInstallments / cluster.total) * 100);
    const isInLatestInvoice = sortedOccs.some((occ) => occ.invoiceSerial === referenceSerial);

    const cleanOccurrences: InstallmentOccurrence[] = sortedOccs.map((o) => ({
      txId: o.txId,
      date: o.date,
      billingMonth: o.billingMonth,
      current: o.current,
      total: o.total,
      amount: round2(o.amount),
    }));

    return {
      plan: {
        id: cluster.id,
        merchant: cluster.merchant,
        normalizedMerchant: cluster.normalizedMerchant,
        category: cluster.category,
        accountId: cluster.accountId,
        accountName: cluster.accountName,
        cardLast4: cluster.cardLast4,
        totalInstallments: cluster.total,
        paidInstallments,
        remainingInstallments,
        progressPct,
        monthlyAmount,
        totalAmount,
        paidAmount,
        remainingAmount,
        startBillingMonth: serialToBillingMonth(startSerial),
        latestBillingMonth: latestOcc.billingMonth,
        lastInstallmentMonth: serialToBillingMonth(endSerial),
        freeUpMonth: serialToBillingMonth(endSerial + 1),
        status,
        isInLatestInvoice,
        occurrences: cleanOccurrences,
      },
      latestInvoiceSerial: latestOcc.invoiceSerial,
      endSerial,
    };
  });

  const activeMetas = planMetas
    .filter((m) => m.plan.status === 'active')
    .sort((a, b) => b.plan.remainingAmount - a.plan.remainingAmount);

  const completedMetas = planMetas
    .filter((m) => m.plan.status === 'completed')
    .sort((a, b) => b.endSerial - a.endSerial);

  const maxRemaining = activeMetas.reduce(
    (max, m) => Math.max(max, m.plan.remainingInstallments),
    0,
  );
  const horizon = activeMetas.length > 0 ? Math.min(12, Math.max(6, maxRemaining + 1)) : 6;

  // Escalonamento mensal: mês de referência + próximos meses
  const timeline: InstallmentMonthCommitment[] = [];
  for (let offset = 0; offset <= horizon; offset += 1) {
    const serial = referenceSerial + offset;
    const { year, month, label } = serialToYearMonth(serial);
    let totalAmount = 0;
    let planCount = 0;
    const finishingMerchants: string[] = [];

    for (const meta of planMetas) {
      if (offset === 0) {
        // No mês de referência, conta tudo que caiu na fatura atual ou segue ativo
        if (meta.plan.isInLatestInvoice || meta.plan.status === 'active') {
          totalAmount += meta.plan.monthlyAmount;
          planCount += 1;
          if (meta.endSerial === serial) {
            finishingMerchants.push(meta.plan.merchant);
          }
        }
      } else {
        // Meses futuros: apenas parcelas ainda pendentes entre (latestInvoiceSerial, endSerial]
        if (
          meta.plan.status === 'active' &&
          serial > meta.latestInvoiceSerial &&
          serial <= meta.endSerial
        ) {
          totalAmount += meta.plan.monthlyAmount;
          planCount += 1;
          if (meta.endSerial === serial) {
            finishingMerchants.push(meta.plan.merchant);
          }
        }
      }
    }

    timeline.push({
      billingMonth: serialToBillingMonth(serial),
      year,
      month,
      label,
      totalAmount: round2(totalAmount),
      planCount,
      finishingMerchants,
      isCurrentReference: offset === 0,
    });
  }

  // Encontra o primeiro mês >= referenceSerial em que uma ou mais parcelas terminam
  let nextReleaseMonth: string | null = null;
  let nextReleaseLabel: string | null = null;
  let nextReleaseAmount = 0;
  let nextReleaseCount = 0;

  let earliestFinishSerial = Number.POSITIVE_INFINITY;
  for (const meta of planMetas) {
    if (meta.endSerial >= referenceSerial && (meta.plan.isInLatestInvoice || meta.plan.status === 'active')) {
      if (meta.endSerial < earliestFinishSerial) {
        earliestFinishSerial = meta.endSerial;
      }
    }
  }

  if (Number.isFinite(earliestFinishSerial)) {
    const freedSerial = earliestFinishSerial + 1;
    nextReleaseMonth = serialToBillingMonth(freedSerial);
    nextReleaseLabel = serialToYearMonth(freedSerial).label;

    for (const meta of planMetas) {
      if (meta.endSerial === earliestFinishSerial && (meta.plan.isInLatestInvoice || meta.plan.status === 'active')) {
        nextReleaseAmount = round2(nextReleaseAmount + meta.plan.monthlyAmount);
        nextReleaseCount += 1;
      }
    }
  }

  const currentMonthCommitted = timeline[0]?.totalAmount ?? 0;
  const nextMonthCommitted = timeline[1]?.totalAmount ?? 0;
  const totalRemainingAmount = round2(
    activeMetas.reduce((acc, m) => acc + m.plan.remainingAmount, 0),
  );

  return {
    referenceMonth: serialToBillingMonth(referenceSerial),
    availableCards,
    activePlans: activeMetas.map((m) => m.plan),
    completedPlans: completedMetas.map((m) => m.plan),
    allPlans: [...activeMetas, ...completedMetas].map((m) => m.plan),
    activeCount: activeMetas.length,
    completedCount: completedMetas.length,
    currentMonthCommitted,
    nextMonthCommitted,
    totalRemainingAmount,
    nextReleaseMonth,
    nextReleaseLabel,
    nextReleaseAmount,
    nextReleaseCount,
    timeline,
  };
}

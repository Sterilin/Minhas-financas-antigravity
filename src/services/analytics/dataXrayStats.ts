import {
  ensureAccountsFromSettings,
  getBalanceAccounts,
  isCreditCardTx,
  resolveTransactionAccountId,
} from '@/services/accounts/accountRegistry';
import { isLaterEntry } from '@/services/analytics/dashboardStats';
import { round2 } from '@/services/pdf/pdfUtils';
import { formatFiscalPeriodLabel } from '@/services/theme/glassTokens';
import type { AccountColorToken, Transaction, UserSettings } from '@/types/schemas';

export interface XrayAccountBalance {
  accountId: string;
  name: string;
  colorToken?: AccountColorToken;
  balance: number;
  date: string | null;
}

export interface FiscalMonthXray {
  year: number;
  month: number;
  fiscalWindowLabel: string;
  includedIncomes: Transaction[];
  includedExpenses: Transaction[];
  investmentContributions: Transaction[];
  investmentRedemptions: Transaction[];
  ignoredOrQuarantined: Transaction[];
  totalIncome: number;
  totalExpenses: number;
  netFlow: number;
  grossContribution: number;
  redemption: number;
  netContribution: number;
  cardExpensesNet: number;
  accountExpenses: number;
  accountBalances: XrayAccountBalance[];
  realBalance: number;
  balanceAsOfDate: string | null;
}

/**
 * Monta o Raio-X auditável de um mês fiscal: separa exatamente quais lançamentos
 * entraram como Receita, quais entraram como Gasto, quais foram Aportes/Resgates
 * da poupança privada e quais ficaram Ignorados/Quarentena.
 */
export function computeFiscalMonthXray(params: {
  transactions: Transaction[];
  settings: UserSettings;
  year: number;
  month: number;
}): FiscalMonthXray {
  const { transactions, settings, year, month } = params;
  const accounts = ensureAccountsFromSettings(settings);
  const balanceAccounts = getBalanceAccounts(accounts);

  const lastDayOfMonth = new Date(year, month + 1, 0).getDate();
  const endDateIso = `${year}-${String(month + 1).padStart(2, '0')}-${String(lastDayOfMonth).padStart(2, '0')}`;

  const latestByAcc = new Map<string, { balance: number; date: string; seq?: number }>();
  const includedIncomes: Transaction[] = [];
  const includedExpenses: Transaction[] = [];
  const investmentContributions: Transaction[] = [];
  const investmentRedemptions: Transaction[] = [];
  const ignoredOrQuarantined: Transaction[] = [];

  let cardExp = 0;
  let cardCred = 0;
  let accountExpenses = 0;
  let accountIncomes = 0;
  let grossContribution = 0;
  let redemption = 0;

  for (const tx of transactions) {
    const accId = resolveTransactionAccountId(tx, accounts);

    if (tx.balanceAfter !== undefined && tx.date <= endDateIso) {
      const curr = latestByAcc.get(accId);
      if (!curr || isLaterEntry(tx.date, tx.sequence, curr.date, curr.seq)) {
        latestByAcc.set(accId, { balance: tx.balanceAfter, date: tx.date, seq: tx.sequence });
      }
    }

    if (tx.fiscalYear !== year || tx.fiscalMonth !== month) continue;

    if (tx.investmentFlow === 'contribution' && !tx.quarantined) {
      investmentContributions.push(tx);
      grossContribution += tx.amount;
      continue;
    }
    if (tx.investmentFlow === 'redemption' && !tx.quarantined) {
      investmentRedemptions.push(tx);
      redemption += tx.amount;
      continue;
    }

    if (tx.isIgnored || tx.quarantined) {
      ignoredOrQuarantined.push(tx);
      continue;
    }

    const card = isCreditCardTx(tx, accounts);
    if (card) {
      if (tx.type === 'expense') {
        cardExp += tx.amount;
        includedExpenses.push(tx);
      } else {
        cardCred += tx.amount;
        includedIncomes.push(tx);
      }
    } else if (tx.type === 'income') {
      accountIncomes += tx.amount;
      includedIncomes.push(tx);
    } else {
      accountExpenses += tx.amount;
      includedExpenses.push(tx);
    }
  }

  includedIncomes.sort((a, b) => b.amount - a.amount);
  includedExpenses.sort((a, b) => b.amount - a.amount);
  investmentContributions.sort((a, b) => b.amount - a.amount);
  investmentRedemptions.sort((a, b) => b.amount - a.amount);
  ignoredOrQuarantined.sort((a, b) => b.date.localeCompare(a.date));

  const accountBalances: XrayAccountBalance[] = balanceAccounts.map((acc) => {
    const hit = latestByAcc.get(acc.id);
    return {
      accountId: acc.id,
      name: acc.name,
      colorToken: acc.colorToken,
      balance: hit ? round2(hit.balance) : 0,
      date: hit?.date ?? null,
    };
  });

  const realBalance = round2(accountBalances.reduce((acc, b) => acc + b.balance, 0));
  const balanceAsOfDate =
    accountBalances
      .map((b) => b.date)
      .filter((d): d is string => Boolean(d))
      .sort()
      .pop() ?? null;

  const cardExpensesNet = round2(Math.max(0, cardExp - cardCred));
  const totalExpenses = round2(accountExpenses + cardExpensesNet);
  const totalIncome = round2(accountIncomes);
  const grossRounded = round2(grossContribution);
  const redempRounded = round2(redemption);

  return {
    year,
    month,
    fiscalWindowLabel: formatFiscalPeriodLabel(new Date(year, month, 1), settings.fiscalStartDay),
    includedIncomes,
    includedExpenses,
    investmentContributions,
    investmentRedemptions,
    ignoredOrQuarantined,
    totalIncome,
    totalExpenses,
    netFlow: round2(totalIncome - totalExpenses),
    grossContribution: grossRounded,
    redemption: redempRounded,
    netContribution: round2(grossRounded - redempRounded),
    cardExpensesNet,
    accountExpenses: round2(accountExpenses),
    accountBalances,
    realBalance,
    balanceAsOfDate,
  };
}

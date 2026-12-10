import type {
  FinanceAccount,
  FinanceTransaction,
  FinanceCommitment,
  FinanceRecurringRule,
  FinanceCategory,
} from './finance';

export interface PeriodTotals {
  income: number;
  expense: number;
  result: number;
}

/** Sums opening balances plus confirmed flows per account, resolving transfers. */
export function computeAccountBalances(
  accounts: FinanceAccount[],
  transactions: FinanceTransaction[]
): Map<string, number> {
  const byId = new Map<string, number>();
  for (const acc of accounts) {
    if (!acc.is_active) continue;
    byId.set(acc.id, acc.account_type === 'card' ? 0 : acc.opening_balance_cents);
  }
  for (const tx of transactions) {
    if (tx.status !== 'confirmed') continue;
    if (tx.kind === 'income') {
      byId.set(tx.account_id, (byId.get(tx.account_id) ?? 0) + tx.amount_cents);
    } else if (tx.kind === 'expense') {
      byId.set(tx.account_id, (byId.get(tx.account_id) ?? 0) - tx.amount_cents);
    } else {
      byId.set(tx.account_id, (byId.get(tx.account_id) ?? 0) - tx.amount_cents);
      if (tx.destination_account_id) {
        byId.set(
          tx.destination_account_id,
          (byId.get(tx.destination_account_id) ?? 0) + tx.amount_cents
        );
      }
    }
  }
  return byId;
}

export function computePeriodTotals(transactions: FinanceTransaction[]): PeriodTotals {
  let income = 0;
  let expense = 0;
  for (const tx of transactions) {
    if (tx.status !== 'confirmed') continue;
    if (tx.kind === 'income') income += tx.amount_cents;
    if (tx.kind === 'expense') expense += tx.amount_cents;
  }
  return { income, expense, result: income - expense };
}

export function sumPendingPayables(commitments: FinanceCommitment[]): number {
  return commitments
    .filter((c) => c.status === 'pending' && c.kind === 'payable')
    .reduce((a, c) => a + c.amount_cents, 0);
}

export function sumCardInvoiceTotals(
  accounts: FinanceAccount[],
  transactions: FinanceTransaction[]
): number {
  const cardIds = new Set(
    accounts.filter((a) => a.is_active && a.account_type === 'card').map((a) => a.id)
  );
  let total = 0;
  for (const tx of transactions) {
    if (tx.status !== 'confirmed') continue;
    if (tx.kind === 'expense' && cardIds.has(tx.account_id)) total += tx.amount_cents;
  }
  return total;
}

export function computeMonthlyRecurringTotal(rules: FinanceRecurringRule[]): {
  income: number;
  expense: number;
} {
  let income = 0;
  let expense = 0;
  for (const r of rules) {
    if (!r.is_active) continue;
    const monthly =
      r.frequency === 'monthly'
        ? r.amount_cents
        : r.frequency === 'weekly'
          ? Math.round((r.amount_cents * 52) / 12)
          : Math.round(r.amount_cents / 12);
    if (r.kind === 'income') income += monthly;
    else expense += monthly;
  }
  return { income, expense };
}

export interface CategorySlice {
  id: string;
  name: string;
  color: string;
  totalCents: number;
}

export function computeExpensesByCategory(
  transactions: FinanceTransaction[],
  categories: FinanceCategory[]
): CategorySlice[] {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const byCat = new Map<string, number>();
  for (const tx of transactions) {
    if (tx.status !== 'confirmed' || tx.kind !== 'expense') continue;
    const key = tx.category_id ?? 'sem-categoria';
    byCat.set(key, (byCat.get(key) ?? 0) + tx.amount_cents);
  }
  return [...byCat.entries()]
    .map(([id, cents]) => {
      const cat = byId.get(id);
      return {
        id,
        name: id === 'sem-categoria' ? 'Sem categoria' : (cat?.name ?? 'Sem categoria'),
        color: cat?.color ?? '#64748b',
        totalCents: cents,
      };
    })
    .sort((a, b) => b.totalCents - a.totalCents);
}

/** Cash basis counts confirmed by occurred_on; accrual counts confirmed and
 * planned by due date (falling back to occurrence date). */
export function splitByAccountingBasis(
  transactions: FinanceTransaction[],
  periodStart: string,
  periodEnd: string,
  basis: 'cash' | 'accrual'
): PeriodTotals {
  const inPeriod = transactions.filter((tx) => {
    if (tx.status === 'cancelled') return false;
    if (basis === 'cash' && tx.status !== 'confirmed') return false;
    const date = basis === 'accrual' ? (tx.due_on ?? tx.occurred_on) : tx.occurred_on;
    return date >= periodStart && date <= periodEnd;
  });
  return computePeriodTotals(inPeriod);
}

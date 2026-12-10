'use client';

import { useEffect, useMemo, useState } from 'react';
import { Sparkles, TrendingDown, TrendingUp, PiggyBank, AlertTriangle } from 'lucide-react';
import { supabase } from '@/lib/supabase/client';
import { useAuth } from '@/lib/auth-context';
import { useFinanceScope, fetchForScope } from '@/lib/finance-scope';
import { useFinancePeriod } from '@/lib/finance-period';
import { formatBRL } from '@/lib/finance';
import type {
  FinanceTransaction,
  FinanceCategory,
  FinanceRecurringRule,
  FinanceBudget,
  FinanceCommitment,
  FinanceAccount,
} from '@/lib/finance';
import { cn } from '@/lib/utils';
import { computePeriodTotals, computeExpensesByCategory } from '@/lib/finance-calculations';
import { todayISO } from '@/lib/finance';

interface Insight {
  tone: 'positive' | 'warning' | 'danger';
  icon: typeof TrendingUp;
  title: string;
  text: string;
}

export default function IntelligencePage() {
  const { user } = useAuth();
  const { contextIds } = useFinanceScope();
  const { range, label: periodLabel } = useFinancePeriod();
  const [transactions, setTransactions] = useState<FinanceTransaction[]>([]);
  const [categories, setCategories] = useState<FinanceCategory[]>([]);
  const [recurring, setRecurring] = useState<FinanceRecurringRule[]>([]);
  const [budgets, setBudgets] = useState<FinanceBudget[]>([]);
  const [commitments, setCommitments] = useState<FinanceCommitment[]>([]);
  const [accounts, setAccounts] = useState<FinanceAccount[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user || contextIds.length === 0) return;
    let cancelled = false;
    setLoading(true);
    (async () => {
      const txRes = await fetchForScope<FinanceTransaction>(contextIds, (ctx) =>
        supabase
          .from('finance_transactions')
          .select('*')
          .eq('context_id', ctx)
          .order('occurred_on', { ascending: false })
          .limit(1000)
      );
      const catRes = await fetchForScope<FinanceCategory>(contextIds, (ctx) =>
        supabase.from('finance_categories').select('*').eq('context_id', ctx)
      );
      const recRes = await fetchForScope<FinanceRecurringRule>(contextIds, (ctx) =>
        supabase.from('finance_recurring_rules').select('*').eq('context_id', ctx)
      );
      const budRes = await fetchForScope<FinanceBudget>(contextIds, (ctx) =>
        supabase.from('finance_budgets').select('*').eq('context_id', ctx)
      );
      const comRes = await fetchForScope<FinanceCommitment>(contextIds, (ctx) =>
        supabase.from('finance_commitments').select('*').eq('context_id', ctx).eq('status', 'pending')
      );
      const accRes = await fetchForScope<FinanceAccount>(contextIds, (ctx) =>
        supabase.from('finance_accounts').select('*').eq('context_id', ctx)
      );
      if (cancelled) return;
      setTransactions(txRes.rows);
      setCategories(catRes.rows);
      setRecurring(recRes.rows);
      setBudgets(budRes.rows);
      setCommitments(comRes.rows);
      setAccounts(accRes.rows);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [user, contextIds]);

  const insights = useMemo<Insight[]>(() => {
    const out: Insight[] = [];
    const inPeriod = transactions.filter(
      (t) => t.occurred_on >= range.start && t.occurred_on <= range.end && t.status === 'confirmed'
    );
    const totals = computePeriodTotals(inPeriod);
    const slices = computeExpensesByCategory(inPeriod, categories);
    const totalExpense = slices.reduce((a, s) => a + s.totalCents, 0);

    if (totalExpense > 0 && slices.length > 0) {
      const top = slices[0];
      const share = (top.totalCents / totalExpense) * 100;
      if (share > 40) {
        out.push({
          tone: 'warning',
          icon: TrendingDown,
          title: `Categoria dominante: ${top.name}`,
          text: `${top.name} representa ${share.toFixed(0)}% das suas despesas do período (${formatBRL(top.totalCents)}). Vale avaliar se há espaço para reduzir.`,
        });
      }
    }

    const byCat = new Map<string, number>();
    for (const t of inPeriod) {
      if (t.kind !== 'expense') continue;
      const key = t.category_id ?? 'sem';
      byCat.set(key, (byCat.get(key) ?? 0) + t.amount_cents);
    }
    const growth = slices.find((s) => {
      const cur = byCat.get(s.id) ?? 0;
      return cur > 0;
    });
    if (growth) {
      out.push({
        tone: 'warning',
        icon: TrendingDown,
        title: 'Acompanhe a categoria com maior gasto',
        text: `${growth.name} somou ${formatBRL(growth.totalCents)} no período. Compare com meses anteriores nos Relatórios para identificar tendência de crescimento.`,
      });
    }

    const smallTotal = inPeriod
      .filter((t) => t.kind === 'expense' && t.amount_cents <= 2000)
      .reduce((a, t) => a + t.amount_cents, 0);
    const smallCount = inPeriod.filter((t) => t.kind === 'expense' && t.amount_cents <= 2000).length;
    if (smallCount >= 10 && totalExpense > 0 && smallTotal / totalExpense > 0.15) {
      out.push({
        tone: 'warning',
        icon: TrendingDown,
        title: 'Gastos pequenos acumulando',
        text: `${smallCount} despesas de até R$ 20 somaram ${formatBRL(smallTotal)} no período (${((smallTotal / totalExpense) * 100).toFixed(0)}% das despesas).`,
      });
    }

    if (totals.result < 0) {
      out.push({
        tone: 'danger',
        icon: AlertTriangle,
        title: 'Resultado negativo no período',
        text: `Suas despesas superaram as receitas em ${formatBRL(-totals.result)} (${periodLabel.toLowerCase()}).`,
      });
    } else if (totals.result > 0) {
      out.push({
        tone: 'positive',
        icon: TrendingUp,
        title: 'Resultado positivo',
        text: `Você gastou menos do que recebeu: sobrou ${formatBRL(totals.result)} no período. Considere direcionar parte para suas metas.`,
      });
    }

    for (const b of budgets) {
      const spent = byCat.get(b.category_id) ?? 0;
      const pct = b.amount_cents > 0 ? (spent / b.amount_cents) * 100 : 0;
      const catName = categories.find((c) => c.id === b.category_id)?.name ?? 'categoria';
      if (pct > 100) {
        out.push({
          tone: 'danger',
          icon: PiggyBank,
          title: `Orçamento excedido: ${catName}`,
          text: `Você gastou ${formatBRL(spent)} de um limite de ${formatBRL(b.amount_cents)} (${pct.toFixed(0)}%).`,
        });
      } else if (pct >= 80) {
        out.push({
          tone: 'warning',
          icon: PiggyBank,
          title: `Orçamento próximo do limite: ${catName}`,
          text: `${pct.toFixed(0)}% do limite já foi usado neste período.`,
        });
      }
    }

    const today = todayISO();
    const overdueTotal = commitments
      .filter((c) => c.kind === 'payable' && c.due_on < today)
      .reduce((a, c) => a + c.amount_cents, 0);
    if (overdueTotal > 0) {
      out.push({
        tone: 'danger',
        icon: AlertTriangle,
        title: 'Compromissos vencidos',
        text: `Existem contas a pagar vencidas somando ${formatBRL(overdueTotal)}. Regularize para evitar juros.`,
      });
    }

    const recurringMonthly = recurring
      .filter((r) => r.is_active && r.kind === 'expense')
      .reduce((a, r) => {
        const m = r.frequency === 'monthly' ? r.amount_cents : r.frequency === 'weekly' ? Math.round((r.amount_cents * 52) / 12) : Math.round(r.amount_cents / 12);
        return a + m;
      }, 0);
    if (recurringMonthly > 0 && totals.income > 0 && recurringMonthly / totals.income > 0.5) {
      out.push({
        tone: 'warning',
        icon: TrendingDown,
        title: 'Despesas fixas elevadas',
        text: `Suas recorrências mensais somam ${formatBRL(recurringMonthly)}, mais da metade das receitas do período.`,
      });
    }

    const balances = new Map<string, number>();
    for (const acc of accounts) {
      if (!acc.is_active || acc.account_type === 'card') continue;
      balances.set(acc.id, acc.opening_balance_cents);
    }
    for (const t of transactions) {
      if (t.status !== 'confirmed') continue;
      if (t.kind === 'income') balances.set(t.account_id, (balances.get(t.account_id) ?? 0) + t.amount_cents);
      else if (t.kind === 'expense') balances.set(t.account_id, (balances.get(t.account_id) ?? 0) - t.amount_cents);
      else {
        balances.set(t.account_id, (balances.get(t.account_id) ?? 0) - t.amount_cents);
        if (t.destination_account_id) balances.set(t.destination_account_id, (balances.get(t.destination_account_id) ?? 0) + t.amount_cents);
      }
    }
    const availableTotal = [...balances.values()].reduce((a, b) => a + b, 0);
    const futureCommitments = commitments
      .filter((c) => c.kind === 'payable' && c.due_on >= today)
      .reduce((a, c) => a + c.amount_cents, 0);
    if (futureCommitments > availableTotal && availableTotal >= 0) {
      out.push({
        tone: 'warning',
        icon: AlertTriangle,
        title: 'Saldo pode não cobrir compromissos futuros',
        text: `Contas a pagar futuras somam ${formatBRL(futureCommitments)} e seu saldo disponível é ${formatBRL(availableTotal)}.`,
      });
    }

    return out;
  }, [transactions, categories, recurring, budgets, commitments, accounts, range, periodLabel]);

  if (!user) return null;

  const toneStyles: Record<Insight['tone'], string> = {
    positive: 'border-income/30 bg-income/5',
    warning: 'border-pending/40 bg-pending/5',
    danger: 'border-expense/30 bg-expense/5',
  };
  const iconStyles: Record<Insight['tone'], string> = {
    positive: 'text-income bg-income/10',
    warning: 'text-pending bg-pending/10',
    danger: 'text-expense bg-expense/10',
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Inteligência financeira</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Alertas e recomendações gerados a partir dos seus dados de {periodLabel.toLowerCase()}.
        </p>
      </div>

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-24 animate-pulse rounded-2xl bg-secondary" />
          ))}
        </div>
      ) : insights.length === 0 ? (
        <div className="flex flex-col items-center rounded-2xl border border-dashed bg-card py-14 text-center">
          <Sparkles className="h-10 w-10 text-muted-foreground/50" />
          <p className="mt-3 text-sm font-medium">Nada chamou atenção por aqui</p>
          <p className="mt-1 max-w-xs text-xs text-muted-foreground">
            Registre lançamentos e orçamentos para receber alertas personalizados.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {insights.map((ins, i) => (
            <div key={i} className={cn('rounded-2xl border p-5 shadow-sm', toneStyles[ins.tone])}>
              <div className="flex items-start gap-3">
                <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-xl', iconStyles[ins.tone])}>
                  <ins.icon className="h-4.5 w-4.5" />
                </span>
                <div>
                  <p className="text-sm font-semibold">{ins.title}</p>
                  <p className="mt-1 text-sm text-muted-foreground">{ins.text}</p>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

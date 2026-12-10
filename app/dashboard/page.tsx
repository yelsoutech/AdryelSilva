'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  CalendarClock,
  CircleDollarSign,
  CreditCard,
  AlertTriangle,
  Repeat,
  Wallet,
  Layers,
  Scale,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  Tooltip as ChartTooltip,
  XAxis,
  YAxis,
  Legend,
} from 'recharts';
import { supabase } from '@/lib/supabase/client';
import { useAuth } from '@/lib/auth-context';
import { useFinanceScope, fetchForScope } from '@/lib/finance-scope';
import { useFinancePeriod } from '@/lib/finance-period';
import { formatBRL, formatDateBR, todayISO, monthLabel } from '@/lib/finance';
import {
  computeAccountBalances,
  computePeriodTotals,
  sumPendingPayables,
  sumCardInvoiceTotals,
  computeMonthlyRecurringTotal,
  computeExpensesByCategory,
  splitByAccountingBasis,
} from '@/lib/finance-calculations';
import type {
  FinanceAccount,
  FinanceTransaction,
  FinanceCommitment,
  FinanceRecurringRule,
  FinanceCategory,
} from '@/lib/finance';
import { cn } from '@/lib/utils';

interface Indicator {
  label: string;
  value: number;
  icon: typeof Wallet;
  tone: 'income' | 'expense' | 'pending' | 'primary';
  compare?: number | null;
}

const toneClasses: Record<Indicator['tone'], string> = {
  income: 'text-income bg-income/10',
  expense: 'text-expense bg-expense/10',
  pending: 'text-pending bg-pending/10',
  primary: 'text-primary bg-primary/10',
};

export default function DashboardHome() {
  const { user } = useAuth();
  const { contextIds, contexts, loading: scopeLoading, scope } = useFinanceScope();
  const { range, label: periodLabel } = useFinancePeriod();
  const [accounts, setAccounts] = useState<FinanceAccount[]>([]);
  const [transactions, setTransactions] = useState<FinanceTransaction[]>([]);
  const [prevTransactions, setPrevTransactions] = useState<FinanceTransaction[]>([]);
  const [commitments, setCommitments] = useState<FinanceCommitment[]>([]);
  const [recurring, setRecurring] = useState<FinanceRecurringRule[]>([]);
  const [categories, setCategories] = useState<FinanceCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [basis, setBasis] = useState<'cash' | 'accrual'>('cash');

  useEffect(() => {
    if (!user || scopeLoading || contextIds.length === 0) return;
    let cancelled = false;
    setLoading(true);
    setError(null);

    const prevMonthEnd = new Date(range.start + 'T00:00:00');
    prevMonthEnd.setDate(prevMonthEnd.getDate() - 1);
    const prevEndISO = prevMonthEnd.toISOString().slice(0, 10);

    (async () => {
      const accRes = await fetchForScope<FinanceAccount>(contextIds, (ctx) =>
        supabase.from('finance_accounts').select('*').eq('context_id', ctx)
      );
      const txRes = await fetchForScope<FinanceTransaction>(contextIds, (ctx) =>
        supabase
          .from('finance_transactions')
          .select('*')
          .eq('context_id', ctx)
          .lte('occurred_on', range.end)
          .order('occurred_on', { ascending: false })
          .limit(1000)
      );
      const comRes = await fetchForScope<FinanceCommitment>(contextIds, (ctx) =>
        supabase
          .from('finance_commitments')
          .select('*')
          .eq('context_id', ctx)
          .eq('status', 'pending')
          .order('due_on', { ascending: true })
          .limit(100)
      );
      const recRes = await fetchForScope<FinanceRecurringRule>(contextIds, (ctx) =>
        supabase.from('finance_recurring_rules').select('*').eq('context_id', ctx)
      );
      const catRes = await fetchForScope<FinanceCategory>(contextIds, (ctx) =>
        supabase.from('finance_categories').select('*').eq('context_id', ctx)
      );
      if (cancelled) return;
      if (accRes.error || txRes.error || comRes.error || recRes.error || catRes.error) {
        setError(accRes.error || txRes.error || comRes.error || recRes.error || catRes.error);
      }
      setAccounts(accRes.rows);
      setCategories(catRes.rows);
      setCommitments(comRes.rows);
      setRecurring(recRes.rows);
      const all = txRes.rows;
      setTransactions(all.filter((t) => t.occurred_on >= range.start));
      setPrevTransactions(all.filter((t) => t.occurred_on < range.start && t.occurred_on >= prevEndISO.slice(0, 8) + '01'));
      setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [user, scopeLoading, contextIds, range.start, range.end]);

  const balances = useMemo(
    () => computeAccountBalances(accounts, transactions),
    [accounts, transactions]
  );
  const totalBalance = [...balances.values()].reduce((a, b) => a + b, 0);

  const basisTotals = useMemo(
    () => splitByAccountingBasis(transactions, range.start, range.end, basis),
    [transactions, range.start, range.end, basis]
  );
  const prevTotals = useMemo(() => computePeriodTotals(prevTransactions), [prevTransactions]);

  const pendingPayables = sumPendingPayables(commitments);
  const overduePayables = commitments
    .filter((c) => c.status === 'pending' && c.kind === 'payable' && c.due_on < todayISO())
    .reduce((a, c) => a + c.amount_cents, 0);
  const cardInvoices = sumCardInvoiceTotals(accounts, transactions);
  const recurringTotals = computeMonthlyRecurringTotal(recurring);

  const contextName = (ctx: string) => contexts.find((c) => c.id === ctx)?.name ?? '—';

  const personalShare = useMemo(() => {
    const byCtx = new Map<string, number>();
    for (const tx of transactions) {
      if (tx.status !== 'confirmed' || tx.kind !== 'expense') continue;
      byCtx.set(tx.context_id, (byCtx.get(tx.context_id) ?? 0) + tx.amount_cents);
    }
    return [...byCtx.entries()].map(([id, cents]) => ({
      name: contextName(id),
      value: cents / 100,
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transactions, contexts]);

  const fixedVsVariable = useMemo(() => {
    const fixedIds = new Set(recurring.filter((r) => r.is_active && r.kind === 'expense').map((r) => r.category_id));
    let fixed = 0;
    let variable = 0;
    for (const tx of transactions) {
      if (tx.status !== 'confirmed' || tx.kind !== 'expense') continue;
      if (tx.category_id && fixedIds.has(tx.category_id)) fixed += tx.amount_cents;
      else variable += tx.amount_cents;
    }
    return [
      { name: 'Fixas', value: fixed / 100 },
      { name: 'Variáveis', value: variable / 100 },
    ];
  }, [transactions, recurring]);

  const history = useMemo(() => {
    const byMonth = new Map<string, { inc: number; exp: number }>();
    for (const tx of transactions.concat(prevTransactions)) {
      if (tx.status !== 'confirmed') continue;
      const k = tx.occurred_on.slice(0, 7);
      const cur = byMonth.get(k) ?? { inc: 0, exp: 0 };
      if (tx.kind === 'income') cur.inc += tx.amount_cents;
      if (tx.kind === 'expense') cur.exp += tx.amount_cents;
      byMonth.set(k, cur);
    }
    return [...byMonth.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .slice(-6)
      .map(([key, v]) => ({
        label: monthLabel(key + '-01').split(' de ')[0].slice(0, 3),
        receitas: v.inc / 100,
        despesas: v.exp / 100,
        saldo: (v.inc - v.exp) / 100,
      }));
  }, [transactions, prevTransactions]);

  const categorySlices = useMemo(
    () => computeExpensesByCategory(transactions, categories).slice(0, 8),
    [transactions, categories]
  );

  const indicators: Indicator[] = [
    { label: 'Saldo total disponível', value: totalBalance, icon: Wallet, tone: 'primary' },
    {
      label: basis === 'cash' ? 'Receitas do mês' : 'Receitas (competência)',
      value: basisTotals.income,
      icon: ArrowUpRight,
      tone: 'income',
    },
    {
      label: basis === 'cash' ? 'Despesas do mês' : 'Despesas (competência)',
      value: basisTotals.expense,
      icon: ArrowDownRight,
      tone: 'expense',
    },
    {
      label: 'Resultado do período',
      value: basisTotals.result,
      icon: Scale,
      tone: basisTotals.result >= 0 ? 'income' : 'expense',
    },
    { label: 'Contas pendentes', value: pendingPayables, icon: CalendarClock, tone: 'pending' },
    { label: 'Contas vencidas', value: overduePayables, icon: AlertTriangle, tone: 'expense' },
    { label: 'Faturas dos cartões', value: cardInvoices, icon: CreditCard, tone: 'expense' },
    {
      label: 'Recorrentes mensais',
      value: recurringTotals.expense,
      icon: Repeat,
      tone: 'pending',
    },
  ];

  const recent = useMemo(
    () =>
      transactions
        .filter((t) => t.status !== 'cancelled')
        .sort((a, b) => b.occurred_on.localeCompare(a.occurred_on))
        .slice(0, 8),
    [transactions]
  );

  const today = todayISO();
  const upcoming = commitments
    .filter((c) => c.due_on >= range.start)
    .sort((a, b) => a.due_on.localeCompare(b.due_on))
    .slice(0, 6);

  if (!user && !scopeLoading) return null;

  const showCompare =
    prevTotals.income > 0 || prevTotals.expense > 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Visão geral</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {periodLabel} · {scope === 'consolidated' ? 'Consolidado' : scope === 'personal' ? 'Pessoal' : 'Profissional'}
          </p>
        </div>
        <div className="flex rounded-lg border bg-card p-1 text-xs font-medium">
          {(
            [
              { v: 'cash' as const, l: 'Regime de caixa' },
              { v: 'accrual' as const, l: 'Competência' },
            ]
          ).map((opt) => (
            <button
              key={opt.v}
              onClick={() => setBasis(opt.v)}
              className={cn(
                'rounded-md px-3 py-1.5 transition-colors',
                basis === opt.v
                  ? 'bg-primary text-primary-foreground shadow'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              {opt.l}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-expense/30 bg-expense/5 px-4 py-3 text-sm text-expense">
          Não foi possível carregar seus dados agora. Tente atualizar a página.
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {indicators.map((ind) => (
          <div key={ind.label} className="rounded-2xl border bg-card p-5 shadow-sm transition-shadow hover:shadow-md">
            <span className={cn('flex h-10 w-10 items-center justify-center rounded-xl', toneClasses[ind.tone])}>
              <ind.icon className="h-5 w-5" />
            </span>
            {loading ? (
              <div className="mt-4 h-8 w-28 animate-pulse rounded bg-secondary" />
            ) : (
              <p className={cn('mt-4 text-2xl font-bold tabular-nums tracking-tight', ind.tone === 'income' && ind.value < 0 && 'text-expense')}>
                {formatBRL(ind.value)}
              </p>
            )}
            <p className="mt-0.5 text-sm text-muted-foreground">{ind.label}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <div className="rounded-2xl border bg-card p-5 shadow-sm lg:col-span-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-semibold">Evolução das receitas e despesas</h3>
              <p className="text-sm text-muted-foreground">Últimos 6 meses (confirmadas)</p>
            </div>
            <CircleDollarSign className="h-5 w-5 text-muted-foreground" />
          </div>
          <div className="mt-4 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={history} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: 'hsl(var(--muted-foreground))' }} />
                <YAxis width={70} tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: 'hsl(var(--muted-foreground))' }} tickFormatter={(v: number) => `R$ ${v.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}`} />
                <ChartTooltip formatter={(value) => formatBRL(Number(value) * 100)} contentStyle={{ background: 'hsl(var(--popover))', border: '1px solid hsl(var(--border))', color: 'hsl(var(--popover-foreground))' }} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="receitas" fill="hsl(var(--chart-2))" radius={[4, 4, 0, 0]} />
                <Bar dataKey="despesas" fill="hsl(var(--chart-3))" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl border bg-card p-5 shadow-sm lg:col-span-2">
          <h3 className="text-base font-semibold">Evolução dos saldos</h3>
          <p className="text-sm text-muted-foreground">Acumulado por mês</p>
          <div className="mt-4 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={history} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="saldoFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="hsl(var(--chart-1))" stopOpacity={0.35} />
                    <stop offset="100%" stopColor="hsl(var(--chart-1))" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: 'hsl(var(--muted-foreground))' }} />
                <YAxis width={70} tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: 'hsl(var(--muted-foreground))' }} tickFormatter={(v: number) => `R$ ${v.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}`} />
                <ChartTooltip formatter={(value) => formatBRL(Number(value) * 100)} contentStyle={{ background: 'hsl(var(--popover))', border: '1px solid hsl(var(--border))', color: 'hsl(var(--popover-foreground))' }} />
                <Area type="monotone" dataKey="saldo" stroke="hsl(var(--chart-1))" strokeWidth={2} fill="url(#saldoFill)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <CategoryPanel slices={categorySlices} loading={loading} />
        <div className="rounded-2xl border bg-card p-5 shadow-sm">
          <h3 className="text-base font-semibold">Pessoal × Profissional</h3>
          <p className="text-sm text-muted-foreground">Despesas confirmadas do período</p>
          {personalShare.length === 0 ? (
            <EmptyHint text="Sem despesas registradas neste período." />
          ) : (
            <div className="mt-4 h-52">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={personalShare} dataKey="value" nameKey="name" innerRadius={45} outerRadius={70} paddingAngle={3}>
                    {personalShare.map((entry, i) => (
                      <Cell key={entry.name} fill={`hsl(var(--chart-${(i % 5) + 1}))`} />
                    ))}
                  </Pie>
                  <ChartTooltip formatter={(value) => formatBRL(Number(value) * 100)} contentStyle={{ background: 'hsl(var(--popover))', border: '1px solid hsl(var(--border))', color: 'hsl(var(--popover-foreground))' }} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
        <div className="rounded-2xl border bg-card p-5 shadow-sm">
          <h3 className="text-base font-semibold">Fixas × Variáveis</h3>
          <p className="text-sm text-muted-foreground">Despesas do período</p>
          {fixedVsVariable.every((f) => f.value === 0) ? (
            <EmptyHint text="Sem despesas registradas neste período." />
          ) : (
            <div className="mt-4 space-y-3">
              {fixedVsVariable.map((row) => {
                const total = fixedVsVariable.reduce((a, r) => a + r.value, 0) || 1;
                const pct = (row.value / total) * 100;
                return (
                  <div key={row.name}>
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-medium">{row.name}</span>
                      <span className="tabular-nums text-muted-foreground">{formatBRL(row.value * 100)} · {pct.toFixed(0)}%</span>
                    </div>
                    <div className="mt-1 h-2 overflow-hidden rounded-full bg-secondary">
                      <div className={cn('h-full rounded-full transition-all', row.name === 'Fixas' ? 'bg-primary' : 'bg-pending')} style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
              <p className="pt-1 text-xs text-muted-foreground">
                Fixas derivam das categorias das suas recorrências ativas de despesa.
              </p>
            </div>
          )}
        </div>
      </div>

      {showCompare && (
        <div className="rounded-2xl border bg-card p-5 shadow-sm">
          <h3 className="text-base font-semibold">Comparativo com o mês anterior</h3>
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            <CompareRow label="Receitas" current={basisTotals.income} previous={prevTotals.income} />
            <CompareRow label="Despesas" current={basisTotals.expense} previous={prevTotals.expense} invert />
            <CompareRow label="Resultado" current={basisTotals.result} previous={prevTotals.income - prevTotals.expense} />
          </div>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border bg-card p-5 shadow-sm">
          <h3 className="text-base font-semibold">Próximas obrigações financeiras</h3>
          <p className="text-sm text-muted-foreground">Vencimento, valor e situação</p>
          <div className="mt-3 space-y-2">
            {upcoming.length === 0 ? (
              <EmptyHint text="Nenhuma obrigação pendente para o período." />
            ) : (
              upcoming.map((c) => {
                const overdue = c.due_on < today;
                const dueToday = c.due_on === today;
                return (
                  <div key={c.id} className="flex items-center justify-between rounded-xl border px-3 py-2.5 transition-colors hover:bg-secondary/50">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{c.description}</p>
                      <p className="text-xs text-muted-foreground">
                        {formatDateBR(c.due_on)} · {c.kind === 'payable' ? 'A pagar' : 'A receber'} · {contextName(c.context_id)}
                      </p>
                    </div>
                    <span className={cn(
                      'ml-3 shrink-0 rounded-full px-2 py-0.5 text-xs font-medium',
                      overdue ? 'bg-expense/10 text-expense' : dueToday ? 'bg-pending/10 text-pending' : 'bg-secondary text-muted-foreground'
                    )}>
                      {overdue ? 'Vencida' : dueToday ? 'Hoje' : 'A vencer'}
                    </span>
                    <span className={cn('ml-3 shrink-0 text-sm font-semibold tabular-nums', c.kind === 'payable' ? 'text-expense' : 'text-income')}>
                      {c.kind === 'payable' ? '−' : '+'}{formatBRL(c.amount_cents)}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="rounded-2xl border bg-card p-5 shadow-sm">
          <h3 className="text-base font-semibold">Movimentações recentes</h3>
          <p className="text-sm text-muted-foreground">Últimos lançamentos confirmados e planejados</p>
          <div className="mt-3 space-y-2">
            {loading ? (
              [1, 2, 3].map((i) => <div key={i} className="h-12 animate-pulse rounded-xl bg-secondary" />)
            ) : recent.length === 0 ? (
              <EmptyHint text="Nenhuma movimentação no período." />
            ) : (
              recent.map((t) => (
                <div key={t.id} className="flex items-center justify-between rounded-xl border px-3 py-2.5 transition-colors hover:bg-secondary/50">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{t.description}</p>
                    <p className="text-xs text-muted-foreground">
                      {formatDateBR(t.occurred_on)} · {t.status === 'confirmed' ? 'Confirmado' : 'Planejado'} · {contextName(t.context_id)}
                    </p>
                  </div>
                  <span className={cn('shrink-0 text-sm font-semibold tabular-nums', t.kind === 'income' ? 'text-income' : t.kind === 'expense' ? 'text-expense' : 'text-muted-foreground')}>
                    {t.kind === 'expense' ? '−' : t.kind === 'income' ? '+' : '⇄ '}{formatBRL(t.amount_cents)}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function CompareRow({
  label,
  current,
  previous,
  invert,
}: {
  label: string;
  current: number;
  previous: number;
  invert?: boolean;
}) {
  const diff = current - previous;
  const good = invert ? diff <= 0 : diff >= 0;
  const pct = previous !== 0 ? (diff / Math.abs(previous)) * 100 : null;
  return (
    <div className="rounded-xl border bg-background/50 p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-lg font-bold tabular-nums">{formatBRL(current)}</p>
      <p className={cn('mt-0.5 flex items-center gap-1 text-xs font-medium', diff === 0 ? 'text-muted-foreground' : good ? 'text-income' : 'text-expense')}>
        {diff === 0 ? 'Sem variação' : pct !== null ? `${diff > 0 ? '+' : '−'}${Math.abs(pct).toFixed(0)}%` : formatBRL(Math.abs(diff))}
        <span className="font-normal text-muted-foreground">vs. mês anterior</span>
      </p>
    </div>
  );
}

function CategoryPanel({
  slices,
  loading,
}: {
  slices: { id: string; name: string; color: string; totalCents: number }[];
  loading: boolean;
}) {
  return (
    <div className="rounded-2xl border bg-card p-5 shadow-sm">
      <h3 className="text-base font-semibold">Despesas por categoria</h3>
      <p className="text-sm text-muted-foreground">Maiores categorias do período</p>
      {loading ? (
        <div className="mt-4 space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-9 animate-pulse rounded bg-secondary" />
          ))}
        </div>
      ) : slices.length === 0 ? (
        <EmptyHint text="Registre lançamentos para ver a distribuição por categoria." />
      ) : (
        <div className="mt-4 space-y-3">
          {slices.map((cat) => {
            const total = slices.reduce((a, c) => a + c.totalCents, 0) || 1;
            const pct = (cat.totalCents / total) * 100;
            return (
              <div key={cat.id}>
                <div className="flex items-center justify-between text-sm">
                  <span className="font-medium">{cat.name}</span>
                  <span className="tabular-nums text-muted-foreground">
                    {formatBRL(cat.totalCents)} · {pct.toFixed(0)}%
                  </span>
                </div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-secondary">
                  <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, backgroundColor: cat.color }} />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function EmptyHint({ text }: { text: string }) {
  return (
    <div className="mt-8 flex flex-col items-center justify-center rounded-xl border border-dashed py-8 text-center">
      <Layers className="h-6 w-6 text-muted-foreground/50" />
      <p className="mt-2 max-w-xs px-4 text-xs text-muted-foreground">{text}</p>
    </div>
  );
}

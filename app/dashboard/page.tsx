'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  CalendarClock,
  CircleDollarSign,
  Wallet,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  Tooltip as ChartTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { supabase } from '@/lib/supabase/client';
import { useAuth } from '@/lib/auth-context';
import { useFinanceScope, fetchForScope } from '@/lib/finance-scope';
import { formatBRL, formatDateBR, todayISO, monthLabel } from '@/lib/finance';
import type { FinanceAccount, FinanceTransaction, FinanceCommitment } from '@/lib/finance';
import { cn } from '@/lib/utils';

interface Indicator {
  label: string;
  value: number;
  icon: typeof Wallet;
  tone: 'income' | 'expense' | 'pending' | 'primary';
  hint?: string;
}

const toneClasses: Record<Indicator['tone'], { icon: string; ring: string }> = {
  income: { icon: 'text-income bg-income/10', ring: 'ring-income/30' },
  expense: { icon: 'text-expense bg-expense/10', ring: 'ring-expense/30' },
  pending: { icon: 'text-pending bg-pending/10', ring: 'ring-pending/30' },
  primary: { icon: 'text-primary bg-primary/10', ring: 'ring-primary/30' },
};

export default function DashboardHome() {
  const { user } = useAuth();
  const { contextIds, contexts, loading: scopeLoading } = useFinanceScope();
  const [accounts, setAccounts] = useState<FinanceAccount[]>([]);
  const [transactions, setTransactions] = useState<FinanceTransaction[]>([]);
  const [commitments, setCommitments] = useState<FinanceCommitment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user || scopeLoading) return;
    let cancelled = false;
    setLoading(true);
    setError(null);

    (async () => {
      const accRes = await fetchForScope<FinanceAccount>(contextIds, (ctx) =>
        supabase.from('finance_accounts').select('*').eq('context_id', ctx)
      );
      const txRes = await fetchForScope<FinanceTransaction>(contextIds, (ctx) =>
        supabase
          .from('finance_transactions')
          .select('*')
          .eq('context_id', ctx)
          .gte('occurred_on', firstDayOfPeriod())
          .lte('occurred_on', lastDayOfPeriod())
      );
      const comRes = await fetchForScope<FinanceCommitment>(contextIds, (ctx) =>
        supabase
          .from('finance_commitments')
          .select('*')
          .eq('context_id', ctx)
          .eq('status', 'pending')
          .order('due_on', { ascending: true })
          .limit(50)
      );
      if (cancelled) return;
      if (accRes.error || txRes.error || comRes.error) {
        setError(accRes.error || txRes.error || comRes.error);
      }
      setAccounts(accRes.rows);
      setTransactions(txRes.rows);
      setCommitments(comRes.rows);
      setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [user, contextIds, scopeLoading]);

  const balances = useMemo(() => {
    const byId = new Map<string, number>();
    for (const acc of accounts) {
      if (!acc.is_active || acc.account_type === 'card') continue;
      byId.set(acc.id, acc.opening_balance_cents);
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
  }, [accounts, transactions]);

  const totalBalance = [...balances.values()].reduce((a, b) => a + b, 0);

  const periodTotals = useMemo(() => {
    let income = 0;
    let expense = 0;
    for (const tx of transactions) {
      if (tx.status !== 'confirmed') continue;
      if (tx.kind === 'income') income += tx.amount_cents;
      if (tx.kind === 'expense') expense += tx.amount_cents;
    }
    return { income, expense };
  }, [transactions]);

  const pendingPayables = commitments
    .filter((c) => c.kind === 'payable')
    .reduce((a, c) => a + c.amount_cents, 0);

  const today = todayISO();
  const overdue = commitments.filter((c) => c.due_on < today);
  const dueToday = commitments.filter((c) => c.due_on === today);
  const upcoming = commitments.filter((c) => c.due_on > today).slice(0, 6);

  const evolution = useMemo(() => {
    const months: { key: string; label: string; saldo: number }[] = [];
    const now = new Date();
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      months.push({
        key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`,
        label: d.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', ''),
        saldo: 0,
      });
    }
    const idx = new Map(months.map((m, i) => [m.key, i]));
    // Deterministic cumulative saldo per month using opening balances + all
    // confirmed flows within the visible window.
    const windowStart = `${months[0].key}-01`;
    for (const acc of accounts) {
      if (acc.account_type === 'card' || !acc.is_active) continue;
      const startBal = acc.opening_balance_cents;
      const mKey = acc.created_at ? acc.created_at.slice(0, 7) : windowStart;
      const i = idx.get(mKey);
      if (i !== undefined && i > 0) months[i].saldo += startBal;
      if (i === 0) months[0].saldo += startBal;
    }
    const byMonth = new Map<string, { inc: number; exp: number }>();
    for (const tx of transactions) {
      if (tx.status !== 'confirmed') continue;
      const k = tx.occurred_on.slice(0, 7);
      const cur = byMonth.get(k) ?? { inc: 0, exp: 0 };
      if (tx.kind === 'income') cur.inc += tx.amount_cents;
      if (tx.kind === 'expense') cur.exp += tx.amount_cents;
      byMonth.set(k, cur);
    }
    let carry = 0;
    for (const m of months) {
      const flow = byMonth.get(m.key);
      m.saldo += carry + (flow ? flow.inc - flow.exp : 0);
      carry = m.saldo;
    }
    return months.map((m) => ({ label: m.label, saldo: m.saldo / 100 }));
  }, [accounts, transactions]);

  const distribution = useMemo(() => {
    const byCat = new Map<string, number>();
    for (const tx of transactions) {
      if (tx.status !== 'confirmed' || tx.kind !== 'expense') continue;
      const key = tx.category_id ?? 'sem';
      byCat.set(key, (byCat.get(key) ?? 0) + tx.amount_cents);
    }
    return byCat;
  }, [transactions]);

  const expenseByCategory = useMemo(() => {
    const catIds = [...distribution.keys()];
    if (catIds.length === 0) return Promise.resolve([] as { name: string; value: number; color: string }[]);
    return supabase
      .from('finance_categories')
      .select('id, name, color')
      .in('id', catIds)
      .then(({ data }) => {
        const map = new Map((data ?? []).map((c: { id: string; name: string; color: string }) => [c.id, c]));
        return [...distribution.entries()]
          .map(([id, cents]) => {
            const cat = map.get(id);
            return {
              name: cat?.name ?? 'Sem categoria',
              value: cents / 100,
              color: cat?.color ?? '#64748b',
            };
          })
          .sort((a, b) => b.value - a.value)
          .slice(0, 6);
      });
  }, [distribution]);

  const [chartData, setChartData] = useState<{ name: string; value: number; color: string }[]>([]);
  useEffect(() => {
    let cancelled = false;
    expenseByCategory.then((rows) => {
      if (!cancelled) setChartData(rows);
    });
    return () => {
      cancelled = true;
    };
  }, [expenseByCategory]);

  const currentMonth = monthLabel(`${lastDayOfPeriod().slice(0, 7)}-01`);

  const indicators: Indicator[] = [
    { label: 'Saldo disponível', value: totalBalance, icon: Wallet, tone: 'primary' },
    { label: 'Receitas do período', value: periodTotals.income, icon: ArrowUpRight, tone: 'income' },
    { label: 'Despesas do período', value: periodTotals.expense, icon: ArrowDownRight, tone: 'expense' },
    { label: 'Despesas pendentes', value: pendingPayables, icon: CalendarClock, tone: 'pending' },
  ];

  if (!user && !scopeLoading) return null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Painel</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Visão de {currentMonth.toLowerCase()} em reais, com dados das suas contas.
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-expense/30 bg-expense/5 px-4 py-3 text-sm text-expense">
          Não foi possível carregar seus dados agora. Tente atualizar a página.
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {indicators.map((ind) => (
          <div
            key={ind.label}
            className={cn(
              'rounded-2xl border bg-card p-5 shadow-sm transition-shadow hover:shadow-md'
            )}
          >
            <div className="flex items-center justify-between">
              <span
                className={cn(
                  'flex h-10 w-10 items-center justify-center rounded-xl',
                  toneClasses[ind.tone].icon
                )}
              >
                <ind.icon className="h-5 w-5" />
              </span>
            </div>
            {loading ? (
              <div className="mt-4 h-8 w-28 animate-pulse rounded bg-secondary" />
            ) : (
              <p className="mt-4 text-2xl font-bold tabular-nums tracking-tight">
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
              <h3 className="text-base font-semibold">Evolução do saldo</h3>
              <p className="text-sm text-muted-foreground">Últimos 6 meses</p>
            </div>
            <CircleDollarSign className="h-5 w-5 text-muted-foreground" />
          </div>
          <div className="mt-4 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={evolution} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="saldoFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="hsl(var(--chart-1))" stopOpacity={0.35} />
                    <stop offset="100%" stopColor="hsl(var(--chart-1))" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <XAxis
                  dataKey="label"
                  tickLine={false}
                  axisLine={false}
                  tick={{ fontSize: 12, fill: 'hsl(var(--muted-foreground))' }}
                />
                <YAxis
                  width={70}
                  tickLine={false}
                  axisLine={false}
                  tick={{ fontSize: 12, fill: 'hsl(var(--muted-foreground))' }}
                  tickFormatter={(v: number) =>
                    `R$ ${v.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}`
                  }
                />
                <ChartTooltip
                  formatter={(value) => formatBRL(Number(value) * 100)}
                  contentStyle={{
                    background: 'hsl(var(--popover))',
                    border: '1px solid hsl(var(--border))',
                    color: 'hsl(var(--popover-foreground))',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="saldo"
                  stroke="hsl(var(--chart-1))"
                  strokeWidth={2}
                  fill="url(#saldoFill)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl border bg-card p-5 shadow-sm lg:col-span-2">
          <h3 className="text-base font-semibold">Distribuição de gastos</h3>
          <p className="text-sm text-muted-foreground">Maiores categorias do período</p>
          {loading ? (
            <div className="mt-4 space-y-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-9 animate-pulse rounded bg-secondary" />
              ))}
            </div>
          ) : chartData.length === 0 ? (
            <div className="mt-8 flex flex-col items-center justify-center rounded-xl border border-dashed py-8 text-center">
              <p className="text-sm font-medium">Sem despesas no período</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Registre lançamentos para ver a distribuição por categoria.
              </p>
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              {chartData.map((cat) => {
                const total = chartData.reduce((a, c) => a + c.value, 0);
                const pct = total > 0 ? (cat.value / total) * 100 : 0;
                return (
                  <div key={cat.name}>
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-medium">{cat.name}</span>
                      <span className="tabular-nums text-muted-foreground">
                        {formatBRL(cat.value * 100)}
                      </span>
                    </div>
                    <div className="mt-1 h-2 overflow-hidden rounded-full bg-secondary">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{ width: `${pct}%`, backgroundColor: cat.color }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <CommitmentColumn
          title="Vencidos"
          emptyText="Nenhum compromisso vencido."
          items={overdue.slice(0, 6)}
          tone="expense"
        />
        <CommitmentColumn
          title="Vencem hoje"
          emptyText="Nada vence hoje."
          items={dueToday}
          tone="pending"
        />
        <CommitmentColumn
          title="Próximos dias"
          emptyText="Sem vencimentos próximos."
          items={upcoming}
          tone="primary"
        />
      </div>
    </div>
  );
}

function CommitmentColumn({
  title,
  emptyText,
  items,
  tone,
}: {
  title: string;
  emptyText: string;
  items: FinanceCommitment[];
  tone: 'expense' | 'pending' | 'primary';
}) {
  const dot: Record<string, string> = {
    expense: 'bg-expense',
    pending: 'bg-pending',
    primary: 'bg-primary',
  };
  return (
    <div className="rounded-2xl border bg-card p-5 shadow-sm">
      <div className="flex items-center gap-2">
        <span className={cn('h-2 w-2 rounded-full', dot[tone])} />
        <h3 className="text-sm font-semibold">{title}</h3>
        <span className="ml-auto text-xs text-muted-foreground">{items.length}</span>
      </div>
      <div className="mt-3 space-y-2">
        {items.length === 0 ? (
          <p className="rounded-xl border border-dashed px-3 py-4 text-center text-xs text-muted-foreground">
            {emptyText}
          </p>
        ) : (
          items.map((c) => (
            <div
              key={c.id}
              className="flex items-center justify-between rounded-xl border px-3 py-2.5 transition-colors hover:bg-secondary/50"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{c.description}</p>
                <p className="text-xs text-muted-foreground">
                  {formatDateBR(c.due_on)} · {c.kind === 'payable' ? 'A pagar' : 'A receber'}
                </p>
              </div>
              <span
                className={cn(
                  'ml-3 shrink-0 text-sm font-semibold tabular-nums',
                  c.kind === 'payable' ? 'text-expense' : 'text-income'
                )}
              >
                {c.kind === 'payable' ? '−' : '+'}
                {formatBRL(c.amount_cents)}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

function firstDayOfPeriod(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
}

function lastDayOfPeriod(): string {
  const d = new Date();
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0);
  return last.toISOString().slice(0, 10);
}

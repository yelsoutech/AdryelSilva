'use client';

import { useEffect, useMemo, useState } from 'react';
import { CreditCard } from 'lucide-react';
import { supabase } from '@/lib/supabase/client';
import { useAuth } from '@/lib/auth-context';
import { useFinanceScope, fetchForScope } from '@/lib/finance-scope';
import { useFinancePeriod } from '@/lib/finance-period';
import { formatBRL, formatDateBR } from '@/lib/finance';
import type { FinanceAccount, FinanceTransaction } from '@/lib/finance';
import { cn } from '@/lib/utils';

export default function CardsPage() {
  const { user } = useAuth();
  const { contextIds, contexts } = useFinanceScope();
  const { range } = useFinancePeriod();
  const [accounts, setAccounts] = useState<FinanceAccount[]>([]);
  const [transactions, setTransactions] = useState<FinanceTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user || contextIds.length === 0) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    (async () => {
      const accRes = await fetchForScope<FinanceAccount>(contextIds, (ctx) =>
        supabase.from('finance_accounts').select('*').eq('context_id', ctx).eq('account_type', 'card')
      );
      const txRes = await fetchForScope<FinanceTransaction>(contextIds, (ctx) =>
        supabase
          .from('finance_transactions')
          .select('*')
          .eq('context_id', ctx)
          .gte('occurred_on', range.start)
          .lte('occurred_on', range.end)
          .order('occurred_on', { ascending: false })
      );
      if (cancelled) return;
      if (accRes.error || txRes.error) setError(accRes.error || txRes.error);
      setAccounts(accRes.rows);
      setTransactions(txRes.rows);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [user, contextIds, range.start, range.end]);

  const cards = accounts.filter((a) => a.is_active);

  const cardStats = useMemo(() => {
    const map = new Map<string, { used: number; count: number; last?: string }>();
    for (const c of cards) map.set(c.id, { used: 0, count: 0 });
    for (const tx of transactions) {
      if (tx.status === 'cancelled' || tx.kind !== 'expense') continue;
      const cur = map.get(tx.account_id);
      if (!cur) continue;
      cur.used += tx.amount_cents;
      cur.count += 1;
      cur.last = (!cur.last || tx.occurred_on > cur.last) ? tx.occurred_on : cur.last;
    }
    return map;
  }, [cards, transactions]);

  const contextName = (ctx: string) => contexts.find((c) => c.id === ctx)?.name ?? '—';

  if (!user) return null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Cartões de crédito</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Limite, uso do período e melhor dia de pagamento de cada cartão.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-expense/30 bg-expense/5 px-4 py-3 text-sm text-expense">
          Não foi possível carregar os cartões. Tente atualizar a página.
        </div>
      )}

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2">
          {[1, 2].map((i) => (
            <div key={i} className="h-44 animate-pulse rounded-2xl bg-secondary" />
          ))}
        </div>
      ) : cards.length === 0 ? (
        <div className="flex flex-col items-center rounded-2xl border border-dashed bg-card py-14 text-center">
          <CreditCard className="h-10 w-10 text-muted-foreground/50" />
          <p className="mt-3 text-sm font-medium">Nenhum cartão cadastrado</p>
          <p className="mt-1 max-w-xs text-xs text-muted-foreground">
            Cadastre um cartão na tela de Contas e carteiras, escolhendo o tipo Cartão de crédito.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {cards.map((card) => {
            const stats = cardStats.get(card.id) ?? { used: 0, count: 0 };
            const limit = card.credit_limit_cents ?? 0;
            const available = Math.max(limit - stats.used, 0);
            const pct = limit > 0 ? Math.min((stats.used / limit) * 100, 100) : 0;
            return (
              <div key={card.id} className="overflow-hidden rounded-2xl border bg-card shadow-sm">
                <div
                  className="h-2 w-full"
                  style={{ backgroundColor: card.color }}
                />
                <div className="p-5">
                  <div className="flex items-start justify-between">
                    <div>
                      <p className="text-base font-semibold">{card.name}</p>
                      <p className="text-xs text-muted-foreground">{contextName(card.context_id)}</p>
                    </div>
                    <span className={cn(
                      'rounded-full px-2 py-0.5 text-xs font-medium',
                      pct >= 90 ? 'bg-expense/10 text-expense' : pct >= 70 ? 'bg-pending/10 text-pending' : 'bg-income/10 text-income'
                    )}>
                      {pct.toFixed(0)}% do limite
                    </span>
                  </div>
                  <div className="mt-4 grid grid-cols-3 gap-2 text-sm">
                    <div>
                      <p className="text-xs text-muted-foreground">Limite total</p>
                      <p className="mt-0.5 font-semibold tabular-nums">{formatBRL(limit)}</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Utilizado no período</p>
                      <p className="mt-0.5 font-semibold tabular-nums text-expense">{formatBRL(stats.used)}</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Disponível</p>
                      <p className="mt-0.5 font-semibold tabular-nums text-income">{formatBRL(available)}</p>
                    </div>
                  </div>
                  <div className="mt-4 h-2 overflow-hidden rounded-full bg-secondary">
                    <div
                      className={cn('h-full rounded-full transition-all', pct >= 90 ? 'bg-expense' : pct >= 70 ? 'bg-pending' : 'bg-income')}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <p className="mt-4 text-xs text-muted-foreground">
                    Fecha dia {card.closing_day ?? '—'} · vence dia {card.due_day ?? '—'}
                    {stats.count > 0 && stats.last ? ` · ${stats.count} lançamentos, último em ${formatDateBR(stats.last)}` : ' · sem lançamentos no período'}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

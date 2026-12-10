'use client';

import { useEffect, useMemo, useState } from 'react';
import { PiggyBank, Plus, Pencil, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase/client';
import { useAuth } from '@/lib/auth-context';
import { useFinanceScope, fetchForScope } from '@/lib/finance-scope';
import { useFinancePeriod } from '@/lib/finance-period';
import { formatBRL } from '@/lib/finance';
import type { FinanceBudget, FinanceCategory, FinanceTransaction } from '@/lib/finance';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription,
} from '@/components/ui/dialog';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';

const emptyForm = { category_id: '', amount: '' };

export default function BudgetsPage() {
  const { user } = useAuth();
  const { contextIds, contexts, contextId } = useFinanceScope();
  const { range, label: periodLabel } = useFinancePeriod();
  const [budgets, setBudgets] = useState<FinanceBudget[]>([]);
  const [categories, setCategories] = useState<FinanceCategory[]>([]);
  const [transactions, setTransactions] = useState<FinanceTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<FinanceBudget | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<FinanceBudget | null>(null);

  useEffect(() => {
    if (!user || contextIds.length === 0) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    (async () => {
      const budRes = await fetchForScope<FinanceBudget>(contextIds, (ctx) =>
        supabase.from('finance_budgets').select('*').eq('context_id', ctx)
      );
      const catRes = await fetchForScope<FinanceCategory>(contextIds, (ctx) =>
        supabase.from('finance_categories').select('*').eq('context_id', ctx)
      );
      const txRes = await fetchForScope<FinanceTransaction>(contextIds, (ctx) =>
        supabase
          .from('finance_transactions')
          .select('*')
          .eq('context_id', ctx)
          .eq('kind', 'expense')
          .eq('status', 'confirmed')
          .gte('occurred_on', range.start)
          .lte('occurred_on', range.end)
      );
      if (cancelled) return;
      if (budRes.error || catRes.error || txRes.error) setError(budRes.error || catRes.error || txRes.error);
      setBudgets(budRes.rows);
      setCategories(catRes.rows);
      setTransactions(txRes.rows);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [user, contextIds, range.start, range.end]);

  const spentByCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (const tx of transactions) {
      if (!tx.category_id) continue;
      map.set(tx.category_id, (map.get(tx.category_id) ?? 0) + tx.amount_cents);
    }
    return map;
  }, [transactions]);

  const rows = budgets.map((b) => {
    const spent = spentByCategory.get(b.category_id) ?? 0;
    const cat = categories.find((c) => c.id === b.category_id);
    const pct = b.amount_cents > 0 ? (spent / b.amount_cents) * 100 : 0;
    return { budget: b, spent, cat, pct };
  });

  const totalBudget = budgets.reduce((a, b) => a + b.amount_cents, 0);
  const totalSpent = [...spentByCategory.values()].reduce((a, b) => a + b, 0);

  const contextName = (ctx: string) => contexts.find((c) => c.id === ctx)?.name ?? '—';

  function openNew() {
    setEditing(null);
    setForm(emptyForm);
    setDialogOpen(true);
  }

  function openEdit(b: FinanceBudget) {
    setEditing(b);
    setForm({ category_id: b.category_id, amount: (b.amount_cents / 100).toFixed(2) });
    setDialogOpen(true);
  }

  async function handleSave() {
    if (!contextId || !form.category_id || !form.amount) return;
    setSaving(true);
    const payload = {
      context_id: contextId,
      category_id: form.category_id,
      name: categories.find((c) => c.id === form.category_id)?.name ?? 'Orçamento',
      amount_cents: Math.round(parseFloat(form.amount.replace(',', '.')) * 100),
      starts_on: range.start,
      ends_on: range.end,
    };
    const res = editing
      ? await supabase.from('finance_budgets').update(payload).eq('id', editing.id)
      : await supabase.from('finance_budgets').insert(payload);
    setSaving(false);
    if (res.error) {
      setError('Não foi possível salvar o orçamento. Verifique os dados e tente novamente.');
      return;
    }
    setDialogOpen(false);
    setLoading(true);
    const budRes = await fetchForScope<FinanceBudget>(contextIds, (ctx) =>
      supabase.from('finance_budgets').select('*').eq('context_id', ctx)
    );
    setBudgets(budRes.rows);
    setLoading(false);
  }

  async function handleDelete() {
    if (!deleting) return;
    const res = await supabase.from('finance_budgets').delete().eq('id', deleting.id);
    if (!res.error) setBudgets((prev) => prev.filter((b) => b.id !== deleting.id));
    setDeleting(null);
  }

  if (!user) return null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Orçamentos</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Limites por categoria para {periodLabel.toLowerCase()}.
          </p>
        </div>
        <Button onClick={openNew} className="gap-2">
          <Plus className="h-4 w-4" />
          Novo orçamento
        </Button>
      </div>

      {error && (
        <div className="rounded-xl border border-expense/30 bg-expense/5 px-4 py-3 text-sm text-expense">
          Não foi possível carregar os orçamentos agora.
        </div>
      )}

      {budgets.length > 0 && (
        <div className="rounded-2xl border bg-card p-5 shadow-sm">
          <p className="text-sm text-muted-foreground">Total planejado no período</p>
          <p className="mt-1 text-2xl font-bold tabular-nums">{formatBRL(totalBudget)}</p>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-secondary">
            <div
              className={cn('h-full rounded-full transition-all', totalSpent > totalBudget ? 'bg-expense' : 'bg-primary')}
              style={{ width: `${Math.min(totalBudget > 0 ? (totalSpent / totalBudget) * 100 : 0, 100)}%` }}
            />
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            {formatBRL(totalSpent)} utilizados ({totalBudget > 0 ? ((totalSpent / totalBudget) * 100).toFixed(0) : 0}% do planejado)
          </p>
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-16 animate-pulse rounded-2xl bg-secondary" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <div className="flex flex-col items-center rounded-2xl border border-dashed bg-card py-14 text-center">
          <PiggyBank className="h-10 w-10 text-muted-foreground/50" />
          <p className="mt-3 text-sm font-medium">Nenhum orçamento definido</p>
          <p className="mt-1 max-w-xs text-xs text-muted-foreground">
            Defina limites por categoria para receber avisos quando estiver perto do limite.
          </p>
          <Button onClick={openNew} variant="outline" className="mt-4 gap-2">
            <Plus className="h-4 w-4" />
            Novo orçamento
          </Button>
        </div>
      ) : (
        <div className="space-y-3">
          {rows.map(({ budget, spent, cat, pct }) => (
            <div key={budget.id} className="rounded-2xl border bg-card p-4 shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{cat?.name ?? 'Categoria'}</p>
                  <p className="text-xs text-muted-foreground">
                    {contextName(budget.context_id)} · limite {formatBRL(budget.amount_cents)}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => openEdit(budget)} aria-label="Editar orçamento">
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={() => setDeleting(budget)} aria-label="Excluir orçamento">
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-secondary">
                <div
                  className={cn('h-full rounded-full transition-all', pct > 100 ? 'bg-expense' : pct >= 80 ? 'bg-pending' : 'bg-income')}
                  style={{ width: `${Math.min(pct, 100)}%` }}
                />
              </div>
              <p className={cn('mt-2 text-xs font-medium', pct > 100 ? 'text-expense' : pct >= 80 ? 'text-pending' : 'text-muted-foreground')}>
                {pct > 100
                  ? `Excedido em ${formatBRL(spent - budget.amount_cents)}`
                  : pct >= 80
                    ? `Próximo do limite: ${formatBRL(spent)} de ${formatBRL(budget.amount_cents)}`
                    : `${formatBRL(spent)} de ${formatBRL(budget.amount_cents)} · restam ${formatBRL(budget.amount_cents - spent)}`}
              </p>
            </div>
          ))}
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editing ? 'Editar orçamento' : 'Novo orçamento'}</DialogTitle>
            <DialogDescription>
              Defina um limite mensal por categoria no contexto ativo.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="budget-cat">Categoria de despesa</Label>
              <Select value={form.category_id} onValueChange={(v) => setForm((f) => ({ ...f, category_id: v }))}>
                <SelectTrigger>
                  <SelectValue placeholder="Selecione" />
                </SelectTrigger>
                <SelectContent>
                  {categories
                    .filter((c) => c.is_active && c.category_type !== 'income')
                    .map((c) => (
                      <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="budget-amount">Limite (R$)</Label>
              <Input
                id="budget-amount"
                inputMode="decimal"
                value={form.amount}
                onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))}
                placeholder="0,00"
              />
            </div>
            <Button onClick={handleSave} disabled={saving || !form.category_id || !form.amount} className="w-full">
              Salvar
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir orçamento?</AlertDialogTitle>
            <AlertDialogDescription>
              O limite deixará de ser acompanhado. Os lançamentos não são afetados.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete}>Excluir</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

'use client';

import { useEffect, useMemo, useState } from 'react';
import { Target, Plus, Pencil, Trash2, CheckCircle2 } from 'lucide-react';
import { supabase } from '@/lib/supabase/client';
import { useAuth } from '@/lib/auth-context';
import { useFinanceScope, fetchForScope } from '@/lib/finance-scope';
import { formatBRL, formatDateBR } from '@/lib/finance';
import type { FinanceGoal, FinanceTransaction } from '@/lib/finance';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription,
} from '@/components/ui/dialog';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';

const emptyForm = { name: '', target: '', accumulated: '', target_on: '' };

export default function GoalsPage() {
  const { user } = useAuth();
  const { contextIds, contexts, contextId } = useFinanceScope();
  const [goals, setGoals] = useState<FinanceGoal[]>([]);
  const [transactions, setTransactions] = useState<FinanceTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<FinanceGoal | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<FinanceGoal | null>(null);

  useEffect(() => {
    if (!user || contextIds.length === 0) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    (async () => {
      const goalRes = await fetchForScope<FinanceGoal>(contextIds, (ctx) =>
        supabase.from('finance_goals').select('*').eq('context_id', ctx).order('name')
      );
      const txRes = await fetchForScope<FinanceTransaction>(contextIds, (ctx) =>
        supabase
          .from('finance_transactions')
          .select('*')
          .eq('context_id', ctx)
          .eq('status', 'confirmed')
          .order('occurred_on', { ascending: false })
          .limit(300)
      );
      if (cancelled) return;
      if (goalRes.error || txRes.error) setError(goalRes.error || txRes.error);
      setGoals(goalRes.rows);
      setTransactions(txRes.rows);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [user, contextIds]);

  const monthlySurplus = useMemo(() => {
    const byMonth = new Map<string, number>();
    for (const tx of transactions) {
      const k = tx.occurred_on.slice(0, 7);
      const delta = tx.kind === 'income' ? tx.amount_cents : tx.kind === 'expense' ? -tx.amount_cents : 0;
      byMonth.set(k, (byMonth.get(k) ?? 0) + delta);
    }
    if (byMonth.size === 0) return 0;
    const sum = [...byMonth.values()].reduce((a, b) => a + b, 0);
    return Math.round(sum / byMonth.size);
  }, [transactions]);

  const contextName = (ctx: string) => contexts.find((c) => c.id === ctx)?.name ?? '—';

  function forecast(goal: FinanceGoal): string {
    const remaining = goal.target_amount_cents - goal.accumulated_amount_cents;
    if (remaining <= 0) return 'Concluída';
    if (monthlySurplus <= 0) return 'Sem previsão';
    const months = Math.ceil(remaining / monthlySurplus);
    if (months > 240) return 'Sem previsão';
    const d = new Date();
    d.setMonth(d.getMonth() + months);
    return `${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
  }

  function openNew() {
    setEditing(null);
    setForm(emptyForm);
    setDialogOpen(true);
  }

  function openEdit(g: FinanceGoal) {
    setEditing(g);
    setForm({
      name: g.name,
      target: (g.target_amount_cents / 100).toFixed(2),
      accumulated: (g.accumulated_amount_cents / 100).toFixed(2),
      target_on: g.target_on ?? '',
    });
    setDialogOpen(true);
  }

  async function handleSave() {
    if (!contextId || !form.name.trim() || !form.target) return;
    setSaving(true);
    const toCents = (v: string) => Math.round(parseFloat(v.replace(',', '.')) * 100);
    const target = toCents(form.target);
    const payload = {
      context_id: contextId,
      name: form.name.trim(),
      target_amount_cents: target,
      accumulated_amount_cents: form.accumulated ? Math.min(toCents(form.accumulated), target) : 0,
      target_on: form.target_on || null,
    };
    const res = editing
      ? await supabase.from('finance_goals').update(payload).eq('id', editing.id)
      : await supabase.from('finance_goals').insert(payload);
    setSaving(false);
    if (res.error) {
      setError('Não foi possível salvar a meta. Verifique os dados e tente novamente.');
      return;
    }
    setDialogOpen(false);
    setLoading(true);
    const goalRes = await fetchForScope<FinanceGoal>(contextIds, (ctx) =>
      supabase.from('finance_goals').select('*').eq('context_id', ctx).order('name')
    );
    setGoals(goalRes.rows);
    setLoading(false);
  }

  async function handleComplete(g: FinanceGoal) {
    const res = await supabase
      .from('finance_goals')
      .update({ status: 'completed', accumulated_amount_cents: g.target_amount_cents })
      .eq('id', g.id);
    if (!res.error) {
      setGoals((prev) =>
        prev.map((x) =>
          x.id === g.id
            ? { ...x, status: 'completed', accumulated_amount_cents: g.target_amount_cents }
            : x
        )
      );
    }
  }

  async function handleDelete() {
    if (!deleting) return;
    const res = await supabase.from('finance_goals').delete().eq('id', deleting.id);
    if (!res.error) setGoals((prev) => prev.filter((g) => g.id !== deleting.id));
    setDeleting(null);
  }

  if (!user) return null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Metas financeiras</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Progresso, valor restante e previsão de conclusão com base no seu resultado médio.
          </p>
        </div>
        <Button onClick={openNew} className="gap-2">
          <Plus className="h-4 w-4" />
          Nova meta
        </Button>
      </div>

      {error && (
        <div className="rounded-xl border border-expense/30 bg-expense/5 px-4 py-3 text-sm text-expense">
          Não foi possível carregar as metas agora.
        </div>
      )}

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2">
          {[1, 2].map((i) => (
            <div key={i} className="h-40 animate-pulse rounded-2xl bg-secondary" />
          ))}
        </div>
      ) : goals.length === 0 ? (
        <div className="flex flex-col items-center rounded-2xl border border-dashed bg-card py-14 text-center">
          <Target className="h-10 w-10 text-muted-foreground/50" />
          <p className="mt-3 text-sm font-medium">Nenhuma meta definida</p>
          <p className="mt-1 max-w-xs text-xs text-muted-foreground">
            Crie metas como reserva de emergência, viagem ou troca de equipamento.
          </p>
          <Button onClick={openNew} variant="outline" className="mt-4 gap-2">
            <Plus className="h-4 w-4" />
            Nova meta
          </Button>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {goals.map((g) => {
            const pct = g.target_amount_cents > 0 ? (g.accumulated_amount_cents / g.target_amount_cents) * 100 : 0;
            const done = g.status === 'completed' || pct >= 100;
            return (
              <div key={g.id} className={cn('rounded-2xl border bg-card p-5 shadow-sm', g.status === 'cancelled' && 'opacity-55')}>
                <div className="flex items-start justify-between">
                  <div className="min-w-0">
                    <p className="truncate text-base font-semibold">{g.name}</p>
                    <p className="text-xs text-muted-foreground">{contextName(g.context_id)}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {g.status === 'active' && !done && (
                      <Button variant="ghost" size="icon" className="h-8 w-8 text-income" onClick={() => handleComplete(g)} aria-label="Marcar como concluída">
                        <CheckCircle2 className="h-4 w-4" />
                      </Button>
                    )}
                    <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => openEdit(g)} aria-label="Editar meta">
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={() => setDeleting(g)} aria-label="Excluir meta">
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
                <div className="mt-4 flex items-baseline justify-between">
                  <p className="text-xl font-bold tabular-nums">{formatBRL(g.accumulated_amount_cents)}</p>
                  <p className="text-sm text-muted-foreground tabular-nums">de {formatBRL(g.target_amount_cents)}</p>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-secondary">
                  <div
                    className={cn('h-full rounded-full transition-all', done ? 'bg-income' : 'bg-primary')}
                    style={{ width: `${Math.min(pct, 100)}%` }}
                  />
                </div>
                <div className="mt-3 flex items-center justify-between text-xs">
                  <span className={cn('font-medium', done ? 'text-income' : 'text-muted-foreground')}>
                    {done ? 'Concluída' : `${pct.toFixed(0)}% acumulado`}
                  </span>
                  <span className="text-muted-foreground">
                    {g.status === 'active' && !done
                      ? `Restam ${formatBRL(g.target_amount_cents - g.accumulated_amount_cents)} · previsão ${forecast(g)}`
                      : g.target_on
                        ? `Prazo: ${formatDateBR(g.target_on)}`
                        : ''}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editing ? 'Editar meta' : 'Nova meta'}</DialogTitle>
            <DialogDescription>Defina o objetivo e o valor alvo no contexto ativo.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="goal-name">Nome da meta</Label>
              <Input
                id="goal-name"
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="Reserva de emergência"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label htmlFor="goal-target">Valor alvo (R$)</Label>
                <Input
                  id="goal-target"
                  inputMode="decimal"
                  value={form.target}
                  onChange={(e) => setForm((f) => ({ ...f, target: e.target.value }))}
                  placeholder="0,00"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="goal-acc">Já acumulado (R$)</Label>
                <Input
                  id="goal-acc"
                  inputMode="decimal"
                  value={form.accumulated}
                  onChange={(e) => setForm((f) => ({ ...f, accumulated: e.target.value }))}
                  placeholder="0,00"
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="goal-date">Prazo (opcional)</Label>
              <Input
                id="goal-date"
                type="date"
                value={form.target_on}
                onChange={(e) => setForm((f) => ({ ...f, target_on: e.target.value }))}
              />
            </div>
            <Button onClick={handleSave} disabled={saving || !form.name.trim() || !form.target} className="w-full">
              Salvar
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir meta?</AlertDialogTitle>
            <AlertDialogDescription>
              O progresso acompanhado será removido. Essa ação não pode ser desfeita.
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

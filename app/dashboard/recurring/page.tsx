'use client';

import { useEffect, useMemo, useState } from 'react';
import { Repeat, Plus, Pencil, Trash2, Power } from 'lucide-react';
import { supabase } from '@/lib/supabase/client';
import { useAuth } from '@/lib/auth-context';
import { useFinanceScope, fetchForScope } from '@/lib/finance-scope';
import { formatBRL, formatDateBR, FREQUENCY_LABELS, todayISO } from '@/lib/finance';
import type { FinanceRecurringRule, FinanceAccount, FinanceCategory } from '@/lib/finance';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';

const emptyForm = {
  kind: 'expense' as FinanceRecurringRule['kind'],
  description: '',
  amount: '',
  frequency: 'monthly' as FinanceRecurringRule['frequency'],
  starts_on: todayISO(),
  account_id: '',
  category_id: '',
};

export default function RecurringPage() {
  const { user } = useAuth();
  const { contextIds, contexts, contextId } = useFinanceScope();
  const [rules, setRules] = useState<FinanceRecurringRule[]>([]);
  const [accounts, setAccounts] = useState<FinanceAccount[]>([]);
  const [categories, setCategories] = useState<FinanceCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<FinanceRecurringRule | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<FinanceRecurringRule | null>(null);

  useEffect(() => {
    if (!user || contextIds.length === 0) return;
    let cancelled = false;
    setLoading(true);
    setError(null);

    (async () => {
      const ruleRes = await fetchForScope<FinanceRecurringRule>(contextIds, (ctx) =>
        supabase
          .from('finance_recurring_rules')
          .select('*')
          .eq('context_id', ctx)
          .order('next_occurrence_on')
      );
      const accRes = await fetchForScope<FinanceAccount>(contextIds, (ctx) =>
        supabase.from('finance_accounts').select('*').eq('context_id', ctx)
      );
      const catRes = await fetchForScope<FinanceCategory>(contextIds, (ctx) =>
        supabase.from('finance_categories').select('*').eq('context_id', ctx)
      );
      if (cancelled) return;
      if (ruleRes.error || accRes.error || catRes.error) {
        setError(ruleRes.error || accRes.error || catRes.error);
      }
      setRules(ruleRes.rows);
      setAccounts(accRes.rows);
      setCategories(catRes.rows);
      setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [user, contextIds]);

  const contextName = (ctx: string) => contexts.find((c) => c.id === ctx)?.name ?? '';

  const monthlyTotal = useMemo(() => {
    return rules
      .filter((r) => r.is_active)
      .reduce((acc, r) => {
        const monthly =
          r.frequency === 'monthly'
            ? r.amount_cents
            : r.frequency === 'weekly'
              ? (r.amount_cents * 52) / 12
              : r.amount_cents / 12;
        return r.kind === 'expense' ? acc - monthly : acc + monthly;
      }, 0);
  }, [rules]);

  function openNew() {
    setEditing(null);
    setForm({ ...emptyForm });
    setDialogOpen(true);
  }

  function openEdit(r: FinanceRecurringRule) {
    setEditing(r);
    setForm({
      kind: r.kind,
      description: r.description,
      amount: (r.amount_cents / 100).toFixed(2),
      frequency: r.frequency,
      starts_on: r.starts_on,
      account_id: r.account_id ?? '',
      category_id: r.category_id ?? '',
    });
    setDialogOpen(true);
  }

  async function handleSave() {
    if (!contextId || !form.description.trim() || !form.amount) return;
    setSaving(true);
    const payload = {
      context_id: contextId,
      kind: form.kind,
      description: form.description.trim(),
      amount_cents: Math.round(parseFloat(form.amount.replace(',', '.')) * 100),
      frequency: form.frequency,
      starts_on: form.starts_on,
      next_occurrence_on: editing?.starts_on === form.starts_on && editing
        ? editing.next_occurrence_on
        : form.starts_on,
      account_id: form.account_id || null,
      category_id: form.category_id || null,
    };
    const res = editing
      ? await supabase.from('finance_recurring_rules').update(payload).eq('id', editing.id)
      : await supabase.from('finance_recurring_rules').insert(payload);
    setSaving(false);
    if (res.error) {
      setError('Não foi possível salvar a recorrência. Verifique os dados e tente novamente.');
      return;
    }
    setDialogOpen(false);
    setLoading(true);
    const ruleRes = await fetchForScope<FinanceRecurringRule>(contextIds, (ctx) =>
      supabase
        .from('finance_recurring_rules')
        .select('*')
        .eq('context_id', ctx)
        .order('next_occurrence_on')
    );
    setRules(ruleRes.rows);
    setLoading(false);
  }

  async function toggleActive(r: FinanceRecurringRule) {
    const res = await supabase
      .from('finance_recurring_rules')
      .update({ is_active: !r.is_active })
      .eq('id', r.id);
    if (!res.error) {
      setRules((prev) =>
        prev.map((x) => (x.id === r.id ? { ...x, is_active: !r.is_active } : x))
      );
    }
  }

  async function handleDelete() {
    if (!deleting) return;
    const res = await supabase
      .from('finance_recurring_rules')
      .delete()
      .eq('id', deleting.id);
    if (!res.error) {
      setRules((prev) => prev.filter((r) => r.id !== deleting.id));
    }
    setDeleting(null);
  }

  if (!user) return null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Recorrentes</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Receitas e despesas que se repetem, como aluguel e assinaturas.
          </p>
        </div>
        <Button onClick={openNew} className="gap-2">
          <Plus className="h-4 w-4" />
          Nova recorrência
        </Button>
      </div>

      {error && (
        <div className="rounded-xl border border-expense/30 bg-expense/5 px-4 py-3 text-sm text-expense">
          {error}
        </div>
      )}

      <div className="rounded-2xl border bg-card p-5 shadow-sm">
        <p className="text-sm text-muted-foreground">Resultado mensal estimado das recorrências ativas</p>
        <p
          className={cn(
            'mt-1 text-2xl font-bold tabular-nums',
            monthlyTotal >= 0 ? 'text-income' : 'text-expense'
          )}
        >
          {formatBRL(Math.round(monthlyTotal))}
        </p>
      </div>

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-16 animate-pulse rounded-2xl bg-secondary" />
          ))}
        </div>
      ) : rules.length === 0 ? (
        <div className="flex flex-col items-center rounded-2xl border border-dashed bg-card py-14 text-center">
          <Repeat className="h-10 w-10 text-muted-foreground/50" />
          <p className="mt-3 text-sm font-medium">Nenhuma recorrência cadastrada</p>
          <p className="mt-1 max-w-xs text-xs text-muted-foreground">
            Cadastre gastos fixos como aluguel, internet e assinaturas para acompanhar
            automaticamente.
          </p>
          <Button onClick={openNew} variant="outline" className="mt-4 gap-2">
            <Plus className="h-4 w-4" />
            Nova recorrência
          </Button>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border bg-card shadow-sm">
          <ul className="divide-y">
            {rules.map((r) => (
              <li
                key={r.id}
                className={cn(
                  'group flex flex-col gap-3 px-4 py-3 transition-colors hover:bg-secondary/40 sm:flex-row sm:items-center',
                  !r.is_active && 'opacity-55'
                )}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-medium">{r.description}</p>
                    <span
                      className={cn(
                        'rounded-full px-2 py-0.5 text-xs font-medium',
                        r.kind === 'income'
                          ? 'bg-income/10 text-income'
                          : 'bg-expense/10 text-expense'
                      )}
                    >
                      {r.kind === 'income' ? 'Receita' : 'Despesa'}
                    </span>
                    {!r.is_active && (
                      <span className="rounded-full bg-secondary px-2 py-0.5 text-xs text-muted-foreground">
                        Pausada
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {FREQUENCY_LABELS[r.frequency]} · próxima em{' '}
                    {formatDateBR(r.next_occurrence_on)} · {contextName(r.context_id)}
                  </p>
                </div>
                <span
                  className={cn(
                    'shrink-0 text-base font-semibold tabular-nums',
                    r.kind === 'income' ? 'text-income' : 'text-expense'
                  )}
                >
                  {r.kind === 'expense' ? '−' : '+'}
                  {formatBRL(r.amount_cents)}
                </span>
                <div className="flex shrink-0 gap-1">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    aria-label={r.is_active ? 'Pausar recorrência' : 'Reativar recorrência'}
                    onClick={() => toggleActive(r)}
                  >
                    <Power className={cn('h-4 w-4', r.is_active && 'text-income')} />
                  </Button>
                  <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => openEdit(r)}>
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-destructive"
                    onClick={() => setDeleting(r)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{editing ? 'Editar recorrência' : 'Nova recorrência'}</DialogTitle>
            <DialogDescription>
              Criada na perspectiva {contextName(contextId ?? '') || 'selecionada'}.
              Alterações não afetam lançamentos já registrados.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2">
              {(['income', 'expense'] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setForm((f) => ({ ...f, kind: k }))}
                  className={cn(
                    'rounded-lg border px-3 py-2 text-sm font-medium transition-colors',
                    form.kind === k
                      ? k === 'income'
                        ? 'border-income bg-income/10 text-income'
                        : 'border-expense bg-expense/10 text-expense'
                      : 'text-muted-foreground hover:bg-secondary'
                  )}
                >
                  {k === 'income' ? 'Receita' : 'Despesa'}
                </button>
              ))}
            </div>
            <div className="space-y-2">
              <Label>Descrição</Label>
              <Input
                value={form.description}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                placeholder="Ex.: Aluguel, Internet..."
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label>Valor (R$)</Label>
                <Input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={form.amount}
                  onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))}
                  placeholder="0,00"
                />
              </div>
              <div className="space-y-2">
                <Label>Periodicidade</Label>
                <Select
                  value={form.frequency}
                  onValueChange={(v) =>
                    setForm((f) => ({
                      ...f,
                      frequency: v as FinanceRecurringRule['frequency'],
                    }))
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="weekly">Semanal</SelectItem>
                    <SelectItem value="monthly">Mensal</SelectItem>
                    <SelectItem value="yearly">Anual</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-2">
              <Label>Início</Label>
              <Input
                type="date"
                value={form.starts_on}
                onChange={(e) => setForm((f) => ({ ...f, starts_on: e.target.value }))}
              />
            </div>
            <div className="space-y-2">
              <Label>Conta (opcional)</Label>
              <Select
                value={form.account_id}
                onValueChange={(v) => setForm((f) => ({ ...f, account_id: v }))}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Selecione" />
                </SelectTrigger>
                <SelectContent>
                  {accounts
                    .filter((a) => a.context_id === contextId || !contextId)
                    .map((a) => (
                      <SelectItem key={a.id} value={a.id}>
                        {a.name}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Categoria (opcional)</Label>
              <Select
                value={form.category_id}
                onValueChange={(v) => setForm((f) => ({ ...f, category_id: v }))}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Selecione" />
                </SelectTrigger>
                <SelectContent>
                  {categories
                    .filter((c) => c.context_id === contextId)
                    .filter((c) =>
                      form.kind === 'income'
                        ? c.category_type !== 'expense'
                        : c.category_type !== 'income'
                    )
                    .map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setDialogOpen(false)}>
                Cancelar
              </Button>
              <Button onClick={handleSave} disabled={saving}>
                {saving ? 'Salvando...' : 'Salvar'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir recorrência</AlertDialogTitle>
            <AlertDialogDescription>
              A recorrência será removida. Lançamentos já criados a partir dela
              permanecem no histórico.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={handleDelete}
            >
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

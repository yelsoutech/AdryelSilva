'use client';

import { useEffect, useMemo, useState } from 'react';
import { CalendarClock, Plus, Pencil, Trash2, CheckCircle2, XCircle } from 'lucide-react';
import { supabase } from '@/lib/supabase/client';
import { useAuth } from '@/lib/auth-context';
import { useFinanceScope, fetchForScope } from '@/lib/finance-scope';
import { formatBRL, formatDateBR, todayISO } from '@/lib/finance';
import type { FinanceCommitment, FinanceAccount, FinanceCategory } from '@/lib/finance';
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
  kind: 'payable' as FinanceCommitment['kind'],
  description: '',
  amount: '',
  due_on: todayISO(),
  account_id: '',
  category_id: '',
};

export default function CommitmentsPage() {
  const { user } = useAuth();
  const { contextIds, contexts, contextId } = useFinanceScope();
  const [commitments, setCommitments] = useState<FinanceCommitment[]>([]);
  const [accounts, setAccounts] = useState<FinanceAccount[]>([]);
  const [categories, setCategories] = useState<FinanceCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'pending' | 'settled'>('pending');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<FinanceCommitment | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<FinanceCommitment | null>(null);
  const [settling, setSettling] = useState<FinanceCommitment | null>(null);

  useEffect(() => {
    if (!user || contextIds.length === 0) return;
    let cancelled = false;
    setLoading(true);
    setError(null);

    (async () => {
      const comRes = await fetchForScope<FinanceCommitment>(contextIds, (ctx) =>
        supabase
          .from('finance_commitments')
          .select('*')
          .eq('context_id', ctx)
          .order('due_on', { ascending: true })
          .limit(300)
      );
      const accRes = await fetchForScope<FinanceAccount>(contextIds, (ctx) =>
        supabase.from('finance_accounts').select('*').eq('context_id', ctx)
      );
      const catRes = await fetchForScope<FinanceCategory>(contextIds, (ctx) =>
        supabase.from('finance_categories').select('*').eq('context_id', ctx)
      );
      if (cancelled) return;
      if (comRes.error || accRes.error || catRes.error) {
        setError(comRes.error || accRes.error || catRes.error);
      }
      setCommitments(comRes.rows);
      setAccounts(accRes.rows);
      setCategories(catRes.rows);
      setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [user, contextIds]);

  const today = todayISO();

  const visible = useMemo(
    () => commitments.filter((c) => c.status === statusFilter),
    [commitments, statusFilter]
  );

  const pendingTotal = commitments
    .filter((c) => c.status === 'pending')
    .reduce(
      (acc, c) => {
        if (c.kind === 'payable') acc.payables += c.amount_cents;
        else acc.receivables += c.amount_cents;
        return acc;
      },
      { payables: 0, receivables: 0 }
    );

  const contextName = (ctx: string) => contexts.find((c) => c.id === ctx)?.name ?? '';

  function openNew() {
    setEditing(null);
    setForm({ ...emptyForm, due_on: today });
    setDialogOpen(true);
  }

  function openEdit(c: FinanceCommitment) {
    setEditing(c);
    setForm({
      kind: c.kind,
      description: c.description,
      amount: (c.amount_cents / 100).toFixed(2),
      due_on: c.due_on,
      account_id: c.account_id ?? '',
      category_id: c.category_id ?? '',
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
      due_on: form.due_on,
      account_id: form.account_id || null,
      category_id: form.category_id || null,
    };
    const res = editing
      ? await supabase.from('finance_commitments').update(payload).eq('id', editing.id)
      : await supabase.from('finance_commitments').insert(payload);
    setSaving(false);
    if (res.error) {
      setError('Não foi possível salvar o compromisso. Verifique os dados e tente novamente.');
      return;
    }
    setDialogOpen(false);
    setLoading(true);
    const comRes = await fetchForScope<FinanceCommitment>(contextIds, (ctx) =>
      supabase
        .from('finance_commitments')
        .select('*')
        .eq('context_id', ctx)
        .order('due_on', { ascending: true })
        .limit(300)
    );
    setCommitments(comRes.rows);
    setLoading(false);
  }

  async function handleSettle() {
    if (!settling || !contextId) return;
    const kind = settling.kind === 'payable' ? 'expense' : 'income';
    const { data: tx, error: txError } = await supabase
      .from('finance_transactions')
      .insert({
        context_id: settling.context_id,
        account_id: settling.account_id ?? accounts[0]?.id,
        category_id: settling.category_id,
        kind,
        amount_cents: settling.amount_cents,
        description: settling.description,
        occurred_on: todayISO(),
        status: 'confirmed',
      })
      .select('id')
      .maybeSingle();
    if (txError || !tx) {
      setError('Não foi possível registrar o pagamento. Tente novamente.');
      setSettling(null);
      return;
    }
    const res = await supabase
      .from('finance_commitments')
      .update({ status: 'settled', settled_on: todayISO(), settlement_transaction_id: tx.id })
      .eq('id', settling.id);
    if (res.error) {
      setError('Não foi possível concluir o compromisso. Tente novamente.');
    } else {
      setCommitments((prev) =>
        prev.map((c) =>
          c.id === settling.id
            ? { ...c, status: 'settled' as const, settled_on: todayISO() }
            : c
        )
      );
    }
    setSettling(null);
  }

  async function handleCancel() {
    if (!settling) return;
    const res = await supabase
      .from('finance_commitments')
      .update({ status: 'cancelled' })
      .eq('id', settling.id);
    if (!res.error) {
      setCommitments((prev) => prev.filter((c) => c.id !== settling.id));
    }
    setSettling(null);
  }

  async function handleDelete() {
    if (!deleting) return;
    const res = await supabase
      .from('finance_commitments')
      .delete()
      .eq('id', deleting.id);
    if (!res.error) {
      setCommitments((prev) => prev.filter((c) => c.id !== deleting.id));
    }
    setDeleting(null);
  }

  if (!user) return null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Compromissos</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Contas a pagar e a receber, com controle de vencimentos.
          </p>
        </div>
        <Button onClick={openNew} className="gap-2">
          <Plus className="h-4 w-4" />
          Novo compromisso
        </Button>
      </div>

      {error && (
        <div className="rounded-xl border border-expense/30 bg-expense/5 px-4 py-3 text-sm text-expense">
          {error}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-2xl border bg-card p-5 shadow-sm">
          <p className="text-sm text-muted-foreground">Total a pagar (pendente)</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-expense">
            {formatBRL(pendingTotal.payables)}
          </p>
        </div>
        <div className="rounded-2xl border bg-card p-5 shadow-sm">
          <p className="text-sm text-muted-foreground">Total a receber (pendente)</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-income">
            {formatBRL(pendingTotal.receivables)}
          </p>
        </div>
      </div>

      <div className="flex gap-2">
        {(['pending', 'settled'] as const).map((s) => (
          <button
            key={s}
            onClick={() => setStatusFilter(s)}
            className={cn(
              'rounded-full px-4 py-1.5 text-sm font-medium transition-colors',
              statusFilter === s
                ? 'bg-primary text-primary-foreground'
                : 'bg-secondary text-muted-foreground hover:text-foreground'
            )}
          >
            {s === 'pending' ? 'Pendentes' : 'Concluídos'}
          </button>
        ))}
      </div>

      <div className="overflow-hidden rounded-2xl border bg-card shadow-sm">
        {loading ? (
          <div className="space-y-2 p-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-12 animate-pulse rounded-xl bg-secondary" />
            ))}
          </div>
        ) : visible.length === 0 ? (
          <div className="flex flex-col items-center py-14 text-center">
            <CalendarClock className="h-10 w-10 text-muted-foreground/50" />
            <p className="mt-3 text-sm font-medium">
              {statusFilter === 'pending'
                ? 'Nenhum compromisso pendente'
                : 'Nenhum compromisso concluído'}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Registre contas a pagar e a receber para não perder vencimentos.
            </p>
          </div>
        ) : (
          <ul className="divide-y">
            {visible.map((c) => {
              const isOverdue = c.status === 'pending' && c.due_on < today;
              const isToday = c.status === 'pending' && c.due_on === today;
              return (
                <li
                  key={c.id}
                  className="group flex flex-col gap-3 px-4 py-3 transition-colors hover:bg-secondary/40 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="truncate font-medium">{c.description}</p>
                      <span
                        className={cn(
                          'shrink-0 rounded-full px-2 py-0.5 text-xs font-medium',
                          c.kind === 'payable'
                            ? 'bg-expense/10 text-expense'
                            : 'bg-income/10 text-income'
                        )}
                      >
                        {c.kind === 'payable' ? 'A pagar' : 'A receber'}
                      </span>
                      {isOverdue && (
                        <span className="rounded-full bg-expense px-2 py-0.5 text-xs font-medium text-expense-foreground">
                          Vencido
                        </span>
                      )}
                      {isToday && (
                        <span className="rounded-full bg-pending px-2 py-0.5 text-xs font-medium text-pending-foreground">
                          Hoje
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Vence em {formatDateBR(c.due_on)} ·{' '}
                      {contextName(c.context_id)}
                      {c.account_id &&
                        ` · ${accounts.find((a) => a.id === c.account_id)?.name ?? ''}`}
                    </p>
                  </div>
                  <span
                    className={cn(
                      'shrink-0 text-base font-semibold tabular-nums',
                      c.kind === 'payable' ? 'text-expense' : 'text-income'
                    )}
                  >
                    {formatBRL(c.amount_cents)}
                  </span>
                  <div className="flex shrink-0 gap-1">
                    {c.status === 'pending' && (
                      <>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-income"
                          aria-label={c.kind === 'payable' ? 'Marcar como pago' : 'Marcar como recebido'}
                          onClick={() => setSettling(c)}
                        >
                          <CheckCircle2 className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-muted-foreground"
                          aria-label="Cancelar compromisso"
                          onClick={() => {
                            setSettling(c);
                          }}
                        >
                          <XCircle className="h-4 w-4" />
                        </Button>
                      </>
                    )}
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8"
                      onClick={() => openEdit(c)}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 text-destructive"
                      onClick={() => setDeleting(c)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{editing ? 'Editar compromisso' : 'Novo compromisso'}</DialogTitle>
            <DialogDescription>
              Criado na perspectiva {contextName(contextId ?? '') || 'selecionada'}.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2">
              {(['payable', 'receivable'] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setForm((f) => ({ ...f, kind: k }))}
                  className={cn(
                    'rounded-lg border px-3 py-2 text-sm font-medium transition-colors',
                    form.kind === k
                      ? k === 'payable'
                        ? 'border-expense bg-expense/10 text-expense'
                        : 'border-income bg-income/10 text-income'
                      : 'text-muted-foreground hover:bg-secondary'
                  )}
                >
                  {k === 'payable' ? 'A pagar' : 'A receber'}
                </button>
              ))}
            </div>
            <div className="space-y-2">
              <Label>Descrição</Label>
              <Input
                value={form.description}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                placeholder="Ex.: Aluguel, Nota fiscal cliente..."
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
                <Label>Vencimento</Label>
                <Input
                  type="date"
                  value={form.due_on}
                  onChange={(e) => setForm((f) => ({ ...f, due_on: e.target.value }))}
                />
              </div>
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

      <Dialog
        open={!!settling && settling?.status === 'pending'}
        onOpenChange={(o) => !o && setSettling(null)}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>
              {settling?.kind === 'payable' ? 'Dar baixa como pago' : 'Dar baixa como recebido'}
            </DialogTitle>
            <DialogDescription>
              {settling?.description} — {formatBRL(settling?.amount_cents ?? 0)}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <p className="text-sm text-muted-foreground">
              Ao confirmar, um lançamento confirmado será criado na conta vinculada
              e o compromisso será concluído.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={handleCancel}>
                Cancelar compromisso
              </Button>
              <Button onClick={handleSettle}>Confirmar</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir compromisso</AlertDialogTitle>
            <AlertDialogDescription>
              Esta ação não pode ser desfeita. O compromisso será removido
              definitivamente.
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

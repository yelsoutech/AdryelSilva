'use client';

import { useEffect, useMemo, useState } from 'react';
import { ArrowLeftRight, Plus, Pencil, Trash2, Search } from 'lucide-react';
import { supabase } from '@/lib/supabase/client';
import { useAuth } from '@/lib/auth-context';
import { useFinanceScope, fetchForScope } from '@/lib/finance-scope';
import {
  formatBRL,
  formatDateBR,
  todayISO,
} from '@/lib/finance';
import type {
  FinanceTransaction,
  FinanceAccount,
  FinanceCategory,
} from '@/lib/finance';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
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

type TxKind = FinanceTransaction['kind'];

const emptyForm = {
  kind: 'expense' as TxKind,
  description: '',
  amount: '',
  occurred_on: todayISO(),
  status: 'confirmed' as FinanceTransaction['status'],
  account_id: '',
  destination_account_id: '',
  category_id: '',
  notes: '',
};

export default function TransactionsPage() {
  const { user } = useAuth();
  const { contextIds, contexts, contextId } = useFinanceScope();
  const [transactions, setTransactions] = useState<FinanceTransaction[]>([]);
  const [accounts, setAccounts] = useState<FinanceAccount[]>([]);
  const [categories, setCategories] = useState<FinanceCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [kindFilter, setKindFilter] = useState<'all' | TxKind>('all');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<FinanceTransaction | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<FinanceTransaction | null>(null);

  useEffect(() => {
    if (!user || contextIds.length === 0) return;
    let cancelled = false;
    setLoading(true);
    setError(null);

    (async () => {
      const txRes = await fetchForScope<FinanceTransaction>(contextIds, (ctx) =>
        supabase
          .from('finance_transactions')
          .select('*')
          .eq('context_id', ctx)
          .order('occurred_on', { ascending: false })
          .limit(500)
      );
      const accRes = await fetchForScope<FinanceAccount>(contextIds, (ctx) =>
        supabase.from('finance_accounts').select('*').eq('context_id', ctx)
      );
      const catRes = await fetchForScope<FinanceCategory>(contextIds, (ctx) =>
        supabase.from('finance_categories').select('*').eq('context_id', ctx)
      );
      if (cancelled) return;
      if (txRes.error || accRes.error || catRes.error) {
        setError(txRes.error || accRes.error || catRes.error);
      }
      setTransactions(txRes.rows);
      setAccounts(accRes.rows);
      setCategories(catRes.rows);
      setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [user, contextIds]);

  const contextName = (ctx: string) =>
    contexts.find((c) => c.id === ctx)?.name ?? '';

  const accountName = (id: string | null) =>
    accounts.find((a) => a.id === id)?.name ?? '—';

  const filtered = useMemo(() => {
    return transactions.filter((t) => {
      if (kindFilter !== 'all' && t.kind !== kindFilter) return false;
      if (query && !t.description.toLowerCase().includes(query.toLowerCase())) return false;
      return true;
    });
  }, [transactions, kindFilter, query]);

  function openNew() {
    setEditing(null);
    setForm({
      ...emptyForm,
      account_id: accounts[0]?.id ?? '',
    });
    setDialogOpen(true);
  }

  function openEdit(tx: FinanceTransaction) {
    setEditing(tx);
    setForm({
      kind: tx.kind,
      description: tx.description,
      amount: (tx.amount_cents / 100).toFixed(2),
      occurred_on: tx.occurred_on,
      status: tx.status,
      account_id: tx.account_id,
      destination_account_id: tx.destination_account_id ?? '',
      category_id: tx.category_id ?? '',
      notes: tx.notes ?? '',
    });
    setDialogOpen(true);
  }

  async function handleSave() {
    if (!contextId) {
      setError('Selecione uma perspectiva (Pessoal ou Profissional) para lançar.');
      return;
    }
    if (!form.description.trim() || !form.account_id || !form.amount) return;
    setSaving(true);
    const amountCents = Math.round(parseFloat(form.amount.replace(',', '.')) * 100);
    const payload = {
      context_id: contextId,
      account_id: form.account_id,
      destination_account_id:
        form.kind === 'transfer' && form.destination_account_id
          ? form.destination_account_id
          : null,
      category_id: form.kind !== 'transfer' && form.category_id ? form.category_id : null,
      kind: form.kind,
      amount_cents: amountCents,
      description: form.description.trim(),
      occurred_on: form.occurred_on,
      status: form.status,
      notes: form.notes.trim() || null,
    };

    const res = editing
      ? await supabase.from('finance_transactions').update(payload).eq('id', editing.id)
      : await supabase.from('finance_transactions').insert(payload);

    setSaving(false);
    if (res.error) {
      setError('Não foi possível salvar o lançamento. Verifique os dados e tente novamente.');
      return;
    }
    setDialogOpen(false);
    setLoading(true);
    const txRes = await fetchForScope<FinanceTransaction>(contextIds, (ctx) =>
      supabase
        .from('finance_transactions')
        .select('*')
        .eq('context_id', ctx)
        .order('occurred_on', { ascending: false })
        .limit(500)
    );
    setTransactions(txRes.rows);
    setLoading(false);
  }

  async function handleDelete() {
    if (!deleting) return;
    const res = await supabase
      .from('finance_transactions')
      .delete()
      .eq('id', deleting.id);
    if (!res.error) {
      setTransactions((prev) => prev.filter((t) => t.id !== deleting.id));
    }
    setDeleting(null);
  }

  const kindLabel: Record<TxKind, string> = {
    income: 'Receita',
    expense: 'Despesa',
    transfer: 'Transferência',
  };

  const relevantCategories = categories.filter((c) =>
    form.kind === 'income'
      ? c.category_type !== 'expense'
      : form.kind === 'expense'
        ? c.category_type !== 'income'
        : false
  );

  if (!user) return null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Lançamentos</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Receitas, despesas e transferências entre contas.
          </p>
        </div>
        <Button onClick={openNew} className="gap-2">
          <Plus className="h-4 w-4" />
          Novo lançamento
        </Button>
      </div>

      {error && (
        <div className="rounded-xl border border-expense/30 bg-expense/5 px-4 py-3 text-sm text-expense">
          {error}
        </div>
      )}

      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Buscar por descrição..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="pl-9"
          />
        </div>
        <Select
          value={kindFilter}
          onValueChange={(v) => setKindFilter(v as typeof kindFilter)}
        >
          <SelectTrigger className="w-full sm:w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos os tipos</SelectItem>
            <SelectItem value="income">Receitas</SelectItem>
            <SelectItem value="expense">Despesas</SelectItem>
            <SelectItem value="transfer">Transferências</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="overflow-hidden rounded-2xl border bg-card shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-secondary/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th className="px-4 py-3 font-medium">Data</th>
                <th className="px-4 py-3 font-medium">Descrição</th>
                <th className="hidden px-4 py-3 font-medium md:table-cell">Conta</th>
                <th className="hidden px-4 py-3 font-medium lg:table-cell">Categoria</th>
                <th className="px-4 py-3 font-medium">Tipo</th>
                <th className="px-4 py-3 text-right font-medium">Valor</th>
                <th className="px-4 py-3 text-right font-medium">Ações</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                [1, 2, 3].map((i) => (
                  <tr key={i} className="border-b">
                    <td colSpan={7} className="px-4 py-3">
                      <div className="h-6 animate-pulse rounded bg-secondary" />
                    </td>
                  </tr>
                ))
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center">
                    <ArrowLeftRight className="mx-auto h-8 w-8 text-muted-foreground/50" />
                    <p className="mt-2 text-sm font-medium">Nenhum lançamento encontrado</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Crie seu primeiro lançamento com o botão acima.
                    </p>
                  </td>
                </tr>
              ) : (
                filtered.map((t) => (
                  <tr
                    key={t.id}
                    className="border-b transition-colors last:border-0 hover:bg-secondary/40"
                  >
                    <td className="whitespace-nowrap px-4 py-3 tabular-nums">
                      {formatDateBR(t.occurred_on)}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium">{t.description}</p>
                      {t.status === 'planned' && (
                        <span className="text-xs text-pending">Planejado</span>
                      )}
                    </td>
                    <td className="hidden px-4 py-3 md:table-cell">
                      {accountName(t.account_id)}
                      {t.destination_account_id && (
                        <span className="text-muted-foreground">
                          {' '}
                          → {accountName(t.destination_account_id)}
                        </span>
                      )}
                    </td>
                    <td className="hidden px-4 py-3 lg:table-cell">
                      {categories.find((c) => c.id === t.category_id)?.name ?? '—'}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={cn(
                          'inline-flex rounded-full px-2 py-0.5 text-xs font-medium',
                          t.kind === 'income' && 'bg-income/10 text-income',
                          t.kind === 'expense' && 'bg-expense/10 text-expense',
                          t.kind === 'transfer' && 'bg-primary/10 text-primary'
                        )}
                      >
                        {kindLabel[t.kind]}
                      </span>
                    </td>
                    <td
                      className={cn(
                        'whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums',
                        t.kind === 'income' && 'text-income',
                        t.kind === 'expense' && 'text-expense'
                      )}
                    >
                      {t.kind === 'expense' ? '−' : t.kind === 'income' ? '+' : ''}
                      {formatBRL(t.amount_cents)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8"
                          onClick={() => openEdit(t)}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-destructive"
                          onClick={() => setDeleting(t)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing ? 'Editar lançamento' : 'Novo lançamento'}</DialogTitle>
            <DialogDescription>
              Registrado na perspectiva {contextName(contextId ?? '') || 'selecionada'}.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-2">
              {(['income', 'expense', 'transfer'] as TxKind[]).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setForm((f) => ({ ...f, kind: k }))}
                  className={cn(
                    'rounded-lg border px-3 py-2 text-sm font-medium transition-colors',
                    form.kind === k
                      ? 'border-primary bg-primary/10 text-primary'
                      : 'text-muted-foreground hover:bg-secondary'
                  )}
                >
                  {kindLabel[k]}
                </button>
              ))}
            </div>

            <div className="space-y-2">
              <Label>Descrição</Label>
              <Input
                value={form.description}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                placeholder="Ex.: Supermercado, Salário..."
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
                <Label>Data</Label>
                <Input
                  type="date"
                  value={form.occurred_on}
                  onChange={(e) => setForm((f) => ({ ...f, occurred_on: e.target.value }))}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label>{form.kind === 'transfer' ? 'Da conta' : 'Conta'}</Label>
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
              {form.kind === 'transfer' && (
                <div className="space-y-2">
                  <Label>Para a conta</Label>
                  <Select
                    value={form.destination_account_id}
                    onValueChange={(v) =>
                      setForm((f) => ({ ...f, destination_account_id: v }))
                    }
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Selecione" />
                    </SelectTrigger>
                    <SelectContent>
                      {accounts
                        .filter(
                          (a) =>
                            a.context_id === contextId &&
                            a.id !== form.account_id
                        )
                        .map((a) => (
                          <SelectItem key={a.id} value={a.id}>
                            {a.name}
                          </SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>

            {form.kind !== 'transfer' && (
              <div className="space-y-2">
                <Label>Categoria</Label>
                <Select
                  value={form.category_id}
                  onValueChange={(v) => setForm((f) => ({ ...f, category_id: v }))}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Selecione (opcional)" />
                  </SelectTrigger>
                  <SelectContent>
                    {relevantCategories.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="space-y-2">
              <Label>Situação</Label>
              <Select
                value={form.status}
                onValueChange={(v) =>
                  setForm((f) => ({ ...f, status: v as FinanceTransaction['status'] }))
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="confirmed">Confirmado</SelectItem>
                  <SelectItem value="planned">Planejado</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>Observações</Label>
              <Textarea
                rows={2}
                value={form.notes}
                onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                placeholder="Anotações opcionais"
              />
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
            <AlertDialogTitle>Excluir lançamento</AlertDialogTitle>
            <AlertDialogDescription>
              Esta ação não pode ser desfeita. O lançamento será removido
              definitivamente e os saldos das contas serão recalculados.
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

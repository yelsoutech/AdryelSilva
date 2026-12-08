'use client';

import { useEffect, useMemo, useState } from 'react';
import { Wallet, Plus, Pencil, Trash2, CreditCard, Landmark } from 'lucide-react';
import { supabase } from '@/lib/supabase/client';
import { useAuth } from '@/lib/auth-context';
import { useFinanceScope, fetchForScope } from '@/lib/finance-scope';
import { formatBRL, ACCOUNT_TYPE_LABELS } from '@/lib/finance';
import type { FinanceAccount, FinanceTransaction } from '@/lib/finance';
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
  name: '',
  account_type: 'bank' as FinanceAccount['account_type'],
  opening_balance: '',
  credit_limit: '',
  closing_day: '',
  due_day: '',
  color: '#1d4ed8',
};

const colorOptions = ['#1d4ed8', '#047857', '#b45309', '#be123c', '#0e7490', '#4338ca', '#525252'];

export default function AccountsPage() {
  const { user } = useAuth();
  const { contextIds, contexts, contextId } = useFinanceScope();
  const [accounts, setAccounts] = useState<FinanceAccount[]>([]);
  const [transactions, setTransactions] = useState<FinanceTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<FinanceAccount | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<FinanceAccount | null>(null);

  useEffect(() => {
    if (!user || contextIds.length === 0) return;
    let cancelled = false;
    setLoading(true);
    setError(null);

    (async () => {
      const accRes = await fetchForScope<FinanceAccount>(contextIds, (ctx) =>
        supabase.from('finance_accounts').select('*').eq('context_id', ctx).order('name')
      );
      const txRes = await fetchForScope<FinanceTransaction>(contextIds, (ctx) =>
        supabase
          .from('finance_transactions')
          .select('*')
          .eq('context_id', ctx)
          .eq('status', 'confirmed')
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
  }, [user, contextIds]);

  const computed = useMemo(() => {
    const map = new Map<string, { balance: number; used: number }>();
    for (const acc of accounts) {
      map.set(acc.id, {
        balance: acc.account_type === 'card' ? 0 : acc.opening_balance_cents,
        used: 0,
      });
    }
    for (const tx of transactions) {
      if (tx.kind === 'income') {
        map.set(tx.account_id, {
          ...(map.get(tx.account_id) ?? { balance: 0, used: 0 }),
          balance: (map.get(tx.account_id)?.balance ?? 0) + tx.amount_cents,
        });
      } else if (tx.kind === 'expense') {
        const cur = map.get(tx.account_id) ?? { balance: 0, used: 0 };
        map.set(tx.account_id, {
          balance: cur.balance - tx.amount_cents,
          used: cur.used + tx.amount_cents,
        });
      } else {
        const from = map.get(tx.account_id) ?? { balance: 0, used: 0 };
        map.set(tx.account_id, { ...from, balance: from.balance - tx.amount_cents });
        if (tx.destination_account_id) {
          const to = map.get(tx.destination_account_id) ?? { balance: 0, used: 0 };
          map.set(tx.destination_account_id, {
            ...to,
            balance: to.balance + tx.amount_cents,
          });
        }
      }
    }
    return map;
  }, [accounts, transactions]);

  const totalBalance = accounts
    .filter((a) => a.is_active && a.account_type !== 'card')
    .reduce((sum, a) => sum + (computed.get(a.id)?.balance ?? 0), 0);

  const contextName = (ctx: string) => contexts.find((c) => c.id === ctx)?.name ?? '';

  function openNew() {
    setEditing(null);
    setForm(emptyForm);
    setDialogOpen(true);
  }

  function openEdit(acc: FinanceAccount) {
    setEditing(acc);
    setForm({
      name: acc.name,
      account_type: acc.account_type,
      opening_balance: (acc.opening_balance_cents / 100).toFixed(2),
      credit_limit: acc.credit_limit_cents ? (acc.credit_limit_cents / 100).toFixed(2) : '',
      closing_day: acc.closing_day ? String(acc.closing_day) : '',
      due_day: acc.due_day ? String(acc.due_day) : '',
      color: acc.color,
    });
    setDialogOpen(true);
  }

  async function handleSave() {
    if (!contextId || !form.name.trim()) return;
    setSaving(true);
    const toCents = (v: string) =>
      v ? Math.round(parseFloat(v.replace(',', '.')) * 100) : null;
    const payload = {
      context_id: contextId,
      name: form.name.trim(),
      account_type: form.account_type,
      opening_balance_cents: toCents(form.opening_balance) ?? 0,
      credit_limit_cents:
        form.account_type === 'card' ? toCents(form.credit_limit) : null,
      closing_day:
        form.account_type === 'card' && form.closing_day
          ? Number(form.closing_day)
          : null,
      due_day:
        form.account_type === 'card' && form.due_day ? Number(form.due_day) : null,
      color: form.color,
    };

    const res = editing
      ? await supabase.from('finance_accounts').update(payload).eq('id', editing.id)
      : await supabase.from('finance_accounts').insert(payload);

    setSaving(false);
    if (res.error) {
      setError('Não foi possível salvar a conta. Verifique os dados e tente novamente.');
      return;
    }
    setDialogOpen(false);
    setLoading(true);
    const accRes = await fetchForScope<FinanceAccount>(contextIds, (ctx) =>
      supabase.from('finance_accounts').select('*').eq('context_id', ctx).order('name')
    );
    setAccounts(accRes.rows);
    setLoading(false);
  }

  async function handleDelete() {
    if (!deleting) return;
    const { count } = await supabase
      .from('finance_transactions')
      .select('id', { count: 'exact', head: true })
      .eq('account_id', deleting.id);
    if (count && count > 0) {
      // Keep history intact: deactivate instead of removing.
      const res = await supabase
        .from('finance_accounts')
        .update({ is_active: false })
        .eq('id', deleting.id);
      if (!res.error) {
        setAccounts((prev) =>
          prev.map((a) => (a.id === deleting.id ? { ...a, is_active: false } : a))
        );
      }
    } else {
      const res = await supabase
        .from('finance_accounts')
        .delete()
        .eq('id', deleting.id);
      if (!res.error) {
        setAccounts((prev) => prev.filter((a) => a.id !== deleting.id));
      }
    }
    setDeleting(null);
  }

  if (!user) return null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Contas</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Saldos das suas contas bancárias, espécie, poupança e cartões.
          </p>
        </div>
        <Button onClick={openNew} className="gap-2">
          <Plus className="h-4 w-4" />
          Nova conta
        </Button>
      </div>

      {error && (
        <div className="rounded-xl border border-expense/30 bg-expense/5 px-4 py-3 text-sm text-expense">
          {error}
        </div>
      )}

      <div className="rounded-2xl border bg-card p-5 shadow-sm">
        <p className="text-sm text-muted-foreground">Total em contas</p>
        <p className="mt-1 text-3xl font-bold tabular-nums tracking-tight text-primary">
          {formatBRL(totalBalance)}
        </p>
      </div>

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-40 animate-pulse rounded-2xl bg-secondary" />
          ))}
        </div>
      ) : accounts.length === 0 ? (
        <div className="flex flex-col items-center rounded-2xl border border-dashed bg-card py-14 text-center">
          <Wallet className="h-10 w-10 text-muted-foreground/50" />
          <p className="mt-3 text-sm font-medium">Nenhuma conta cadastrada</p>
          <p className="mt-1 max-w-xs text-xs text-muted-foreground">
            Adicione sua primeira conta para acompanhar saldos e cartões de crédito.
          </p>
          <Button onClick={openNew} variant="outline" className="mt-4 gap-2">
            <Plus className="h-4 w-4" />
            Nova conta
          </Button>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {accounts.map((acc) => {
            const calc = computed.get(acc.id) ?? { balance: 0, used: 0 };
            const isCard = acc.account_type === 'card';
            const limit = acc.credit_limit_cents ?? 0;
            const available = limit - calc.used;
            const usage = limit > 0 ? Math.min(100, (calc.used / limit) * 100) : 0;
            return (
              <div
                key={acc.id}
                className={cn(
                  'group relative overflow-hidden rounded-2xl border bg-card p-5 shadow-sm transition-shadow hover:shadow-md',
                  !acc.is_active && 'opacity-55'
                )}
              >
                <div
                  className="absolute inset-x-0 top-0 h-1"
                  style={{ backgroundColor: acc.color }}
                />
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    <span
                      className="flex h-10 w-10 items-center justify-center rounded-xl"
                      style={{ backgroundColor: `${acc.color}1a`, color: acc.color }}
                    >
                      {isCard ? (
                        <CreditCard className="h-5 w-5" />
                      ) : (
                        <Landmark className="h-5 w-5" />
                      )}
                    </span>
                    <div>
                      <p className="font-semibold leading-tight">{acc.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {ACCOUNT_TYPE_LABELS[acc.account_type]} · {contextName(acc.context_id)}
                      </p>
                    </div>
                  </div>
                  <div className="flex gap-1 opacity-0 transition-opacity group-hover:opacity-100">
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8"
                      onClick={() => openEdit(acc)}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 text-destructive"
                      onClick={() => setDeleting(acc)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>

                {isCard ? (
                  <div className="mt-4">
                    <div className="flex items-baseline justify-between">
                      <p className="text-sm text-muted-foreground">Disponível</p>
                      <p
                        className={cn(
                          'text-xl font-bold tabular-nums',
                          available < 0 && 'text-expense'
                        )}
                      >
                        {formatBRL(available)}
                      </p>
                    </div>
                    <div className="mt-2 h-2 overflow-hidden rounded-full bg-secondary">
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${usage}%`, backgroundColor: acc.color }}
                      />
                    </div>
                    <div className="mt-1.5 flex justify-between text-xs text-muted-foreground">
                      <span>Usado: {formatBRL(calc.used)}</span>
                      <span>Limite: {formatBRL(limit)}</span>
                    </div>
                    {acc.closing_day && acc.due_day && (
                      <p className="mt-2 text-xs text-muted-foreground">
                        Fecha dia {acc.closing_day} · vence dia {acc.due_day}
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="mt-4">
                    <p className="text-sm text-muted-foreground">Saldo atual</p>
                    <p
                      className={cn(
                        'text-xl font-bold tabular-nums',
                        calc.balance < 0 && 'text-expense'
                      )}
                    >
                      {formatBRL(calc.balance)}
                    </p>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{editing ? 'Editar conta' : 'Nova conta'}</DialogTitle>
            <DialogDescription>
              A conta será criada na perspectiva {contextName(contextId ?? '') || 'selecionada'}.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Nome</Label>
              <Input
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="Ex.: Banco principal, Carteira..."
              />
            </div>
            <div className="space-y-2">
              <Label>Tipo</Label>
              <Select
                value={form.account_type}
                onValueChange={(v) =>
                  setForm((f) => ({
                    ...f,
                    account_type: v as FinanceAccount['account_type'],
                  }))
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(ACCOUNT_TYPE_LABELS) as FinanceAccount['account_type'][]).map(
                    (t) => (
                      <SelectItem key={t} value={t}>
                        {ACCOUNT_TYPE_LABELS[t]}
                      </SelectItem>
                    )
                  )}
                </SelectContent>
              </Select>
            </div>
            {form.account_type === 'card' ? (
              <>
                <div className="space-y-2">
                  <Label>Limite total (R$)</Label>
                  <Input
                    type="number"
                    step="0.01"
                    value={form.credit_limit}
                    onChange={(e) => setForm((f) => ({ ...f, credit_limit: e.target.value }))}
                    placeholder="0,00"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-2">
                    <Label>Dia de fechamento</Label>
                    <Input
                      type="number"
                      min="1"
                      max="31"
                      value={form.closing_day}
                      onChange={(e) => setForm((f) => ({ ...f, closing_day: e.target.value }))}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Dia de vencimento</Label>
                    <Input
                      type="number"
                      min="1"
                      max="31"
                      value={form.due_day}
                      onChange={(e) => setForm((f) => ({ ...f, due_day: e.target.value }))}
                    />
                  </div>
                </div>
              </>
            ) : (
              <div className="space-y-2">
                <Label>Saldo inicial (R$)</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={form.opening_balance}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, opening_balance: e.target.value }))
                  }
                  placeholder="0,00"
                />
              </div>
            )}
            <div className="space-y-2">
              <Label>Cor</Label>
              <div className="flex gap-2">
                {colorOptions.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={`Cor ${c}`}
                    onClick={() => setForm((f) => ({ ...f, color: c }))}
                    className={cn(
                      'h-8 w-8 rounded-full transition-transform',
                      form.color === c && 'ring-2 ring-primary ring-offset-2 ring-offset-background'
                    )}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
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
            <AlertDialogTitle>Remover conta</AlertDialogTitle>
            <AlertDialogDescription>
              A conta será removida. Se houver lançamentos vinculados, ela será
              apenas desativada para preservar o histórico.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={handleDelete}
            >
              Remover
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

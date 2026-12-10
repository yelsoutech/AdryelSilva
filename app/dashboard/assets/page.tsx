'use client';

import { useEffect, useMemo, useState } from 'react';
import { Gem, Plus, Pencil, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase/client';
import { useAuth } from '@/lib/auth-context';
import { useFinanceScope, fetchForScope } from '@/lib/finance-scope';
import { formatBRL, ASSET_TYPE_LABELS, todayISO } from '@/lib/finance';
import type { FinanceAsset, FinanceAccount, FinanceTransaction } from '@/lib/finance';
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

const emptyForm = {
  name: '',
  asset_type: 'other' as FinanceAsset['asset_type'],
  value: '',
  notes: '',
};

const ASSET_COLORS: Record<string, string> = {
  investment: 'hsl(var(--chart-2))',
  property: 'hsl(var(--chart-1))',
  vehicle: 'hsl(var(--chart-4))',
  equipment: 'hsl(var(--chart-5))',
  other: 'hsl(var(--chart-3))',
};

export default function AssetsPage() {
  const { user } = useAuth();
  const { contextIds, contexts, contextId } = useFinanceScope();
  const [assets, setAssets] = useState<FinanceAsset[]>([]);
  const [accounts, setAccounts] = useState<FinanceAccount[]>([]);
  const [transactions, setTransactions] = useState<FinanceTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<FinanceAsset | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<FinanceAsset | null>(null);

  useEffect(() => {
    if (!user || contextIds.length === 0) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    (async () => {
      const assetRes = await fetchForScope<FinanceAsset>(contextIds, (ctx) =>
        supabase.from('finance_assets').select('*').eq('context_id', ctx).order('name')
      );
      const accRes = await fetchForScope<FinanceAccount>(contextIds, (ctx) =>
        supabase.from('finance_accounts').select('*').eq('context_id', ctx)
      );
      const txRes = await fetchForScope<FinanceTransaction>(contextIds, (ctx) =>
        supabase
          .from('finance_transactions')
          .select('*')
          .eq('context_id', ctx)
          .eq('status', 'confirmed')
          .order('occurred_on', { ascending: false })
          .limit(500)
      );
      if (cancelled) return;
      if (assetRes.error || accRes.error || txRes.error) {
        setError('Não foi possível carregar o patrimônio. Tente atualizar a página.');
      }
      setAssets(assetRes.rows);
      setAccounts(accRes.rows);
      setTransactions(txRes.rows);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [user, contextIds]);

  const accountBalances = useMemo(() => {
    const byId = new Map<string, number>();
    for (const acc of accounts) {
      if (!acc.is_active || acc.account_type === 'card') continue;
      byId.set(acc.id, acc.opening_balance_cents);
    }
    for (const tx of transactions) {
      if (tx.kind === 'income') byId.set(tx.account_id, (byId.get(tx.account_id) ?? 0) + tx.amount_cents);
      else if (tx.kind === 'expense') byId.set(tx.account_id, (byId.get(tx.account_id) ?? 0) - tx.amount_cents);
      else {
        byId.set(tx.account_id, (byId.get(tx.account_id) ?? 0) - tx.amount_cents);
        if (tx.destination_account_id) {
          byId.set(tx.destination_account_id, (byId.get(tx.destination_account_id) ?? 0) + tx.amount_cents);
        }
      }
    }
    return byId;
  }, [accounts, transactions]);

  const cashTotal = [...accountBalances.values()].reduce((a, b) => a + b, 0);
  const assetsTotal = assets
    .filter((a) => a.is_active)
    .reduce((a, b) => a + b.current_value_cents, 0);
  const netWorth = cashTotal + assetsTotal;

  const byType = useMemo(() => {
    const map = new Map<string, number>();
    for (const a of assets.filter((x) => x.is_active)) {
      map.set(a.asset_type, (map.get(a.asset_type) ?? 0) + a.current_value_cents);
    }
    return [...map.entries()].sort((x, y) => y[1] - x[1]);
  }, [assets]);

  const contextName = (ctx: string) => contexts.find((c) => c.id === ctx)?.name ?? '—';

  function openNew() {
    setEditing(null);
    setForm(emptyForm);
    setDialogOpen(true);
  }

  function openEdit(a: FinanceAsset) {
    setEditing(a);
    setForm({
      name: a.name,
      asset_type: a.asset_type,
      value: (a.current_value_cents / 100).toFixed(2),
      notes: a.notes ?? '',
    });
    setDialogOpen(true);
  }

  async function handleSave() {
    if (!contextId || !form.name.trim() || !form.value) return;
    setSaving(true);
    const payload = {
      context_id: contextId,
      name: form.name.trim(),
      asset_type: form.asset_type,
      current_value_cents: Math.round(parseFloat(form.value.replace(',', '.')) * 100),
      notes: form.notes.trim() || null,
    };
    const res = editing
      ? await supabase.from('finance_assets').update(payload).eq('id', editing.id)
      : await supabase.from('finance_assets').insert(payload);
    setSaving(false);
    if (res.error) {
      setError('Não foi possível salvar o item. Verifique os dados e tente novamente.');
      return;
    }
    setDialogOpen(false);
    setLoading(true);
    const assetRes = await fetchForScope<FinanceAsset>(contextIds, (ctx) =>
      supabase.from('finance_assets').select('*').eq('context_id', ctx).order('name')
    );
    setAssets(assetRes.rows);
    setLoading(false);
  }

  async function handleDelete() {
    if (!deleting) return;
    const res = await supabase.from('finance_assets').delete().eq('id', deleting.id);
    if (!res.error) setAssets((prev) => prev.filter((a) => a.id !== deleting.id));
    setDeleting(null);
  }

  if (!user) return null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Patrimônio</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Saldos em contas e bens declarados, por contexto.
          </p>
        </div>
        <Button onClick={openNew} className="gap-2">
          <Plus className="h-4 w-4" />
          Novo item
        </Button>
      </div>

      {error && (
        <div className="rounded-xl border border-expense/30 bg-expense/5 px-4 py-3 text-sm text-expense">
          {error}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border bg-card p-5 shadow-sm">
          <p className="text-sm text-muted-foreground">Saldo em contas</p>
          <p className="mt-1 text-2xl font-bold tabular-nums">{formatBRL(cashTotal)}</p>
        </div>
        <div className="rounded-2xl border bg-card p-5 shadow-sm">
          <p className="text-sm text-muted-foreground">Bens e investimentos</p>
          <p className="mt-1 text-2xl font-bold tabular-nums">{formatBRL(assetsTotal)}</p>
        </div>
        <div className="rounded-2xl border bg-card p-5 shadow-sm">
          <p className="text-sm text-muted-foreground">Patrimônio líquido</p>
          <p className={cn('mt-1 text-2xl font-bold tabular-nums', netWorth >= 0 ? 'text-income' : 'text-expense')}>
            {formatBRL(netWorth)}
          </p>
        </div>
      </div>

      {byType.length > 0 && (
        <div className="rounded-2xl border bg-card p-5 shadow-sm">
          <h3 className="text-base font-semibold">Distribuição dos bens</h3>
          <div className="mt-3 space-y-2">
            {byType.map(([type, cents]) => {
              const pct = assetsTotal > 0 ? (cents / assetsTotal) * 100 : 0;
              return (
                <div key={type}>
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium">{ASSET_TYPE_LABELS[type as FinanceAsset['asset_type']] ?? type}</span>
                    <span className="tabular-nums text-muted-foreground">{formatBRL(cents)} · {pct.toFixed(0)}%</span>
                  </div>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-secondary">
                    <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: ASSET_COLORS[type] }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-16 animate-pulse rounded-2xl bg-secondary" />
          ))}
        </div>
      ) : assets.length === 0 ? (
        <div className="flex flex-col items-center rounded-2xl border border-dashed bg-card py-14 text-center">
          <Gem className="h-10 w-10 text-muted-foreground/50" />
          <p className="mt-3 text-sm font-medium">Nenhum bem declarado</p>
          <p className="mt-1 max-w-xs text-xs text-muted-foreground">
            Registre imóveis, veículos e investimentos para acompanhar seu patrimônio total.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border bg-card shadow-sm">
          <ul className="divide-y">
            {assets.map((a) => (
              <li key={a.id} className={cn('group flex items-center justify-between px-4 py-3 transition-colors hover:bg-secondary/40', !a.is_active && 'opacity-55')}>
                <div className="min-w-0">
                  <p className="truncate font-medium">{a.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {ASSET_TYPE_LABELS[a.asset_type]} · {contextName(a.context_id)}
                    {a.notes ? ` · ${a.notes}` : ''}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="font-semibold tabular-nums">{formatBRL(a.current_value_cents)}</span>
                  <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => openEdit(a)} aria-label="Editar item">
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={() => setDeleting(a)} aria-label="Excluir item">
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editing ? 'Editar item do patrimônio' : 'Novo item do patrimônio'}</DialogTitle>
            <DialogDescription>Registrado no contexto ativo.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="asset-name">Nome</Label>
              <Input id="asset-name" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="Ex.: Apartamento, carro, Tesouro Direto" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label>Tipo</Label>
                <Select value={form.asset_type} onValueChange={(v) => setForm((f) => ({ ...f, asset_type: v as FinanceAsset['asset_type'] }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(ASSET_TYPE_LABELS).map(([k, label]) => (
                      <SelectItem key={k} value={k}>{label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="asset-value">Valor atual (R$)</Label>
                <Input id="asset-value" inputMode="decimal" value={form.value} onChange={(e) => setForm((f) => ({ ...f, value: e.target.value }))} placeholder="0,00" />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="asset-notes">Observações</Label>
              <Input id="asset-notes" value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} placeholder="Opcional" />
            </div>
            <Button onClick={handleSave} disabled={saving || !form.name.trim() || !form.value} className="w-full">
              Salvar
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir item?</AlertDialogTitle>
            <AlertDialogDescription>O item deixará de compor seu patrimônio.</AlertDialogDescription>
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

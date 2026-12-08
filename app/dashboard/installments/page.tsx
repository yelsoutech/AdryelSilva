'use client';

import { useEffect, useState } from 'react';
import { Layers, Plus, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase/client';
import { useAuth } from '@/lib/auth-context';
import { useFinanceScope, fetchForScope } from '@/lib/finance-scope';
import { formatBRL, formatDateBR } from '@/lib/finance';
import type { FinanceInstallmentGroup, FinanceAccount } from '@/lib/finance';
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
  description: '',
  total_amount: '',
  total_installments: '',
  first_due_on: '',
  account_id: '',
};

function addMonths(iso: string, months: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(y, m - 1 + months, 1);
  const lastDay = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  date.setDate(Math.min(d, lastDay));
  const yy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export default function InstallmentsPage() {
  const { user } = useAuth();
  const { contextIds, contexts, contextId } = useFinanceScope();
  const [groups, setGroups] = useState<FinanceInstallmentGroup[]>([]);
  const [accounts, setAccounts] = useState<FinanceAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<FinanceInstallmentGroup | null>(null);

  useEffect(() => {
    if (!user || contextIds.length === 0) return;
    let cancelled = false;
    setLoading(true);
    setError(null);

    (async () => {
      const grpRes = await fetchForScope<FinanceInstallmentGroup>(contextIds, (ctx) =>
        supabase
          .from('finance_installments')
          .select('*')
          .eq('context_id', ctx)
          .order('first_due_on', { ascending: false })
      );
      const accRes = await fetchForScope<FinanceAccount>(contextIds, (ctx) =>
        supabase.from('finance_accounts').select('*').eq('context_id', ctx)
      );
      if (cancelled) return;
      if (grpRes.error || accRes.error) setError(grpRes.error || accRes.error);
      setGroups(grpRes.rows);
      setAccounts(accRes.rows);
      setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [user, contextIds]);

  const contextName = (ctx: string) => contexts.find((c) => c.id === ctx)?.name ?? '';

  const totalAmount = form.total_amount ? parseFloat(form.total_amount.replace(',', '.')) : 0;
  const installmentCount = form.total_installments ? parseInt(form.total_installments, 10) : 0;
  const perInstallment =
    totalAmount > 0 && installmentCount > 0 ? totalAmount / installmentCount : 0;

  async function handleSave() {
    if (!contextId || !form.description.trim() || !form.account_id) return;
    if (!(totalAmount > 0) || !(installmentCount > 0) || !form.first_due_on) return;
    setSaving(true);

    const installmentCents = Math.round(perInstallment * 100);
    const plannedTotal = installmentCents * installmentCount;
    const totalCents = Math.round(totalAmount * 100);
    // Adjust the last installment so the sum matches the total with cent precision.
    const lastAdjust = totalCents - plannedTotal;

    const res = await supabase
      .from('finance_installments')
      .insert({
        context_id: contextId,
        account_id: form.account_id,
        description: form.description.trim(),
        total_amount_cents: totalCents,
        installment_amount_cents: installmentCents,
        total_installments: installmentCount,
        first_due_on: form.first_due_on,
      });
    if (res.error) {
      setError('Não foi possível salvar o parcelamento. Verifique os dados e tente novamente.');
      setSaving(false);
      return;
    }

    const base = form.first_due_on;
    const rows = Array.from({ length: installmentCount }, (_, i) => ({
      context_id: contextId,
      account_id: form.account_id,
      category_id: null,
      kind: 'expense' as const,
      amount_cents: i === installmentCount - 1 ? installmentCents + lastAdjust : installmentCents,
      description: `${form.description.trim()} (${i + 1}/${installmentCount})`,
      occurred_on: addMonths(base, i),
      due_on: addMonths(base, i),
      status: 'planned' as const,
      installment_number: i + 1,
      installment_total: installmentCount,
      notes: 'Parcelamento',
    }));
    const txRes = await supabase.from('finance_transactions').insert(rows);
    setSaving(false);
    if (txRes.error) {
      setError(
        'O parcelamento foi salvo, mas as parcelas mensais não puderam ser criadas. Tente editar o registro.'
      );
      return;
    }
    setDialogOpen(false);
    setForm(emptyForm);
    setLoading(true);
    const grpRes = await fetchForScope<FinanceInstallmentGroup>(contextIds, (ctx) =>
      supabase
        .from('finance_installments')
        .select('*')
        .eq('context_id', ctx)
        .order('first_due_on', { ascending: false })
    );
    setGroups(grpRes.rows);
    setLoading(false);
  }

  async function handleDelete() {
    if (!deleting) return;
    // Remove planned installments that belong to this group, keeping confirmed ones.
    await supabase
      .from('finance_transactions')
      .delete()
      .eq('installment_group_id', deleting.id)
      .eq('status', 'planned');
    const res = await supabase
      .from('finance_installments')
      .delete()
      .eq('id', deleting.id);
    if (!res.error) {
      setGroups((prev) => prev.filter((g) => g.id !== deleting.id));
    }
    setDeleting(null);
  }

  if (!user) return null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Parcelamentos</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Compras parceladas com controle das parcelas mês a mês.
          </p>
        </div>
        <Button onClick={() => setDialogOpen(true)} className="gap-2">
          <Plus className="h-4 w-4" />
          Novo parcelamento
        </Button>
      </div>

      {error && (
        <div className="rounded-xl border border-expense/30 bg-expense/5 px-4 py-3 text-sm text-expense">
          {error}
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-16 animate-pulse rounded-2xl bg-secondary" />
          ))}
        </div>
      ) : groups.length === 0 ? (
        <div className="flex flex-col items-center rounded-2xl border border-dashed bg-card py-14 text-center">
          <Layers className="h-10 w-10 text-muted-foreground/50" />
          <p className="mt-3 text-sm font-medium">Nenhum parcelamento cadastrado</p>
          <p className="mt-1 max-w-xs text-xs text-muted-foreground">
            Cadastre compras parceladas e as parcelas serão distribuídas
            automaticamente nos meses corretos.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border bg-card shadow-sm">
          <ul className="divide-y">
            {groups.map((g) => (
              <li
                key={g.id}
                className="group flex flex-col gap-3 px-4 py-3 transition-colors hover:bg-secondary/40 sm:flex-row sm:items-center"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{g.description}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {g.total_installments} x {formatBRL(g.installment_amount_cents)} ·
                    primeira em {formatDateBR(g.first_due_on)} ·{' '}
                    {accounts.find((a) => a.id === g.account_id)?.name ?? '—'} ·{' '}
                    {contextName(g.context_id)}
                  </p>
                </div>
                <span className="shrink-0 text-base font-semibold tabular-nums text-expense">
                  {formatBRL(g.total_amount_cents)}
                </span>
                <div className="flex shrink-0">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-destructive"
                    onClick={() => setDeleting(g)}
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
            <DialogTitle>Novo parcelamento</DialogTitle>
            <DialogDescription>
              As parcelas serão criadas automaticamente nos meses corretos, na
              perspectiva {contextName(contextId ?? '') || 'selecionada'}.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Descrição</Label>
              <Input
                value={form.description}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                placeholder="Ex.: Notebook, Móveis..."
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label>Valor total (R$)</Label>
                <Input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={form.total_amount}
                  onChange={(e) => setForm((f) => ({ ...f, total_amount: e.target.value }))}
                  placeholder="0,00"
                />
              </div>
              <div className="space-y-2">
                <Label>Nº de parcelas</Label>
                <Input
                  type="number"
                  min="1"
                  max="120"
                  value={form.total_installments}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, total_installments: e.target.value }))
                  }
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label>Primeiro vencimento</Label>
                <Input
                  type="date"
                  value={form.first_due_on}
                  onChange={(e) => setForm((f) => ({ ...f, first_due_on: e.target.value }))}
                />
              </div>
              <div className="space-y-2">
                <Label>Conta / cartão</Label>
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
            </div>
            {perInstallment > 0 && (
              <p className="rounded-lg bg-secondary px-3 py-2 text-sm">
                Cerca de <strong>{formatBRL(Math.round(perInstallment * 100))}</strong> por
                parcela, durante {installmentCount} meses.
              </p>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setDialogOpen(false)}>
                Cancelar
              </Button>
              <Button onClick={handleSave} disabled={saving}>
                {saving ? 'Criando parcelas...' : 'Criar parcelamento'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir parcelamento</AlertDialogTitle>
            <AlertDialogDescription>
              As parcelas ainda não confirmadas serão removidas. Parcelas já
              confirmadas permanecem no histórico.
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

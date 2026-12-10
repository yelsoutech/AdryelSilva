export type ContextScope = 'personal' | 'professional' | 'consolidated';

export interface FinanceContext {
  id: string;
  kind: 'personal' | 'professional';
  name: string;
  is_active: boolean;
}

export interface FinanceAccount {
  id: string;
  context_id: string;
  name: string;
  account_type: 'bank' | 'cash' | 'savings' | 'card' | 'reserve' | 'other';
  opening_balance_cents: number;
  credit_limit_cents: number | null;
  closing_day: number | null;
  due_day: number | null;
  color: string;
  is_active: boolean;
}

export interface FinanceCategory {
  id: string;
  context_id: string;
  name: string;
  category_type: 'expense' | 'income' | 'both';
  color: string;
  is_active: boolean;
  sort_order: number;
}

export interface FinanceTransaction {
  id: string;
  context_id: string;
  account_id: string;
  destination_account_id: string | null;
  category_id: string | null;
  kind: 'income' | 'expense' | 'transfer';
  amount_cents: number;
  description: string;
  occurred_on: string;
  due_on: string | null;
  status: 'planned' | 'confirmed' | 'cancelled';
  payment_method: string | null;
  installment_number: number | null;
  installment_total: number | null;
  notes: string | null;
}

export interface FinanceCommitment {
  id: string;
  context_id: string;
  account_id: string | null;
  category_id: string | null;
  kind: 'payable' | 'receivable';
  description: string;
  amount_cents: number;
  due_on: string;
  status: 'pending' | 'settled' | 'cancelled';
  settled_on: string | null;
}

export interface FinanceRecurringRule {
  id: string;
  context_id: string;
  account_id: string | null;
  category_id: string | null;
  kind: 'income' | 'expense';
  description: string;
  amount_cents: number;
  frequency: 'weekly' | 'monthly' | 'yearly';
  starts_on: string;
  ends_on: string | null;
  next_occurrence_on: string;
  is_active: boolean;
}

export interface FinanceInstallmentGroup {
  id: string;
  context_id: string;
  account_id: string;
  description: string;
  total_amount_cents: number;
  installment_amount_cents: number;
  total_installments: number;
  first_due_on: string;
}

export interface FinanceBudget {
  id: string;
  context_id: string;
  category_id: string;
  name: string;
  amount_cents: number;
  starts_on: string;
  ends_on: string;
}

export interface FinanceGoal {
  id: string;
  context_id: string;
  name: string;
  target_amount_cents: number;
  accumulated_amount_cents: number;
  target_on: string | null;
  status: 'active' | 'completed' | 'cancelled';
}

export interface FinanceAsset {
  id: string;
  context_id: string;
  name: string;
  asset_type: 'investment' | 'property' | 'vehicle' | 'equipment' | 'other';
  current_value_cents: number;
  notes: string | null;
  is_active: boolean;
}

export const ACCOUNT_TYPE_LABELS: Record<FinanceAccount['account_type'], string> = {
  bank: 'Conta bancária',
  cash: 'Dinheiro em espécie',
  savings: 'Poupança',
  card: 'Cartão de crédito',
  reserve: 'Reserva',
  other: 'Outro',
};

export const ASSET_TYPE_LABELS: Record<FinanceAsset['asset_type'], string> = {
  investment: 'Investimento',
  property: 'Imóvel',
  vehicle: 'Veículo',
  equipment: 'Equipamento',
  other: 'Outro',
};

export const FREQUENCY_LABELS: Record<FinanceRecurringRule['frequency'], string> = {
  weekly: 'Semanal',
  monthly: 'Mensal',
  yearly: 'Anual',
};

export function formatBRL(cents: number): string {
  return (cents / 100).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
}

export function formatDateBR(iso: string | null | undefined): string {
  if (!iso) return '—';
  const [y, m, d] = iso.split('-');
  if (!y || !m || !d) return iso;
  return `${d}/${m}/${y}`;
}

export function todayISO(): string {
  const now = new Date();
  const fortaleza = new Date(now.getTime() - 3 * 3600 * 1000);
  return fortaleza.toISOString().slice(0, 10);
}

export function monthLabel(iso: string): string {
  const [y, m] = iso.split('-').map(Number);
  const months = [
    'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
    'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
  ];
  return `${months[(m || 1) - 1]} de ${y}`;
}

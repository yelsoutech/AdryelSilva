/*
# Create the owner-only financial foundation

1. Purpose
- Replace the former organization-oriented data boundary for the new personal finance product.
- Create the persistent financial domain for one authenticated owner with separate personal and professional contexts.
- Keep existing legacy tables intact so no historical data is deleted, while removing their browser-facing grants.

2. New tables and columns
- `finance_contexts`: the Personal and Professional perspectives owned by one authenticated user.
- `finance_categories`: owner-managed spending and income categories linked to a context.
- `finance_accounts`: bank, cash, savings, card, and reserve accounts with opening balances and card limits.
- `finance_transactions`: income, expense, and internal transfer records with cents precision and payment status.
- `finance_commitments`: future payable and receivable obligations.
- `finance_recurring_rules`: recurring income and expense definitions.
- `finance_installments`: installment groups and their scheduled amounts.
- `finance_budgets`: context and category budgets for a period.
- `finance_goals`: financial targets with accumulated and target amounts.
- `finance_assets`: personal or professional assets and their values.
- `finance_attachments`: private receipts and supporting documents linked to a financial record.
- Every financial table has `owner_id`, defaulted from the authenticated session and protected by row-level security.

3. Authentication changes
- Replace the former signup trigger behavior that created organizations and memberships.
- The first authenticated signup creates the owner profile, Personal and Professional contexts, and starter categories.
- Further signups are rejected by the database trigger so the application remains single-owner.
- Existing `users` records are retained; only owner-editable profile columns remain writable from the client.

4. Security changes
- Remove anonymous table access from the legacy public tables.
- Grant the authenticated role only the financial tables and owner profile access required by the application.
- Add separate SELECT, INSERT, UPDATE, and DELETE policies to every new financial table.
- Inserts and updates validate ownership of referenced contexts, accounts, categories, and transactions.
- Create a private `finance-documents` storage bucket with owner-folder policies for authenticated users.
- Revoke direct client execution of legacy organization and credential functions.

5. Important notes
- No existing table, column, or row is dropped.
- Financial amounts use integer cents to avoid rounding drift.
- Transfers are stored as internal movements and can be excluded from income and expense totals by the application.
- The client must omit `owner_id`; the database derives it from `auth.uid()`.
*/

CREATE TABLE IF NOT EXISTS public.finance_contexts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('personal', 'professional')),
  name text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_id, kind)
);

CREATE TABLE IF NOT EXISTS public.finance_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  context_id uuid NOT NULL REFERENCES public.finance_contexts(id) ON DELETE CASCADE,
  name text NOT NULL,
  category_type text NOT NULL DEFAULT 'expense' CHECK (category_type IN ('expense', 'income', 'both')),
  color text NOT NULL DEFAULT '#3b82f6',
  icon text,
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_id, context_id, name)
);

CREATE TABLE IF NOT EXISTS public.finance_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  context_id uuid NOT NULL REFERENCES public.finance_contexts(id) ON DELETE RESTRICT,
  name text NOT NULL,
  account_type text NOT NULL CHECK (account_type IN ('bank', 'cash', 'savings', 'card', 'reserve', 'other')),
  opening_balance_cents bigint NOT NULL DEFAULT 0,
  credit_limit_cents bigint,
  closing_day smallint CHECK (closing_day IS NULL OR closing_day BETWEEN 1 AND 31),
  due_day smallint CHECK (due_day IS NULL OR due_day BETWEEN 1 AND 31),
  color text NOT NULL DEFAULT '#2563eb',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.finance_recurring_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  context_id uuid NOT NULL REFERENCES public.finance_contexts(id) ON DELETE RESTRICT,
  account_id uuid REFERENCES public.finance_accounts(id) ON DELETE SET NULL,
  category_id uuid REFERENCES public.finance_categories(id) ON DELETE SET NULL,
  kind text NOT NULL CHECK (kind IN ('income', 'expense')),
  description text NOT NULL,
  amount_cents bigint NOT NULL CHECK (amount_cents > 0),
  frequency text NOT NULL CHECK (frequency IN ('weekly', 'monthly', 'yearly')),
  starts_on date NOT NULL,
  ends_on date,
  next_occurrence_on date NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.finance_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  context_id uuid NOT NULL REFERENCES public.finance_contexts(id) ON DELETE RESTRICT,
  account_id uuid NOT NULL REFERENCES public.finance_accounts(id) ON DELETE RESTRICT,
  destination_account_id uuid REFERENCES public.finance_accounts(id) ON DELETE RESTRICT,
  category_id uuid REFERENCES public.finance_categories(id) ON DELETE SET NULL,
  recurring_rule_id uuid REFERENCES public.finance_recurring_rules(id) ON DELETE SET NULL,
  kind text NOT NULL CHECK (kind IN ('income', 'expense', 'transfer')),
  amount_cents bigint NOT NULL CHECK (amount_cents > 0),
  description text NOT NULL,
  occurred_on date NOT NULL,
  due_on date,
  status text NOT NULL DEFAULT 'confirmed' CHECK (status IN ('planned', 'confirmed', 'cancelled')),
  transfer_group_id uuid,
  installment_group_id uuid,
  installment_number integer CHECK (installment_number IS NULL OR installment_number > 0),
  installment_total integer CHECK (installment_total IS NULL OR installment_total > 0),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((kind = 'transfer' AND destination_account_id IS NOT NULL) OR (kind <> 'transfer' AND destination_account_id IS NULL)),
  CHECK ((installment_number IS NULL AND installment_total IS NULL) OR (installment_number IS NOT NULL AND installment_total IS NOT NULL AND installment_number <= installment_total))
);

CREATE TABLE IF NOT EXISTS public.finance_commitments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  context_id uuid NOT NULL REFERENCES public.finance_contexts(id) ON DELETE RESTRICT,
  account_id uuid REFERENCES public.finance_accounts(id) ON DELETE SET NULL,
  category_id uuid REFERENCES public.finance_categories(id) ON DELETE SET NULL,
  kind text NOT NULL CHECK (kind IN ('payable', 'receivable')),
  description text NOT NULL,
  amount_cents bigint NOT NULL CHECK (amount_cents > 0),
  due_on date NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'settled', 'cancelled')),
  settled_on date,
  settlement_transaction_id uuid REFERENCES public.finance_transactions(id) ON DELETE SET NULL,
  recurring_rule_id uuid REFERENCES public.finance_recurring_rules(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.finance_installments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  context_id uuid NOT NULL REFERENCES public.finance_contexts(id) ON DELETE RESTRICT,
  account_id uuid NOT NULL REFERENCES public.finance_accounts(id) ON DELETE RESTRICT,
  description text NOT NULL,
  total_amount_cents bigint NOT NULL CHECK (total_amount_cents > 0),
  installment_amount_cents bigint NOT NULL CHECK (installment_amount_cents > 0),
  total_installments integer NOT NULL CHECK (total_installments > 0),
  first_due_on date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.finance_budgets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  context_id uuid NOT NULL REFERENCES public.finance_contexts(id) ON DELETE RESTRICT,
  category_id uuid NOT NULL REFERENCES public.finance_categories(id) ON DELETE RESTRICT,
  name text NOT NULL,
  amount_cents bigint NOT NULL CHECK (amount_cents > 0),
  starts_on date NOT NULL,
  ends_on date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_on >= starts_on)
);

CREATE TABLE IF NOT EXISTS public.finance_goals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  context_id uuid NOT NULL REFERENCES public.finance_contexts(id) ON DELETE RESTRICT,
  name text NOT NULL,
  target_amount_cents bigint NOT NULL CHECK (target_amount_cents > 0),
  accumulated_amount_cents bigint NOT NULL DEFAULT 0 CHECK (accumulated_amount_cents >= 0),
  target_on date,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.finance_assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  context_id uuid NOT NULL REFERENCES public.finance_contexts(id) ON DELETE RESTRICT,
  name text NOT NULL,
  asset_type text NOT NULL CHECK (asset_type IN ('investment', 'property', 'vehicle', 'equipment', 'other')),
  current_value_cents bigint NOT NULL DEFAULT 0 CHECK (current_value_cents >= 0),
  notes text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.finance_attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  context_id uuid NOT NULL REFERENCES public.finance_contexts(id) ON DELETE RESTRICT,
  transaction_id uuid REFERENCES public.finance_transactions(id) ON DELETE CASCADE,
  commitment_id uuid REFERENCES public.finance_commitments(id) ON DELETE CASCADE,
  object_path text NOT NULL,
  file_name text NOT NULL,
  mime_type text NOT NULL,
  size_bytes integer NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 10485760),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (num_nonnulls(transaction_id, commitment_id) = 1)
);

CREATE INDEX IF NOT EXISTS idx_finance_contexts_owner ON public.finance_contexts(owner_id);
CREATE INDEX IF NOT EXISTS idx_finance_categories_owner_context ON public.finance_categories(owner_id, context_id);
CREATE INDEX IF NOT EXISTS idx_finance_accounts_owner_context ON public.finance_accounts(owner_id, context_id);
CREATE INDEX IF NOT EXISTS idx_finance_transactions_owner_date ON public.finance_transactions(owner_id, occurred_on DESC);
CREATE INDEX IF NOT EXISTS idx_finance_transactions_owner_context ON public.finance_transactions(owner_id, context_id, occurred_on DESC);
CREATE INDEX IF NOT EXISTS idx_finance_commitments_owner_due ON public.finance_commitments(owner_id, due_on);
CREATE INDEX IF NOT EXISTS idx_finance_recurring_owner_next ON public.finance_recurring_rules(owner_id, next_occurrence_on);
CREATE INDEX IF NOT EXISTS idx_finance_budgets_owner_period ON public.finance_budgets(owner_id, starts_on, ends_on);
CREATE INDEX IF NOT EXISTS idx_finance_goals_owner ON public.finance_goals(owner_id);
CREATE INDEX IF NOT EXISTS idx_finance_assets_owner ON public.finance_assets(owner_id);
CREATE INDEX IF NOT EXISTS idx_finance_attachments_owner ON public.finance_attachments(owner_id);

CREATE OR REPLACE FUNCTION public.finance_set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS finance_contexts_updated_at ON public.finance_contexts;
CREATE TRIGGER finance_contexts_updated_at BEFORE UPDATE ON public.finance_contexts FOR EACH ROW EXECUTE FUNCTION public.finance_set_updated_at();
DROP TRIGGER IF EXISTS finance_categories_updated_at ON public.finance_categories;
CREATE TRIGGER finance_categories_updated_at BEFORE UPDATE ON public.finance_categories FOR EACH ROW EXECUTE FUNCTION public.finance_set_updated_at();
DROP TRIGGER IF EXISTS finance_accounts_updated_at ON public.finance_accounts;
CREATE TRIGGER finance_accounts_updated_at BEFORE UPDATE ON public.finance_accounts FOR EACH ROW EXECUTE FUNCTION public.finance_set_updated_at();
DROP TRIGGER IF EXISTS finance_recurring_rules_updated_at ON public.finance_recurring_rules;
CREATE TRIGGER finance_recurring_rules_updated_at BEFORE UPDATE ON public.finance_recurring_rules FOR EACH ROW EXECUTE FUNCTION public.finance_set_updated_at();
DROP TRIGGER IF EXISTS finance_transactions_updated_at ON public.finance_transactions;
CREATE TRIGGER finance_transactions_updated_at BEFORE UPDATE ON public.finance_transactions FOR EACH ROW EXECUTE FUNCTION public.finance_set_updated_at();
DROP TRIGGER IF EXISTS finance_commitments_updated_at ON public.finance_commitments;
CREATE TRIGGER finance_commitments_updated_at BEFORE UPDATE ON public.finance_commitments FOR EACH ROW EXECUTE FUNCTION public.finance_set_updated_at();
DROP TRIGGER IF EXISTS finance_installments_updated_at ON public.finance_installments;
CREATE TRIGGER finance_installments_updated_at BEFORE UPDATE ON public.finance_installments FOR EACH ROW EXECUTE FUNCTION public.finance_set_updated_at();
DROP TRIGGER IF EXISTS finance_budgets_updated_at ON public.finance_budgets;
CREATE TRIGGER finance_budgets_updated_at BEFORE UPDATE ON public.finance_budgets FOR EACH ROW EXECUTE FUNCTION public.finance_set_updated_at();
DROP TRIGGER IF EXISTS finance_goals_updated_at ON public.finance_goals;
CREATE TRIGGER finance_goals_updated_at BEFORE UPDATE ON public.finance_goals FOR EACH ROW EXECUTE FUNCTION public.finance_set_updated_at();
DROP TRIGGER IF EXISTS finance_assets_updated_at ON public.finance_assets;
CREATE TRIGGER finance_assets_updated_at BEFORE UPDATE ON public.finance_assets FOR EACH ROW EXECUTE FUNCTION public.finance_set_updated_at();

ALTER TABLE public.finance_contexts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.finance_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.finance_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.finance_recurring_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.finance_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.finance_commitments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.finance_installments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.finance_budgets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.finance_goals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.finance_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.finance_attachments ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM authenticated;
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT, UPDATE (full_name, avatar_url) ON public.users TO authenticated;

GRANT SELECT, DELETE ON public.finance_contexts, public.finance_categories, public.finance_accounts, public.finance_recurring_rules, public.finance_transactions, public.finance_commitments, public.finance_installments, public.finance_budgets, public.finance_goals, public.finance_assets, public.finance_attachments TO authenticated;
GRANT INSERT (kind, name, is_active) ON public.finance_contexts TO authenticated;
GRANT UPDATE (kind, name, is_active) ON public.finance_contexts TO authenticated;
GRANT INSERT (context_id, name, category_type, color, icon, is_active, sort_order) ON public.finance_categories TO authenticated;
GRANT UPDATE (context_id, name, category_type, color, icon, is_active, sort_order) ON public.finance_categories TO authenticated;
GRANT INSERT (context_id, name, account_type, opening_balance_cents, credit_limit_cents, closing_day, due_day, color, is_active) ON public.finance_accounts TO authenticated;
GRANT UPDATE (context_id, name, account_type, opening_balance_cents, credit_limit_cents, closing_day, due_day, color, is_active) ON public.finance_accounts TO authenticated;
GRANT INSERT (context_id, account_id, category_id, kind, description, amount_cents, frequency, starts_on, ends_on, next_occurrence_on, is_active) ON public.finance_recurring_rules TO authenticated;
GRANT UPDATE (context_id, account_id, category_id, kind, description, amount_cents, frequency, starts_on, ends_on, next_occurrence_on, is_active) ON public.finance_recurring_rules TO authenticated;
GRANT INSERT (context_id, account_id, destination_account_id, category_id, recurring_rule_id, kind, amount_cents, description, occurred_on, due_on, status, transfer_group_id, installment_group_id, installment_number, installment_total, notes) ON public.finance_transactions TO authenticated;
GRANT UPDATE (context_id, account_id, destination_account_id, category_id, recurring_rule_id, kind, amount_cents, description, occurred_on, due_on, status, transfer_group_id, installment_group_id, installment_number, installment_total, notes) ON public.finance_transactions TO authenticated;
GRANT INSERT (context_id, account_id, category_id, kind, description, amount_cents, due_on, status, settled_on, settlement_transaction_id, recurring_rule_id) ON public.finance_commitments TO authenticated;
GRANT UPDATE (context_id, account_id, category_id, kind, description, amount_cents, due_on, status, settled_on, settlement_transaction_id, recurring_rule_id) ON public.finance_commitments TO authenticated;
GRANT INSERT (context_id, account_id, description, total_amount_cents, installment_amount_cents, total_installments, first_due_on) ON public.finance_installments TO authenticated;
GRANT UPDATE (context_id, account_id, description, total_amount_cents, installment_amount_cents, total_installments, first_due_on) ON public.finance_installments TO authenticated;
GRANT INSERT (context_id, category_id, name, amount_cents, starts_on, ends_on) ON public.finance_budgets TO authenticated;
GRANT UPDATE (context_id, category_id, name, amount_cents, starts_on, ends_on) ON public.finance_budgets TO authenticated;
GRANT INSERT (context_id, name, target_amount_cents, accumulated_amount_cents, target_on, status) ON public.finance_goals TO authenticated;
GRANT UPDATE (context_id, name, target_amount_cents, accumulated_amount_cents, target_on, status) ON public.finance_goals TO authenticated;
GRANT INSERT (context_id, name, asset_type, current_value_cents, notes, is_active) ON public.finance_assets TO authenticated;
GRANT UPDATE (context_id, name, asset_type, current_value_cents, notes, is_active) ON public.finance_assets TO authenticated;
GRANT INSERT (context_id, transaction_id, commitment_id, object_path, file_name, mime_type, size_bytes) ON public.finance_attachments TO authenticated;
GRANT UPDATE (context_id, transaction_id, commitment_id, object_path, file_name, mime_type, size_bytes) ON public.finance_attachments TO authenticated;

DROP POLICY IF EXISTS "finance_contexts_select_own" ON public.finance_contexts;
CREATE POLICY "finance_contexts_select_own" ON public.finance_contexts FOR SELECT TO authenticated USING (owner_id = auth.uid());
DROP POLICY IF EXISTS "finance_contexts_insert_own" ON public.finance_contexts;
CREATE POLICY "finance_contexts_insert_own" ON public.finance_contexts FOR INSERT TO authenticated WITH CHECK (owner_id = auth.uid());
DROP POLICY IF EXISTS "finance_contexts_update_own" ON public.finance_contexts;
CREATE POLICY "finance_contexts_update_own" ON public.finance_contexts FOR UPDATE TO authenticated USING (owner_id = auth.uid()) WITH CHECK (owner_id = auth.uid());
DROP POLICY IF EXISTS "finance_contexts_delete_own" ON public.finance_contexts;
CREATE POLICY "finance_contexts_delete_own" ON public.finance_contexts FOR DELETE TO authenticated USING (owner_id = auth.uid());

DROP POLICY IF EXISTS "finance_categories_select_own" ON public.finance_categories;
CREATE POLICY "finance_categories_select_own" ON public.finance_categories FOR SELECT TO authenticated USING (owner_id = auth.uid());
DROP POLICY IF EXISTS "finance_categories_insert_own" ON public.finance_categories;
CREATE POLICY "finance_categories_insert_own" ON public.finance_categories FOR INSERT TO authenticated WITH CHECK (owner_id = auth.uid() AND EXISTS (SELECT 1 FROM public.finance_contexts c WHERE c.id = context_id AND c.owner_id = auth.uid()));
DROP POLICY IF EXISTS "finance_categories_update_own" ON public.finance_categories;
CREATE POLICY "finance_categories_update_own" ON public.finance_categories FOR UPDATE TO authenticated USING (owner_id = auth.uid()) WITH CHECK (owner_id = auth.uid() AND EXISTS (SELECT 1 FROM public.finance_contexts c WHERE c.id = context_id AND c.owner_id = auth.uid()));
DROP POLICY IF EXISTS "finance_categories_delete_own" ON public.finance_categories;
CREATE POLICY "finance_categories_delete_own" ON public.finance_categories FOR DELETE TO authenticated USING (owner_id = auth.uid());

DROP POLICY IF EXISTS "finance_accounts_select_own" ON public.finance_accounts;
CREATE POLICY "finance_accounts_select_own" ON public.finance_accounts FOR SELECT TO authenticated USING (owner_id = auth.uid());
DROP POLICY IF EXISTS "finance_accounts_insert_own" ON public.finance_accounts;
CREATE POLICY "finance_accounts_insert_own" ON public.finance_accounts FOR INSERT TO authenticated WITH CHECK (owner_id = auth.uid() AND EXISTS (SELECT 1 FROM public.finance_contexts c WHERE c.id = context_id AND c.owner_id = auth.uid()));
DROP POLICY IF EXISTS "finance_accounts_update_own" ON public.finance_accounts;
CREATE POLICY "finance_accounts_update_own" ON public.finance_accounts FOR UPDATE TO authenticated USING (owner_id = auth.uid()) WITH CHECK (owner_id = auth.uid() AND EXISTS (SELECT 1 FROM public.finance_contexts c WHERE c.id = context_id AND c.owner_id = auth.uid()));
DROP POLICY IF EXISTS "finance_accounts_delete_own" ON public.finance_accounts;
CREATE POLICY "finance_accounts_delete_own" ON public.finance_accounts FOR DELETE TO authenticated USING (owner_id = auth.uid());

DROP POLICY IF EXISTS "finance_recurring_select_own" ON public.finance_recurring_rules;
CREATE POLICY "finance_recurring_select_own" ON public.finance_recurring_rules FOR SELECT TO authenticated USING (owner_id = auth.uid());
DROP POLICY IF EXISTS "finance_recurring_insert_own" ON public.finance_recurring_rules;
CREATE POLICY "finance_recurring_insert_own" ON public.finance_recurring_rules FOR INSERT TO authenticated WITH CHECK (owner_id = auth.uid() AND EXISTS (SELECT 1 FROM public.finance_contexts c WHERE c.id = context_id AND c.owner_id = auth.uid()) AND (account_id IS NULL OR EXISTS (SELECT 1 FROM public.finance_accounts a WHERE a.id = account_id AND a.owner_id = auth.uid())) AND (category_id IS NULL OR EXISTS (SELECT 1 FROM public.finance_categories c WHERE c.id = category_id AND c.owner_id = auth.uid())));
DROP POLICY IF EXISTS "finance_recurring_update_own" ON public.finance_recurring_rules;
CREATE POLICY "finance_recurring_update_own" ON public.finance_recurring_rules FOR UPDATE TO authenticated USING (owner_id = auth.uid()) WITH CHECK (owner_id = auth.uid() AND EXISTS (SELECT 1 FROM public.finance_contexts c WHERE c.id = context_id AND c.owner_id = auth.uid()) AND (account_id IS NULL OR EXISTS (SELECT 1 FROM public.finance_accounts a WHERE a.id = account_id AND a.owner_id = auth.uid())) AND (category_id IS NULL OR EXISTS (SELECT 1 FROM public.finance_categories c WHERE c.id = category_id AND c.owner_id = auth.uid())));
DROP POLICY IF EXISTS "finance_recurring_delete_own" ON public.finance_recurring_rules;
CREATE POLICY "finance_recurring_delete_own" ON public.finance_recurring_rules FOR DELETE TO authenticated USING (owner_id = auth.uid());

DROP POLICY IF EXISTS "finance_transactions_select_own" ON public.finance_transactions;
CREATE POLICY "finance_transactions_select_own" ON public.finance_transactions FOR SELECT TO authenticated USING (owner_id = auth.uid());
DROP POLICY IF EXISTS "finance_transactions_insert_own" ON public.finance_transactions;
CREATE POLICY "finance_transactions_insert_own" ON public.finance_transactions FOR INSERT TO authenticated WITH CHECK (owner_id = auth.uid() AND EXISTS (SELECT 1 FROM public.finance_contexts c WHERE c.id = context_id AND c.owner_id = auth.uid()) AND EXISTS (SELECT 1 FROM public.finance_accounts a WHERE a.id = account_id AND a.owner_id = auth.uid()) AND (destination_account_id IS NULL OR EXISTS (SELECT 1 FROM public.finance_accounts a WHERE a.id = destination_account_id AND a.owner_id = auth.uid())) AND (category_id IS NULL OR EXISTS (SELECT 1 FROM public.finance_categories c WHERE c.id = category_id AND c.owner_id = auth.uid())));
DROP POLICY IF EXISTS "finance_transactions_update_own" ON public.finance_transactions;
CREATE POLICY "finance_transactions_update_own" ON public.finance_transactions FOR UPDATE TO authenticated USING (owner_id = auth.uid()) WITH CHECK (owner_id = auth.uid() AND EXISTS (SELECT 1 FROM public.finance_contexts c WHERE c.id = context_id AND c.owner_id = auth.uid()) AND EXISTS (SELECT 1 FROM public.finance_accounts a WHERE a.id = account_id AND a.owner_id = auth.uid()) AND (destination_account_id IS NULL OR EXISTS (SELECT 1 FROM public.finance_accounts a WHERE a.id = destination_account_id AND a.owner_id = auth.uid())) AND (category_id IS NULL OR EXISTS (SELECT 1 FROM public.finance_categories c WHERE c.id = category_id AND c.owner_id = auth.uid())));
DROP POLICY IF EXISTS "finance_transactions_delete_own" ON public.finance_transactions;
CREATE POLICY "finance_transactions_delete_own" ON public.finance_transactions FOR DELETE TO authenticated USING (owner_id = auth.uid());

DROP POLICY IF EXISTS "finance_commitments_select_own" ON public.finance_commitments;
CREATE POLICY "finance_commitments_select_own" ON public.finance_commitments FOR SELECT TO authenticated USING (owner_id = auth.uid());
DROP POLICY IF EXISTS "finance_commitments_insert_own" ON public.finance_commitments;
CREATE POLICY "finance_commitments_insert_own" ON public.finance_commitments FOR INSERT TO authenticated WITH CHECK (owner_id = auth.uid() AND EXISTS (SELECT 1 FROM public.finance_contexts c WHERE c.id = context_id AND c.owner_id = auth.uid()) AND (account_id IS NULL OR EXISTS (SELECT 1 FROM public.finance_accounts a WHERE a.id = account_id AND a.owner_id = auth.uid())) AND (category_id IS NULL OR EXISTS (SELECT 1 FROM public.finance_categories c WHERE c.id = category_id AND c.owner_id = auth.uid())) AND (settlement_transaction_id IS NULL OR EXISTS (SELECT 1 FROM public.finance_transactions t WHERE t.id = settlement_transaction_id AND t.owner_id = auth.uid())));
DROP POLICY IF EXISTS "finance_commitments_update_own" ON public.finance_commitments;
CREATE POLICY "finance_commitments_update_own" ON public.finance_commitments FOR UPDATE TO authenticated USING (owner_id = auth.uid()) WITH CHECK (owner_id = auth.uid() AND EXISTS (SELECT 1 FROM public.finance_contexts c WHERE c.id = context_id AND c.owner_id = auth.uid()) AND (account_id IS NULL OR EXISTS (SELECT 1 FROM public.finance_accounts a WHERE a.id = account_id AND a.owner_id = auth.uid())) AND (category_id IS NULL OR EXISTS (SELECT 1 FROM public.finance_categories c WHERE c.id = category_id AND c.owner_id = auth.uid())) AND (settlement_transaction_id IS NULL OR EXISTS (SELECT 1 FROM public.finance_transactions t WHERE t.id = settlement_transaction_id AND t.owner_id = auth.uid())));
DROP POLICY IF EXISTS "finance_commitments_delete_own" ON public.finance_commitments;
CREATE POLICY "finance_commitments_delete_own" ON public.finance_commitments FOR DELETE TO authenticated USING (owner_id = auth.uid());

DROP POLICY IF EXISTS "finance_installments_select_own" ON public.finance_installments;
CREATE POLICY "finance_installments_select_own" ON public.finance_installments FOR SELECT TO authenticated USING (owner_id = auth.uid());
DROP POLICY IF EXISTS "finance_installments_insert_own" ON public.finance_installments;
CREATE POLICY "finance_installments_insert_own" ON public.finance_installments FOR INSERT TO authenticated WITH CHECK (owner_id = auth.uid() AND EXISTS (SELECT 1 FROM public.finance_contexts c WHERE c.id = context_id AND c.owner_id = auth.uid()) AND EXISTS (SELECT 1 FROM public.finance_accounts a WHERE a.id = account_id AND a.owner_id = auth.uid()));
DROP POLICY IF EXISTS "finance_installments_update_own" ON public.finance_installments;
CREATE POLICY "finance_installments_update_own" ON public.finance_installments FOR UPDATE TO authenticated USING (owner_id = auth.uid()) WITH CHECK (owner_id = auth.uid() AND EXISTS (SELECT 1 FROM public.finance_contexts c WHERE c.id = context_id AND c.owner_id = auth.uid()) AND EXISTS (SELECT 1 FROM public.finance_accounts a WHERE a.id = account_id AND a.owner_id = auth.uid()));
DROP POLICY IF EXISTS "finance_installments_delete_own" ON public.finance_installments;
CREATE POLICY "finance_installments_delete_own" ON public.finance_installments FOR DELETE TO authenticated USING (owner_id = auth.uid());

DROP POLICY IF EXISTS "finance_budgets_select_own" ON public.finance_budgets;
CREATE POLICY "finance_budgets_select_own" ON public.finance_budgets FOR SELECT TO authenticated USING (owner_id = auth.uid());
DROP POLICY IF EXISTS "finance_budgets_insert_own" ON public.finance_budgets;
CREATE POLICY "finance_budgets_insert_own" ON public.finance_budgets FOR INSERT TO authenticated WITH CHECK (owner_id = auth.uid() AND EXISTS (SELECT 1 FROM public.finance_contexts c WHERE c.id = context_id AND c.owner_id = auth.uid()) AND EXISTS (SELECT 1 FROM public.finance_categories c WHERE c.id = category_id AND c.owner_id = auth.uid()));
DROP POLICY IF EXISTS "finance_budgets_update_own" ON public.finance_budgets;
CREATE POLICY "finance_budgets_update_own" ON public.finance_budgets FOR UPDATE TO authenticated USING (owner_id = auth.uid()) WITH CHECK (owner_id = auth.uid() AND EXISTS (SELECT 1 FROM public.finance_contexts c WHERE c.id = context_id AND c.owner_id = auth.uid()) AND EXISTS (SELECT 1 FROM public.finance_categories c WHERE c.id = category_id AND c.owner_id = auth.uid()));
DROP POLICY IF EXISTS "finance_budgets_delete_own" ON public.finance_budgets;
CREATE POLICY "finance_budgets_delete_own" ON public.finance_budgets FOR DELETE TO authenticated USING (owner_id = auth.uid());

DROP POLICY IF EXISTS "finance_goals_select_own" ON public.finance_goals;
CREATE POLICY "finance_goals_select_own" ON public.finance_goals FOR SELECT TO authenticated USING (owner_id = auth.uid());
DROP POLICY IF EXISTS "finance_goals_insert_own" ON public.finance_goals;
CREATE POLICY "finance_goals_insert_own" ON public.finance_goals FOR INSERT TO authenticated WITH CHECK (owner_id = auth.uid() AND EXISTS (SELECT 1 FROM public.finance_contexts c WHERE c.id = context_id AND c.owner_id = auth.uid()));
DROP POLICY IF EXISTS "finance_goals_update_own" ON public.finance_goals;
CREATE POLICY "finance_goals_update_own" ON public.finance_goals FOR UPDATE TO authenticated USING (owner_id = auth.uid()) WITH CHECK (owner_id = auth.uid() AND EXISTS (SELECT 1 FROM public.finance_contexts c WHERE c.id = context_id AND c.owner_id = auth.uid()));
DROP POLICY IF EXISTS "finance_goals_delete_own" ON public.finance_goals;
CREATE POLICY "finance_goals_delete_own" ON public.finance_goals FOR DELETE TO authenticated USING (owner_id = auth.uid());

DROP POLICY IF EXISTS "finance_assets_select_own" ON public.finance_assets;
CREATE POLICY "finance_assets_select_own" ON public.finance_assets FOR SELECT TO authenticated USING (owner_id = auth.uid());
DROP POLICY IF EXISTS "finance_assets_insert_own" ON public.finance_assets;
CREATE POLICY "finance_assets_insert_own" ON public.finance_assets FOR INSERT TO authenticated WITH CHECK (owner_id = auth.uid() AND EXISTS (SELECT 1 FROM public.finance_contexts c WHERE c.id = context_id AND c.owner_id = auth.uid()));
DROP POLICY IF EXISTS "finance_assets_update_own" ON public.finance_assets;
CREATE POLICY "finance_assets_update_own" ON public.finance_assets FOR UPDATE TO authenticated USING (owner_id = auth.uid()) WITH CHECK (owner_id = auth.uid() AND EXISTS (SELECT 1 FROM public.finance_contexts c WHERE c.id = context_id AND c.owner_id = auth.uid()));
DROP POLICY IF EXISTS "finance_assets_delete_own" ON public.finance_assets;
CREATE POLICY "finance_assets_delete_own" ON public.finance_assets FOR DELETE TO authenticated USING (owner_id = auth.uid());

DROP POLICY IF EXISTS "finance_attachments_select_own" ON public.finance_attachments;
CREATE POLICY "finance_attachments_select_own" ON public.finance_attachments FOR SELECT TO authenticated USING (owner_id = auth.uid());
DROP POLICY IF EXISTS "finance_attachments_insert_own" ON public.finance_attachments;
CREATE POLICY "finance_attachments_insert_own" ON public.finance_attachments FOR INSERT TO authenticated WITH CHECK (owner_id = auth.uid() AND EXISTS (SELECT 1 FROM public.finance_contexts c WHERE c.id = context_id AND c.owner_id = auth.uid()) AND (transaction_id IS NULL OR EXISTS (SELECT 1 FROM public.finance_transactions t WHERE t.id = transaction_id AND t.owner_id = auth.uid())) AND (commitment_id IS NULL OR EXISTS (SELECT 1 FROM public.finance_commitments c WHERE c.id = commitment_id AND c.owner_id = auth.uid())) AND object_path LIKE auth.uid()::text || '/%');
DROP POLICY IF EXISTS "finance_attachments_update_own" ON public.finance_attachments;
CREATE POLICY "finance_attachments_update_own" ON public.finance_attachments FOR UPDATE TO authenticated USING (owner_id = auth.uid()) WITH CHECK (owner_id = auth.uid() AND object_path LIKE auth.uid()::text || '/%');
DROP POLICY IF EXISTS "finance_attachments_delete_own" ON public.finance_attachments;
CREATE POLICY "finance_attachments_delete_own" ON public.finance_attachments FOR DELETE TO authenticated USING (owner_id = auth.uid());

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_personal_id uuid;
  v_professional_id uuid;
BEGIN
  IF EXISTS (SELECT 1 FROM public.users WHERE id <> NEW.id) THEN
    RAISE EXCEPTION 'Owner setup already completed';
  END IF;

  INSERT INTO public.users (id, email, full_name)
  VALUES (NEW.id, NEW.email, COALESCE(NEW.raw_user_meta_data->>'full_name', ''))
  ON CONFLICT (id) DO UPDATE SET email = EXCLUDED.email, full_name = EXCLUDED.full_name;

  INSERT INTO public.finance_contexts (owner_id, kind, name)
  VALUES (NEW.id, 'personal', 'Pessoal')
  ON CONFLICT (owner_id, kind) DO UPDATE SET name = EXCLUDED.name
  RETURNING id INTO v_personal_id;

  INSERT INTO public.finance_contexts (owner_id, kind, name)
  VALUES (NEW.id, 'professional', 'Profissional')
  ON CONFLICT (owner_id, kind) DO UPDATE SET name = EXCLUDED.name
  RETURNING id INTO v_professional_id;

  INSERT INTO public.finance_categories (owner_id, context_id, name, category_type, color, sort_order)
  SELECT NEW.id, context_id, category_name, category_type, category_color, category_order
  FROM (VALUES
    (v_personal_id, 'Moradia', 'expense', '#3b82f6', 1),
    (v_personal_id, 'Alimentação', 'expense', '#22c55e', 2),
    (v_personal_id, 'Transporte', 'expense', '#f59e0b', 3),
    (v_personal_id, 'Saúde', 'expense', '#ef4444', 4),
    (v_personal_id, 'Lazer', 'expense', '#06b6d4', 5),
    (v_personal_id, 'Educação', 'expense', '#64748b', 6),
    (v_personal_id, 'Salário', 'income', '#16a34a', 7),
    (v_personal_id, 'Outras receitas', 'income', '#84cc16', 8),
    (v_professional_id, 'Operação', 'expense', '#3b82f6', 1),
    (v_professional_id, 'Marketing', 'expense', '#f59e0b', 2),
    (v_professional_id, 'Impostos', 'expense', '#ef4444', 3),
    (v_professional_id, 'Pró-labore', 'expense', '#8b5cf6', 4),
    (v_professional_id, 'Vendas', 'income', '#16a34a', 5),
    (v_professional_id, 'Outras receitas', 'income', '#84cc16', 6)
  ) AS seed(context_id, category_name, category_type, category_color, category_order)
  ON CONFLICT (owner_id, context_id, name) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

REVOKE EXECUTE ON FUNCTION public.user_has_permission(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.user_org_member(uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.user_org_permissions(uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.user_org_role(uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.get_marketplace_credentials(uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.store_marketplace_credentials(uuid, jsonb, timestamptz) FROM PUBLIC, anon, authenticated;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'finance-documents',
  'finance-documents',
  false,
  10485760,
  ARRAY['image/jpeg', 'image/png', 'application/pdf']::text[]
)
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = 10485760, allowed_mime_types = EXCLUDED.allowed_mime_types;

REVOKE ALL ON storage.objects FROM anon;
DROP POLICY IF EXISTS "finance_documents_select_own" ON storage.objects;
CREATE POLICY "finance_documents_select_own" ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'finance-documents' AND (storage.foldername(name))[1] = auth.uid()::text);
DROP POLICY IF EXISTS "finance_documents_insert_own" ON storage.objects;
CREATE POLICY "finance_documents_insert_own" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'finance-documents' AND (storage.foldername(name))[1] = auth.uid()::text);
DROP POLICY IF EXISTS "finance_documents_update_own" ON storage.objects;
CREATE POLICY "finance_documents_update_own" ON storage.objects FOR UPDATE TO authenticated USING (bucket_id = 'finance-documents' AND (storage.foldername(name))[1] = auth.uid()::text) WITH CHECK (bucket_id = 'finance-documents' AND (storage.foldername(name))[1] = auth.uid()::text);
DROP POLICY IF EXISTS "finance_documents_delete_own" ON storage.objects;
CREATE POLICY "finance_documents_delete_own" ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'finance-documents' AND (storage.foldername(name))[1] = auth.uid()::text);

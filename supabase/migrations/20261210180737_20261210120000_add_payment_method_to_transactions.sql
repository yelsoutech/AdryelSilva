/*
# Add payment method to financial transactions

1. Modified Tables
- `finance_transactions`
  - New column `payment_method` (text, nullable, optional) with allowed values:
    `pix`, `money`, `debit_card`, `credit_card`, `bank_transfer`, `boleto`, `other`.
    It records the payment form chosen by the owner at launch time.

2. Security
- No changes: RLS policies remain as previously applied; the new column inherits
  table-level privileges already granted to `authenticated` for SELECT/INSERT/UPDATE.

3. Notes
- The change is additive and nullable: no existing data is modified or lost.
- Index unchanged; no new index required for a low-cardinality optional column.
*/

ALTER TABLE public.finance_transactions
  ADD COLUMN IF NOT EXISTS payment_method text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'finance_transactions_payment_method_check'
  ) THEN
    ALTER TABLE public.finance_transactions
      ADD CONSTRAINT finance_transactions_payment_method_check
      CHECK (payment_method IN ('pix', 'money', 'debit_card', 'credit_card', 'bank_transfer', 'boleto', 'other'));
  END IF;
END $$;

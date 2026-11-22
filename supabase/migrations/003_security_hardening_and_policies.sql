-- ArthaRise Phase 3 PostgreSQL & Supabase Row Level Security Hardening Migration
-- Adds missing UPDATE policy on transactions and DELETE policy on user-defined spending categories.

DROP POLICY IF EXISTS "transactions_update_own" ON transactions;
CREATE POLICY "transactions_update_own"
  ON transactions
  FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "categories_delete_own" ON spending_categories;
CREATE POLICY "categories_delete_own"
  ON spending_categories
  FOR DELETE
  USING (auth.uid() = user_id AND is_system = FALSE);

-- ArthaRise Phase 2 PostgreSQL & Supabase Row Level Security Migration
-- Adds Automatic Transaction Tracking tables, deduplication indexes, review queue,
-- integration consents, sync logs, notifications, and strict ownership RLS policies.

ALTER TABLE transactions
  ADD COLUMN IF NOT EXISTS merchant TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS payment_method TEXT NOT NULL DEFAULT 'Manual',
  ADD COLUMN IF NOT EXISTS source_type TEXT NOT NULL DEFAULT 'manual',
  ADD COLUMN IF NOT EXISTS source_id UUID,
  ADD COLUMN IF NOT EXISTS external_ref_id TEXT,
  ADD COLUMN IF NOT EXISTS fingerprint TEXT,
  ADD COLUMN IF NOT EXISTS ai_confidence NUMERIC(4, 3),
  ADD COLUMN IF NOT EXISTS ai_explanation TEXT,
  ADD COLUMN IF NOT EXISTS review_status TEXT NOT NULL DEFAULT 'verified'
    CHECK (review_status IN ('verified', 'needs_review', 'rejected'));

CREATE UNIQUE INDEX IF NOT EXISTS idx_transactions_user_fingerprint
  ON transactions(user_id, fingerprint)
  WHERE fingerprint IS NOT NULL;

CREATE TABLE IF NOT EXISTS spending_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  parent_group TEXT NOT NULL,
  is_system BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS transaction_sources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  source_type TEXT NOT NULL CHECK (source_type IN ('android_companion', 'account_aggregator', 'email_oauth', 'statement_import')),
  provider_name TEXT NOT NULL,
  display_label TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'disconnected' CHECK (status IN ('connected', 'paused', 'disconnected', 'requires_provider_config')),
  sync_token_hash TEXT,
  last_synced_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_tx_sources_user ON transaction_sources(user_id);

CREATE TABLE IF NOT EXISTS financial_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  source_id UUID NOT NULL REFERENCES transaction_sources(id) ON DELETE CASCADE,
  institution_name TEXT NOT NULL,
  account_mask TEXT NOT NULL,
  account_type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS integration_consents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  source_id UUID NOT NULL REFERENCES transaction_sources(id) ON DELETE CASCADE,
  consent_scope TEXT NOT NULL,
  duration_days INTEGER NOT NULL CHECK (duration_days BETWEEN 7 AND 365),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS transaction_review_queue (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  source_type TEXT NOT NULL,
  raw_merchant TEXT NOT NULL,
  raw_description TEXT NOT NULL,
  amount NUMERIC(14, 2) NOT NULL CHECK (amount > 0),
  transaction_type TEXT NOT NULL CHECK (transaction_type IN ('expense', 'income')),
  transaction_date DATE NOT NULL,
  payment_method TEXT NOT NULL,
  external_ref_id TEXT,
  fingerprint TEXT,
  predicted_category TEXT NOT NULL,
  ai_confidence NUMERIC(4, 3) NOT NULL DEFAULT 0.5,
  ai_explanation TEXT NOT NULL DEFAULT '',
  reason TEXT NOT NULL CHECK (reason IN ('low_confidence', 'possible_duplicate', 'ambiguous_import')),
  duplicate_of_tx_id UUID REFERENCES transactions(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_review_queue_user_status ON transaction_review_queue(user_id, status);

CREATE TABLE IF NOT EXISTS transaction_sync_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  source_id UUID REFERENCES transaction_sources(id) ON DELETE SET NULL,
  source_type TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('success', 'partial', 'blocked', 'error')),
  fetched_count INTEGER NOT NULL DEFAULT 0,
  inserted_count INTEGER NOT NULL DEFAULT 0,
  review_count INTEGER NOT NULL DEFAULT 0,
  duplicate_count INTEGER NOT NULL DEFAULT 0,
  message TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  related_entity_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_notifications_user_unread ON notifications(user_id, is_read, created_at DESC);

ALTER TABLE user_preferences
  ADD COLUMN IF NOT EXISTS notify_new_tx BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS notify_review BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS notify_budget BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS notify_insights BOOLEAN NOT NULL DEFAULT TRUE;

-- Enable Row Level Security
ALTER TABLE spending_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE transaction_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE financial_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE integration_consents ENABLE ROW LEVEL SECURITY;
ALTER TABLE transaction_review_queue ENABLE ROW LEVEL SECURITY;
ALTER TABLE transaction_sync_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;

-- Policies
CREATE POLICY "categories_select_own_or_system" ON spending_categories FOR SELECT USING (is_system = TRUE OR auth.uid() = user_id);
CREATE POLICY "categories_insert_own" ON spending_categories FOR INSERT WITH CHECK (auth.uid() = user_id AND is_system = FALSE);

CREATE POLICY "sources_own_all" ON transaction_sources FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "accounts_own_all" ON financial_accounts FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "consents_own_all" ON integration_consents FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "review_own_all" ON transaction_review_queue FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "sync_logs_own_select" ON transaction_sync_logs FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "sync_logs_own_insert" ON transaction_sync_logs FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "notifications_own_all" ON notifications FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

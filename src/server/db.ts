import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { paiseToRupees, rupeesToPaise } from '../lib/calculations/finance.ts';
import type { ExpenseCategory } from '../lib/types.ts';

function ensureColumn(db: DatabaseSync, table: string, column: string, definition: string): void {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

export function mapCategoryToBudgetGroup(category: string): ExpenseCategory {
  const c = category.toLowerCase();
  if (c === 'food' || c === 'food & dining' || c === 'groceries') return 'Food';
  if (c === 'shopping') return 'Shopping';
  if (c === 'transport' || c === 'transportation' || c === 'fuel' || c === 'travel') return 'Transport';
  if (c === 'bills' || c === 'rent & housing' || c === 'utilities & bills' || c === 'subscriptions') return 'Bills';
  if (c === 'entertainment') return 'Entertainment';
  return 'Other';
}

export function createDatabase(dbPath?: string): DatabaseSync {
  const resolvedPath = dbPath || process.env.SQLITE_DB_PATH || './data/artharise.db';
  const isMemory = resolvedPath === ':memory:';

  if (!isMemory) {
    const dir = path.dirname(path.resolve(resolvedPath));
    fs.mkdirSync(dir, { recursive: true });
  }

  const db = new DatabaseSync(resolvedPath);
  db.exec('PRAGMA foreign_keys = ON;');
  if (!isMemory) {
    db.exec('PRAGMA journal_mode = WAL;');
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      email_verified INTEGER NOT NULL DEFAULT 0,
      verification_code_hash TEXT,
      mfa_enabled INTEGER NOT NULL DEFAULT 0,
      mfa_secret TEXT,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_sessions_token_hash ON sessions(token_hash);
    CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);

    CREATE TABLE IF NOT EXISTS password_resets (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      used INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS profiles (
      id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      monthly_income_paise INTEGER NOT NULL DEFAULT 0 CHECK (monthly_income_paise >= 0),
      risk_profile TEXT NOT NULL DEFAULT 'moderate' CHECK (risk_profile IN ('conservative', 'moderate', 'growth')),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS financial_goals (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Savings',
      target_amount_paise INTEGER NOT NULL CHECK (target_amount_paise > 0),
      current_amount_paise INTEGER NOT NULL DEFAULT 0 CHECK (current_amount_paise >= 0),
      target_date TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_financial_goals_user ON financial_goals(user_id);

    CREATE TABLE IF NOT EXISTS goal_contributions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      goal_id TEXT NOT NULL REFERENCES financial_goals(id) ON DELETE CASCADE,
      amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
      note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_goal_contributions_user_goal ON goal_contributions(user_id, goal_id);

    CREATE TABLE IF NOT EXISTS transactions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
      category TEXT NOT NULL,
      transaction_type TEXT NOT NULL CHECK (transaction_type IN ('expense', 'income')),
      transaction_date TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_transactions_user_date ON transactions(user_id, transaction_date DESC);

    CREATE TABLE IF NOT EXISTS budgets (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      category TEXT NOT NULL,
      monthly_limit_paise INTEGER NOT NULL CHECK (monthly_limit_paise > 0),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(user_id, category)
    );
    CREATE INDEX IF NOT EXISTS idx_budgets_user ON budgets(user_id);

    CREATE TABLE IF NOT EXISTS user_preferences (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
      theme TEXT NOT NULL DEFAULT 'light' CHECK (theme IN ('light', 'dark')),
      currency TEXT NOT NULL DEFAULT 'INR',
      ai_consent INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      action TEXT NOT NULL,
      metadata TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_audit_logs_user_created ON audit_logs(user_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS spending_categories (
      id TEXT PRIMARY KEY,
      user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      parent_group TEXT NOT NULL,
      is_system INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS transaction_sources (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      source_type TEXT NOT NULL CHECK (source_type IN ('android_companion', 'account_aggregator', 'email_oauth', 'statement_import')),
      provider_name TEXT NOT NULL,
      display_label TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'disconnected' CHECK (status IN ('connected', 'paused', 'disconnected', 'requires_provider_config')),
      sync_token_hash TEXT,
      last_synced_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(user_id, source_type)
    );
    CREATE INDEX IF NOT EXISTS idx_tx_sources_user ON transaction_sources(user_id);

    CREATE TABLE IF NOT EXISTS financial_accounts (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      source_id TEXT NOT NULL REFERENCES transaction_sources(id) ON DELETE CASCADE,
      institution_name TEXT NOT NULL,
      account_mask TEXT NOT NULL,
      account_type TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS integration_consents (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      source_id TEXT NOT NULL REFERENCES transaction_sources(id) ON DELETE CASCADE,
      consent_scope TEXT NOT NULL,
      duration_days INTEGER NOT NULL,
      expires_at TEXT NOT NULL,
      revoked_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS transaction_review_queue (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      source_type TEXT NOT NULL,
      raw_merchant TEXT NOT NULL,
      raw_description TEXT NOT NULL,
      amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
      transaction_type TEXT NOT NULL CHECK (transaction_type IN ('expense', 'income')),
      transaction_date TEXT NOT NULL,
      payment_method TEXT NOT NULL,
      external_ref_id TEXT,
      fingerprint TEXT,
      predicted_category TEXT NOT NULL,
      ai_confidence REAL NOT NULL DEFAULT 0.5,
      ai_explanation TEXT NOT NULL DEFAULT '',
      reason TEXT NOT NULL CHECK (reason IN ('low_confidence', 'possible_duplicate', 'ambiguous_import')),
      duplicate_of_tx_id TEXT REFERENCES transactions(id) ON DELETE SET NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_review_queue_user_status ON transaction_review_queue(user_id, status);

    CREATE TABLE IF NOT EXISTS transaction_sync_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      source_id TEXT REFERENCES transaction_sources(id) ON DELETE SET NULL,
      source_type TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('success', 'partial', 'blocked', 'error')),
      fetched_count INTEGER NOT NULL DEFAULT 0,
      inserted_count INTEGER NOT NULL DEFAULT 0,
      review_count INTEGER NOT NULL DEFAULT 0,
      duplicate_count INTEGER NOT NULL DEFAULT 0,
      message TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      kind TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      related_entity_id TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_notifications_user_unread ON notifications(user_id, is_read, created_at DESC);
  `);

  // Safe schema evolution for pre-existing databases
  ensureColumn(db, 'transactions', 'merchant', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, 'transactions', 'payment_method', "TEXT NOT NULL DEFAULT 'Manual'");
  ensureColumn(db, 'transactions', 'source_type', "TEXT NOT NULL DEFAULT 'manual'");
  ensureColumn(db, 'transactions', 'source_id', 'TEXT');
  ensureColumn(db, 'transactions', 'external_ref_id', 'TEXT');
  ensureColumn(db, 'transactions', 'fingerprint', 'TEXT');
  ensureColumn(db, 'transactions', 'ai_confidence', 'REAL');
  ensureColumn(db, 'transactions', 'ai_explanation', 'TEXT');
  ensureColumn(db, 'transactions', 'review_status', "TEXT NOT NULL DEFAULT 'verified'");

  ensureColumn(db, 'user_preferences', 'notify_new_tx', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn(db, 'user_preferences', 'notify_review', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn(db, 'user_preferences', 'notify_budget', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn(db, 'user_preferences', 'notify_insights', 'INTEGER NOT NULL DEFAULT 1');

  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_transactions_user_fingerprint
    ON transactions(user_id, fingerprint)
    WHERE fingerprint IS NOT NULL;
  `);

  ensureSystemCategories(db);
  return db;
}

function ensureSystemCategories(db: DatabaseSync): void {
  const existing = db
    .prepare('SELECT COUNT(*) AS cnt FROM spending_categories WHERE is_system = 1')
    .get() as { cnt: number };

  if (existing.cnt > 0) return;

  const categories: Array<[string, string]> = [
    ['Food & Dining', 'Food'],
    ['Groceries', 'Food'],
    ['Shopping', 'Shopping'],
    ['Transportation', 'Transport'],
    ['Fuel', 'Transport'],
    ['Entertainment', 'Entertainment'],
    ['Healthcare', 'Other'],
    ['Education', 'Other'],
    ['Rent & Housing', 'Bills'],
    ['Utilities & Bills', 'Bills'],
    ['Travel', 'Transport'],
    ['Subscriptions', 'Bills'],
    ['Investments', 'Other'],
    ['Salary & Income', 'Other'],
    ['Transfers', 'Other'],
    ['Other', 'Other'],
  ];

  const now = new Date().toISOString();
  const insert = db.prepare(
    'INSERT INTO spending_categories (id, user_id, name, parent_group, is_system, created_at) VALUES (?, NULL, ?, ?, 1, ?)'
  );
  for (const [name, parentGroup] of categories) {
    insert.run(crypto.randomUUID(), name, parentGroup, now);
  }
}

export function ensureUserTransactionSources(db: DatabaseSync, userId: string): void {
  const now = new Date().toISOString();
  const aaConfigured = Boolean(process.env.AA_FIU_BASE_URL?.trim() && process.env.AA_FIU_CLIENT_ID?.trim());
  const emailConfigured = Boolean(
    process.env.GOOGLE_OAUTH_CLIENT_ID?.trim() && process.env.GOOGLE_OAUTH_CLIENT_SECRET?.trim()
  );

  const defaults: Array<{
    sourceType: 'account_aggregator' | 'email_oauth' | 'android_companion' | 'statement_import';
    providerName: string;
    displayLabel: string;
    status: string;
  }> = [
    {
      sourceType: 'account_aggregator',
      providerName: 'RBI Account Aggregator (FIU)',
      displayLabel: 'Indian Bank Accounts (Read-Only AA)',
      status: aaConfigured ? 'disconnected' : 'requires_provider_config',
    },
    {
      sourceType: 'email_oauth',
      providerName: 'Gmail Read-Only OAuth',
      displayLabel: 'Bank & Card Alert Emails',
      status: emailConfigured ? 'disconnected' : 'requires_provider_config',
    },
    {
      sourceType: 'android_companion',
      providerName: 'ArthaRise Android Companion',
      displayLabel: 'Android UPI & Bank Alerts Bridge',
      status: 'disconnected',
    },
    {
      sourceType: 'statement_import',
      providerName: 'Statement Upload Parser',
      displayLabel: 'CSV & PDF Bank Statements',
      status: 'connected',
    },
  ];

  const insert = db.prepare(
    `INSERT OR IGNORE INTO transaction_sources
     (id, user_id, source_type, provider_name, display_label, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );

  for (const item of defaults) {
    insert.run(
      crypto.randomUUID(),
      userId,
      item.sourceType,
      item.providerName,
      item.displayLabel,
      item.status,
      now,
      now
    );
  }
}

export function createNotification(
  db: DatabaseSync,
  userId: string,
  kind: string,
  title: string,
  message: string,
  relatedEntityId: string | null = null
): void {
  db.prepare(
    `INSERT INTO notifications (id, user_id, kind, title, message, is_read, related_entity_id, created_at)
     VALUES (?, ?, ?, ?, ?, 0, ?, ?)`
  ).run(crypto.randomUUID(), userId, kind, title.slice(0, 100), message.slice(0, 260), relatedEntityId, new Date().toISOString());
}

export function evaluateTransactionSideEffects(
  db: DatabaseSync,
  userId: string,
  tx: {
    id: string;
    title: string;
    merchant: string;
    amount: number;
    category: string;
    transactionType: 'expense' | 'income';
    transactionDate: string;
    sourceType: string;
  }
): void {
  const prefs = db
    .prepare(
      'SELECT notify_new_tx, notify_budget, notify_insights FROM user_preferences WHERE user_id = ?'
    )
    .get(userId) as { notify_new_tx: number; notify_budget: number; notify_insights: number } | undefined;

  if (prefs?.notify_new_tx !== 0 && tx.sourceType !== 'manual') {
    createNotification(
      db,
      userId,
      'categorized',
      'Transaction Auto-Categorized',
      `${tx.merchant || tx.title} (₹${tx.amount.toLocaleString('en-IN')}) saved under ${tx.category}.`,
      tx.id
    );
  }

  if (tx.transactionType === 'expense' && prefs?.notify_budget !== 0) {
    const budgetGroup = mapCategoryToBudgetGroup(tx.category);
    const budget = db
      .prepare('SELECT monthly_limit_paise FROM budgets WHERE user_id = ? AND category = ?')
      .get(userId, budgetGroup) as { monthly_limit_paise: number } | undefined;

    if (budget) {
      const monthPrefix = tx.transactionDate.slice(0, 7);
      const monthRows = db
        .prepare(
          `SELECT category, amount_paise FROM transactions
           WHERE user_id = ? AND transaction_type = 'expense' AND transaction_date LIKE ?`
        )
        .all(userId, `${monthPrefix}%`) as Array<{ category: string; amount_paise: number }>;

      let groupSpend = 0;
      for (const r of monthRows) {
        if (mapCategoryToBudgetGroup(r.category) === budgetGroup) {
          groupSpend += paiseToRupees(r.amount_paise);
        }
      }
      const limit = paiseToRupees(budget.monthly_limit_paise);
      if (limit > 0) {
        const pct = Math.round((groupSpend / limit) * 100);
        if (groupSpend > limit) {
          createNotification(
            db,
            userId,
            'budget_exceeded',
            `${budgetGroup} Budget Exceeded`,
            `Monthly ${budgetGroup} spending reached ₹${Math.round(groupSpend).toLocaleString('en-IN')} (${pct}% of ₹${Math.round(limit).toLocaleString('en-IN')} limit).`,
            tx.id
          );
        } else if (pct >= 80) {
          createNotification(
            db,
            userId,
            'budget_warning',
            `${budgetGroup} Budget at ${pct}%`,
            `You have used ${pct}% of your ₹${Math.round(limit).toLocaleString('en-IN')} ${budgetGroup} monthly limit.`,
            tx.id
          );
        }
      }
    }
  }

  if (tx.transactionType === 'expense' && prefs?.notify_insights !== 0 && tx.merchant) {
    const sameMerchantCount = db
      .prepare(
        `SELECT COUNT(*) AS cnt FROM transactions
         WHERE user_id = ? AND LOWER(merchant) = LOWER(?) AND transaction_type = 'expense'`
      )
      .get(userId, tx.merchant) as { cnt: number };

    if (sameMerchantCount.cnt === 2) {
      createNotification(
        db,
        userId,
        'recurring_detected',
        'Recurring Merchant Detected',
        `${tx.merchant} has appeared multiple times in your expenses. Track it under Subscriptions if recurring.`,
        tx.id
      );
    }
  }
}

export function logAudit(db: DatabaseSync, userId: string, action: string, metadata = ''): void {
  const now = new Date().toISOString();
  db.prepare(
    'INSERT INTO audit_logs (id, user_id, action, metadata, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run(crypto.randomUUID(), userId, action, metadata.slice(0, 200), now);
}

function monthOffsetDate(monthsAgo: number, day: number): string {
  const d = new Date();
  d.setMonth(d.getMonth() - monthsAgo);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const clampedDay = String(Math.min(day, 28)).padStart(2, '0');
  return `${year}-${month}-${clampedDay}`;
}

export function seedIndianSampleData(db: DatabaseSync, userId: string): void {
  const now = new Date().toISOString();

  const existingTx = db
    .prepare('SELECT COUNT(*) AS cnt FROM transactions WHERE user_id = ?')
    .get(userId) as { cnt: number };

  if (existingTx.cnt > 0) {
    return;
  }

  db.prepare(
    'UPDATE profiles SET monthly_income_paise = ?, updated_at = ? WHERE id = ?'
  ).run(rupeesToPaise(95000), now, userId);

  const sampleTransactions: Array<{
    title: string;
    merchant: string;
    amount: number;
    category: string;
    type: 'expense' | 'income';
    paymentMethod: string;
    date: string;
  }> = [
    { title: 'Monthly Tech Salary', merchant: 'Employer Payroll', amount: 85000, category: 'Salary', type: 'income', paymentMethod: 'NEFT', date: monthOffsetDate(0, 1) },
    { title: 'Weekend Freelance Design', merchant: 'Design Studio', amount: 14500, category: 'Freelance', type: 'income', paymentMethod: 'IMPS', date: monthOffsetDate(0, 10) },
    { title: 'Indiranagar Apartment Rent & Water', merchant: 'Landlord Transfer', amount: 22000, category: 'Bills', type: 'expense', paymentMethod: 'UPI', date: monthOffsetDate(0, 3) },
    { title: 'BESCOM Electricity & JioFiber', merchant: 'BESCOM & JioFiber', amount: 2850, category: 'Bills', type: 'expense', paymentMethod: 'UPI', date: monthOffsetDate(0, 6) },
    { title: 'BigBasket Weekly Groceries', merchant: 'BigBasket', amount: 4650, category: 'Food', type: 'expense', paymentMethod: 'UPI', date: monthOffsetDate(0, 8) },
    { title: 'Swiggy & Third Wave Coffee', merchant: 'Swiggy', amount: 2340, category: 'Food', type: 'expense', paymentMethod: 'UPI', date: monthOffsetDate(0, 11) },
    { title: 'Namma Metro & Uber Commute', merchant: 'Namma Metro', amount: 1980, category: 'Transport', type: 'expense', paymentMethod: 'UPI', date: monthOffsetDate(0, 12) },
    { title: 'Myntra Linen Shirts & Footwear', merchant: 'Myntra', amount: 5400, category: 'Shopping', type: 'expense', paymentMethod: 'Card', date: monthOffsetDate(0, 14) },
    { title: 'PVR IMAX & Spotify Duo', merchant: 'PVR Cinemas', amount: 1650, category: 'Entertainment', type: 'expense', paymentMethod: 'Card', date: monthOffsetDate(0, 15) },
    { title: 'Cult.fit & Pharmacy Essentials', merchant: 'Cult.fit', amount: 2100, category: 'Other', type: 'expense', paymentMethod: 'UPI', date: monthOffsetDate(0, 16) },
    { title: 'Monthly Tech Salary', merchant: 'Employer Payroll', amount: 85000, category: 'Salary', type: 'income', paymentMethod: 'NEFT', date: monthOffsetDate(1, 1) },
    { title: 'Indiranagar Apartment Rent & Water', merchant: 'Landlord Transfer', amount: 22000, category: 'Bills', type: 'expense', paymentMethod: 'UPI', date: monthOffsetDate(1, 3) },
    { title: 'BESCOM & Broadband', merchant: 'BESCOM', amount: 2620, category: 'Bills', type: 'expense', paymentMethod: 'UPI', date: monthOffsetDate(1, 5) },
    { title: 'Groceries & Dining Out', merchant: 'Swiggy', amount: 7450, category: 'Food', type: 'expense', paymentMethod: 'UPI', date: monthOffsetDate(1, 12) },
    { title: 'Fuel & Metro Pass', merchant: 'IndianOil', amount: 2450, category: 'Transport', type: 'expense', paymentMethod: 'UPI', date: monthOffsetDate(1, 15) },
    { title: 'Amazon Home Desk Lamp', merchant: 'Amazon India', amount: 3890, category: 'Shopping', type: 'expense', paymentMethod: 'Card', date: monthOffsetDate(1, 18) },
    { title: 'BookMyShow Weekend Play', merchant: 'BookMyShow', amount: 1800, category: 'Entertainment', type: 'expense', paymentMethod: 'UPI', date: monthOffsetDate(1, 21) },
    { title: 'Monthly Tech Salary', merchant: 'Employer Payroll', amount: 85000, category: 'Salary', type: 'income', paymentMethod: 'NEFT', date: monthOffsetDate(2, 1) },
    { title: 'Quarterly Dividend Payout', merchant: 'Nifty 50 ETF', amount: 4200, category: 'Investments', type: 'income', paymentMethod: 'ACH', date: monthOffsetDate(2, 14) },
    { title: 'Apartment Rent & Utilities', merchant: 'Landlord Transfer', amount: 24300, category: 'Bills', type: 'expense', paymentMethod: 'UPI', date: monthOffsetDate(2, 4) },
    { title: 'Groceries & Tiffin Service', merchant: 'BigBasket', amount: 6800, category: 'Food', type: 'expense', paymentMethod: 'UPI', date: monthOffsetDate(2, 11) },
    { title: 'Intercity Train & Cabs', merchant: 'IRCTC', amount: 3400, category: 'Transport', type: 'expense', paymentMethod: 'UPI', date: monthOffsetDate(2, 17) },
    { title: 'Electronics Accessories', merchant: 'Croma', amount: 4200, category: 'Shopping', type: 'expense', paymentMethod: 'Card', date: monthOffsetDate(2, 20) },
  ];

  const insertTx = db.prepare(
    `INSERT INTO transactions
     (id, user_id, title, merchant, amount_paise, category, transaction_type, payment_method, source_type, review_status, transaction_date, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'manual', 'verified', ?, ?)`
  );
  for (const tx of sampleTransactions) {
    insertTx.run(
      crypto.randomUUID(),
      userId,
      tx.title,
      tx.merchant,
      rupeesToPaise(tx.amount),
      tx.category,
      tx.type,
      tx.paymentMethod,
      tx.date,
      now
    );
  }

  const sampleBudgets: Array<{ category: string; limit: number }> = [
    { category: 'Food', limit: 9000 },
    { category: 'Bills', limit: 27000 },
    { category: 'Transport', limit: 3500 },
    { category: 'Shopping', limit: 6000 },
    { category: 'Entertainment', limit: 3000 },
    { category: 'Other', limit: 3500 },
  ];

  const insertBudget = db.prepare(
    `INSERT OR IGNORE INTO budgets (id, user_id, category, monthly_limit_paise, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  );
  for (const b of sampleBudgets) {
    insertBudget.run(crypto.randomUUID(), userId, b.category, rupeesToPaise(b.limit), now, now);
  }

  const futureYear = new Date().getFullYear() + 1;
  const goals = [
    {
      id: crypto.randomUUID(),
      title: '6-Month Emergency Reserve',
      category: 'Safety Net',
      target: 300000,
      current: 185000,
      targetDate: `${futureYear}-08-01`,
    },
    {
      id: crypto.randomUUID(),
      title: 'Home Downpayment Corpus',
      category: 'Housing',
      target: 1200000,
      current: 420000,
      targetDate: `${futureYear + 2}-03-31`,
    },
    {
      id: crypto.randomUUID(),
      title: 'Spiti & Ladakh Road Trip',
      category: 'Lifestyle',
      target: 85000,
      current: 54000,
      targetDate: `${futureYear}-05-15`,
    },
  ];

  const insertGoal = db.prepare(
    `INSERT INTO financial_goals (id, user_id, title, category, target_amount_paise, current_amount_paise, target_date, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const insertContrib = db.prepare(
    `INSERT INTO goal_contributions (id, user_id, goal_id, amount_paise, note, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  );

  for (const g of goals) {
    insertGoal.run(
      g.id,
      userId,
      g.title,
      g.category,
      rupeesToPaise(g.target),
      rupeesToPaise(g.current),
      g.targetDate,
      now,
      now
    );
    insertContrib.run(
      crypto.randomUUID(),
      userId,
      g.id,
      rupeesToPaise(g.current),
      'Opening corpus allocation',
      now
    );
  }
}

export function ensureDemoAccount(db: DatabaseSync): string {
  const demoEmail = 'aarav.sharma@artharise.in';
  const existing = db
    .prepare('SELECT id FROM users WHERE email = ?')
    .get(demoEmail) as { id: string } | undefined;

  if (existing) {
    ensureUserTransactionSources(db, existing.id);
    return existing.id;
  }

  const userId = crypto.randomUUID();
  const now = new Date().toISOString();
  const salt = crypto.randomBytes(16).toString('hex');
  const randomSecret = crypto.randomBytes(32).toString('hex');
  const hash = crypto.scryptSync(randomSecret, salt, 64).toString('hex');

  db.prepare(
    `INSERT INTO users (id, email, password_hash, email_verified, mfa_enabled, is_demo, created_at, updated_at)
     VALUES (?, ?, ?, 1, 0, 1, ?, ?)`
  ).run(userId, demoEmail, `${salt}:${hash}`, now, now);

  db.prepare(
    `INSERT INTO profiles (id, full_name, email, monthly_income_paise, risk_profile, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'moderate', ?, ?)`
  ).run(userId, 'Aarav Sharma', demoEmail, rupeesToPaise(95000), now, now);

  db.prepare(
    `INSERT INTO user_preferences (id, user_id, theme, currency, ai_consent, updated_at)
     VALUES (?, ?, 'light', 'INR', 1, ?)`
  ).run(crypto.randomUUID(), userId, now);

  ensureUserTransactionSources(db, userId);
  seedIndianSampleData(db, userId);
  logAudit(db, userId, 'DEMO_ACCOUNT_INITIALIZED', 'Seeded sample Indian household ledger');
  return userId;
}

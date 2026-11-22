export type ThemeMode = 'light' | 'dark';
export type RiskProfile = 'conservative' | 'moderate' | 'growth';
export type TransactionType = 'expense' | 'income';

export const EXPENSE_CATEGORIES = [
  'Food',
  'Shopping',
  'Transport',
  'Bills',
  'Entertainment',
  'Other',
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export const SMART_TRANSACTION_CATEGORIES = [
  'Food & Dining',
  'Groceries',
  'Shopping',
  'Transportation',
  'Fuel',
  'Entertainment',
  'Healthcare',
  'Education',
  'Rent & Housing',
  'Utilities & Bills',
  'Travel',
  'Subscriptions',
  'Investments',
  'Salary & Income',
  'Transfers',
  'Other',
] as const;

export type SmartTransactionCategory = (typeof SMART_TRANSACTION_CATEGORIES)[number];

export const ALL_EXPENSE_CATEGORY_OPTIONS = [
  ...SMART_TRANSACTION_CATEGORIES,
  ...EXPENSE_CATEGORIES,
] as const;

export const INCOME_CATEGORIES = [
  'Salary & Income',
  'Salary',
  'Freelance',
  'Investments',
  'Bonus',
  'Transfers',
  'Other',
] as const;

export type IncomeCategory = (typeof INCOME_CATEGORIES)[number];

export type SourceType =
  | 'manual'
  | 'csv_import'
  | 'pdf_import'
  | 'android_companion'
  | 'account_aggregator'
  | 'email_oauth';

export type ReviewStatus = 'verified' | 'needs_review' | 'rejected';

export interface NotificationPreferences {
  notifyNewTx: boolean;
  notifyReview: boolean;
  notifyBudget: boolean;
  notifyInsights: boolean;
}

export interface AuthUser {
  id: string;
  email: string;
  emailVerified: boolean;
  mfaEnabled: boolean;
  fullName: string;
  monthlyIncome: number;
  riskProfile: RiskProfile;
  theme: ThemeMode;
  currency: string;
  aiConsent: boolean;
  notificationPreferences?: NotificationPreferences;
  isDemo?: boolean;
}

export interface FinancialGoal {
  id: string;
  userId: string;
  title: string;
  category: string;
  targetAmount: number;
  currentAmount: number;
  targetDate: string;
  createdAt: string;
  updatedAt: string;
}

export interface GoalContribution {
  id: string;
  userId: string;
  goalId: string;
  amount: number;
  note: string;
  createdAt: string;
}

export interface Transaction {
  id: string;
  userId: string;
  title: string;
  merchant?: string;
  amount: number;
  category: string;
  transactionType: TransactionType;
  paymentMethod?: string;
  sourceType?: SourceType;
  externalRefId?: string | null;
  aiConfidence?: number | null;
  aiExplanation?: string | null;
  reviewStatus?: ReviewStatus;
  transactionDate: string;
  createdAt: string;
}

export interface Budget {
  id: string;
  userId: string;
  category: ExpenseCategory;
  monthlyLimit: number;
  createdAt: string;
  updatedAt: string;
}

export interface AuditLogEntry {
  id: string;
  userId: string;
  action: string;
  metadata: string;
  createdAt: string;
}

export interface AiInsightReport {
  summary: string;
  spendingPatterns: string[];
  budgetImprovements: string[];
  unusualTrends: string[];
  savingsHabits: string[];
  sipAndEmiEducation: string;
  disclaimer: string;
  generatedAt: string;
}

export interface TransactionSource {
  id: string;
  userId: string;
  sourceType: 'android_companion' | 'account_aggregator' | 'email_oauth' | 'statement_import';
  providerName: string;
  displayLabel: string;
  status: 'connected' | 'paused' | 'disconnected' | 'requires_provider_config';
  providerConfigured: boolean;
  lastSyncedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface FinancialAccount {
  id: string;
  userId: string;
  sourceId: string;
  institutionName: string;
  accountMask: string;
  accountType: string;
  status: string;
  createdAt: string;
}

export interface IntegrationConsent {
  id: string;
  userId: string;
  sourceId: string;
  consentScope: string;
  durationDays: number;
  expiresAt: string;
  revokedAt: string | null;
  createdAt: string;
}

export interface ReviewQueueItem {
  id: string;
  userId: string;
  sourceType: SourceType;
  rawMerchant: string;
  rawDescription: string;
  amount: number;
  transactionType: TransactionType;
  transactionDate: string;
  paymentMethod: string;
  externalRefId: string | null;
  predictedCategory: string;
  aiConfidence: number;
  aiExplanation: string;
  reason: 'low_confidence' | 'possible_duplicate' | 'ambiguous_import';
  duplicateOfTxId: string | null;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
}

export interface TransactionSyncLog {
  id: string;
  userId: string;
  sourceId: string | null;
  sourceType: SourceType;
  status: 'success' | 'partial' | 'blocked' | 'error';
  fetchedCount: number;
  insertedCount: number;
  reviewCount: number;
  duplicateCount: number;
  message: string;
  createdAt: string;
}

export interface AppNotification {
  id: string;
  userId: string;
  kind:
    | 'transaction_detected'
    | 'categorized'
    | 'review_required'
    | 'budget_warning'
    | 'budget_exceeded'
    | 'unusual_spending'
    | 'recurring_detected';
  title: string;
  message: string;
  isRead: boolean;
  relatedEntityId: string | null;
  createdAt: string;
}

export interface StatementPreviewItem {
  rowIndex: number;
  title: string;
  merchant: string;
  amount: number;
  transactionType: TransactionType;
  transactionDate: string;
  paymentMethod: string;
  externalRefId: string | null;
  predictedCategory: string;
  aiConfidence: number;
  aiExplanation: string;
  needsReview: boolean;
  duplicateStatus: 'unique' | 'exact_duplicate' | 'possible_duplicate';
  duplicateOfTxId: string | null;
}

export interface AutoTrackingSummary {
  weeklySpend: number;
  monthlySpend: number;
  previousMonthSpend: number;
  monthOverMonthDeltaPercent: number | null;
  topCategories: Array<{ category: string; amount: number; percentage: number }>;
  recurringDetected: Array<{ merchant: string; estimatedMonthlyAmount: number; occurrences: number }>;
  unusualAlerts: string[];
  potentialMonthlySavingsEstimate: number;
}

import type {
  AiInsightReport,
  AppNotification,
  AuditLogEntry,
  AuthUser,
  AutoTrackingSummary,
  Budget,
  ExpenseCategory,
  FinancialAccount,
  FinancialGoal,
  GoalContribution,
  IntegrationConsent,
  ReviewQueueItem,
  RiskProfile,
  StatementPreviewItem,
  ThemeMode,
  Transaction,
  TransactionSource,
  TransactionSyncLog,
  TransactionType,
} from './types.ts';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const method = (init.method || 'GET').toUpperCase();
  const headers: Record<string, string> = {
    ...(init.headers as Record<string, string> | undefined),
  };

  if (init.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
    headers['X-Requested-With'] = 'ArthaRise';
  }

  const res = await fetch(path, {
    ...init,
    credentials: 'include',
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(data?.error || `Request failed (${res.status})`, res.status);
  }
  return data as T;
}

export interface AutoTrackingOverviewResponse {
  sources: TransactionSource[];
  accounts: FinancialAccount[];
  consents: IntegrationConsent[];
  reviewQueue: ReviewQueueItem[];
  syncLogs: TransactionSyncLog[];
  summary: AutoTrackingSummary;
  providerStatus: {
    accountAggregatorConfigured: boolean;
    emailOAuthConfigured: boolean;
    geminiAiConfigured: boolean;
  };
  smartCategories: string[];
}

export const api = {
  getSession: () => request<{ user: AuthUser | null }>('/api/auth/session'),

  signup: (payload: {
    fullName: string;
    email: string;
    password: string;
    seedSampleData?: boolean;
  }) =>
    request<{ user: AuthUser; verificationNotice?: string }>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  login: (payload: { email: string; password: string; totpCode?: string }) =>
    request<{ user?: AuthUser; mfaRequired?: boolean }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  loginDemo: () =>
    request<{ user: AuthUser }>('/api/auth/demo', {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  logout: () =>
    request<{ success: boolean }>('/api/auth/logout', {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  verifyEmail: (code: string) =>
    request<{ user: AuthUser }>('/api/auth/verify-email', {
      method: 'POST',
      body: JSON.stringify({ code }),
    }),

  resendVerification: () =>
    request<{ message: string; verificationNotice?: string }>('/api/auth/resend-verification', {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  requestPasswordReset: (email: string) =>
    request<{ message: string }>('/api/auth/reset-password/request', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),

  confirmPasswordReset: (token: string, newPassword: string) =>
    request<{ message: string }>('/api/auth/reset-password/confirm', {
      method: 'POST',
      body: JSON.stringify({ token, newPassword }),
    }),

  changePassword: (currentPassword: string, newPassword: string) =>
    request<{ message: string }>('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    }),

  setupMfa: () =>
    request<{ secret: string; otpauthUri: string; previewCurrentCode: string }>(
      '/api/auth/mfa/setup',
      { method: 'POST', body: JSON.stringify({}) }
    ),

  enableMfa: (code: string) =>
    request<{ user: AuthUser }>('/api/auth/mfa/enable', {
      method: 'POST',
      body: JSON.stringify({ code }),
    }),

  disableMfa: () =>
    request<{ user: AuthUser }>('/api/auth/mfa/disable', {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  updateProfile: (payload: {
    fullName: string;
    monthlyIncome: number;
    riskProfile: RiskProfile;
  }) =>
    request<{ profile: AuthUser }>('/api/profile', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  updatePreferences: (payload: {
    theme?: ThemeMode;
    aiConsent?: boolean;
    notifyNewTx?: boolean;
    notifyReview?: boolean;
    notifyBudget?: boolean;
    notifyInsights?: boolean;
  }) =>
    request<{ user: AuthUser }>('/api/preferences', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  getGoals: () =>
    request<{ goals: FinancialGoal[]; contributions: GoalContribution[] }>('/api/goals'),

  createGoal: (payload: {
    title: string;
    category: string;
    targetAmount: number;
    currentAmount?: number;
    targetDate: string;
  }) =>
    request<{ goal: FinancialGoal }>('/api/goals', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateGoal: (
    id: string,
    payload: {
      title?: string;
      category?: string;
      targetAmount?: number;
      targetDate?: string;
    }
  ) =>
    request<{ goal: FinancialGoal }>(`/api/goals/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteGoal: (id: string) =>
    request<{ success: boolean }>(`/api/goals/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  addContribution: (goalId: string, payload: { amount: number; note?: string }) =>
    request<{ goal: FinancialGoal; contribution: GoalContribution }>(
      `/api/goals/${encodeURIComponent(goalId)}/contributions`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  getTransactions: (params?: {
    search?: string;
    type?: TransactionType;
    reviewStatus?: 'verified' | 'needs_review';
  }) => {
    const query = new URLSearchParams();
    if (params?.search) query.set('search', params.search);
    if (params?.type) query.set('type', params.type);
    if (params?.reviewStatus) query.set('reviewStatus', params.reviewStatus);
    const qs = query.toString();
    return request<{ transactions: Transaction[] }>(`/api/transactions${qs ? `?${qs}` : ''}`);
  },

  createTransaction: (payload: {
    title: string;
    merchant?: string;
    amount: number;
    category: string;
    transactionType: TransactionType;
    paymentMethod?: string;
    transactionDate: string;
  }) =>
    request<{ transaction: Transaction }>('/api/transactions', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateTransaction: (id: string, payload: { category: string; merchant?: string }) =>
    request<{ transaction: Transaction }>(`/api/transactions/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteTransaction: (id: string) =>
    request<{ success: boolean }>(`/api/transactions/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  getBudgets: () => request<{ budgets: Budget[] }>('/api/budgets'),

  upsertBudget: (payload: { category: ExpenseCategory; monthlyLimit: number }) =>
    request<{ budget: Budget }>('/api/budgets', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  loadSampleData: () =>
    request<{ user: AuthUser }>('/api/demo-data/load', {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  getAuditLogs: () => request<{ logs: AuditLogEntry[] }>('/api/audit-logs'),

  generateAiInsights: (payload: {
    question?: string;
    sipSummary?: { monthlyInvestment: number; years: number; annualRate: number };
    emiSummary?: { principal: number; annualRate: number; tenureMonths: number };
  }) =>
    request<{ report: AiInsightReport }>('/api/ai/insights', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getAutoTrackingOverview: () =>
    request<AutoTrackingOverviewResponse>('/api/auto-tracking/overview'),

  grantSourceConsent: (payload: {
    sourceType: 'account_aggregator' | 'email_oauth' | 'android_companion';
    providerName: string;
    durationDays?: number;
    selectedAccounts?: Array<{
      institutionName: string;
      accountMask: string;
      accountType: string;
    }>;
  }) =>
    request<{ success: boolean; consentId: string; expiresAt: string }>(
      '/api/auto-tracking/sources/consent',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  updateSourceStatus: (
    sourceType: 'android_companion' | 'account_aggregator' | 'email_oauth' | 'statement_import',
    status: 'connected' | 'paused' | 'disconnected'
  ) =>
    request<{ success: boolean; sourceType: string; status: string }>(
      `/api/auto-tracking/sources/${encodeURIComponent(sourceType)}/status`,
      {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }
    ),

  issueAndroidCompanionToken: () =>
    request<{
      companionToken: string;
      permissionsRequired: Array<{ permission: string; purpose: string }>;
    }>('/api/auto-tracking/sources/android/token', {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  ingestAndroidMessage: (payload: {
    sender: string;
    messageText: string;
    receivedAt?: string;
    channel?: 'sms_notification' | 'upi_notification';
  }) =>
    request<{
      outcome: 'imported' | 'queued_for_review' | 'duplicate_skipped';
      transaction?: Transaction;
      reviewItemId?: string;
      reason?: string;
      predictedCategory?: string;
      aiConfidence?: number;
      message?: string;
    }>('/api/auto-tracking/ingest/android', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  parseStatement: (payload: {
    fileName: string;
    fileType: 'csv' | 'pdf';
    contentBase64OrText: string;
    useAiClassification?: boolean;
  }) =>
    request<{ entries: StatementPreviewItem[]; count: number; aiUsed: boolean }>(
      '/api/auto-tracking/import/parse',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  confirmStatementImport: (payload: {
    fileName: string;
    fileType: 'csv' | 'pdf';
    entries: Array<{
      title: string;
      merchant: string;
      amount: number;
      transactionType: TransactionType;
      transactionDate: string;
      paymentMethod: string;
      externalRefId?: string | null;
      category: string;
      aiConfidence?: number;
      aiExplanation?: string;
      sendToReviewQueue?: boolean;
    }>;
  }) =>
    request<{ insertedCount: number; reviewCount: number; duplicateCount: number }>(
      '/api/auto-tracking/import/confirm',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  analyzeTransactionsWithAi: () =>
    request<{ updatedCount: number; classifications: unknown[] }>('/api/auto-tracking/analyze', {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  resolveReviewItem: (
    id: string,
    payload: { action: 'approve' | 'reject'; category?: string; merchant?: string }
  ) =>
    request<{ status: 'approved' | 'rejected'; transaction?: Transaction }>(
      `/api/auto-tracking/review/${encodeURIComponent(id)}/resolve`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  getNotifications: () =>
    request<{ unreadCount: number; notifications: AppNotification[] }>('/api/notifications'),

  markNotificationsRead: (notificationId?: string) =>
    request<{ success: boolean }>('/api/notifications/read', {
      method: 'PATCH',
      body: JSON.stringify(notificationId ? { notificationId } : {}),
    }),

  clearAccountData: () =>
    request<{ user: AuthUser; success: boolean }>('/api/account/data', {
      method: 'DELETE',
    }),

  deleteAccount: (password: string) =>
    request<{ success: boolean }>('/api/account', {
      method: 'DELETE',
      body: JSON.stringify({ password }),
    }),
};

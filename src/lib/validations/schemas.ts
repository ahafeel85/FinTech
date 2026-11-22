import { z } from 'zod';
import { EXPENSE_CATEGORIES, SMART_TRANSACTION_CATEGORIES } from '../types.ts';

export const signupSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name must be at least 2 characters').max(80),
  email: z.string().trim().email('Enter a valid email address').max(120).toLowerCase(),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128)
    .regex(/[A-Z]/, 'Include at least one uppercase letter')
    .regex(/[a-z]/, 'Include at least one lowercase letter')
    .regex(/[0-9]/, 'Include at least one number'),
  seedSampleData: z.boolean().optional().default(false),
});

export const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address').max(120).toLowerCase(),
  password: z.string().min(1, 'Password is required').max(128),
  totpCode: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Enter the 6-digit authenticator code')
    .optional(),
});

export const verifyEmailSchema = z.object({
  code: z.string().trim().regex(/^\d{6}$/, 'Verification code must be 6 digits'),
});

export const resetPasswordRequestSchema = z.object({
  email: z.string().trim().email('Enter a valid email address').max(120).toLowerCase(),
});

export const resetPasswordConfirmSchema = z.object({
  token: z.string().trim().min(16, 'Invalid reset token').max(200),
  newPassword: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128)
    .regex(/[A-Z]/, 'Include at least one uppercase letter')
    .regex(/[a-z]/, 'Include at least one lowercase letter')
    .regex(/[0-9]/, 'Include at least one number'),
});

export const mfaVerifySchema = z.object({
  code: z.string().trim().regex(/^\d{6}$/, 'Enter a valid 6-digit code'),
});

export const profileUpdateSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name must be at least 2 characters').max(80),
  monthlyIncome: z.number().finite().min(0).max(100_000_000),
  riskProfile: z.enum(['conservative', 'moderate', 'growth']),
});

export const preferencesUpdateSchema = z.object({
  theme: z.enum(['light', 'dark']).optional(),
  aiConsent: z.boolean().optional(),
  notifyNewTx: z.boolean().optional(),
  notifyReview: z.boolean().optional(),
  notifyBudget: z.boolean().optional(),
  notifyInsights: z.boolean().optional(),
});

export const goalCreateSchema = z.object({
  title: z.string().trim().min(2, 'Goal title is required').max(80),
  category: z.string().trim().min(2).max(40).default('Savings'),
  targetAmount: z.number().finite().positive('Target amount must be positive').max(500_000_000),
  currentAmount: z.number().finite().min(0).max(500_000_000).optional().default(0),
  targetDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date format'),
});

export const goalUpdateSchema = z.object({
  title: z.string().trim().min(2).max(80).optional(),
  category: z.string().trim().min(2).max(40).optional(),
  targetAmount: z.number().finite().positive().max(500_000_000).optional(),
  targetDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export const contributionCreateSchema = z.object({
  amount: z.number().finite().positive('Contribution must be greater than ₹0').max(100_000_000),
  note: z.string().trim().max(120).optional().default(''),
});

export const transactionCreateSchema = z.object({
  title: z.string().trim().min(1, 'Title is required').max(120),
  merchant: z.string().trim().max(80).optional(),
  amount: z.number().finite().positive('Amount must be greater than ₹0').max(100_000_000),
  category: z.string().trim().min(1).max(40),
  transactionType: z.enum(['expense', 'income']),
  paymentMethod: z.string().trim().max(32).optional().default('Manual'),
  transactionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date format'),
});

export const transactionCategoryUpdateSchema = z.object({
  category: z.string().trim().min(1).max(40),
  merchant: z.string().trim().min(1).max(80).optional(),
});

export const budgetUpsertSchema = z.object({
  category: z.enum(EXPENSE_CATEGORIES),
  monthlyLimit: z.number().finite().positive('Budget limit must be greater than ₹0').max(100_000_000),
});

export const budgetUpdateSchema = z.object({
  monthlyLimit: z.number().finite().positive('Budget limit must be greater than ₹0').max(100_000_000),
});

export const idParamSchema = z.string().trim().min(6).max(64).regex(/^[a-zA-Z0-9_-]+$/);

export const aiInsightsRequestSchema = z.object({
  question: z.string().trim().max(300).optional(),
  sipSummary: z
    .object({
      monthlyInvestment: z.number().finite().min(0).max(10_000_000),
      years: z.number().int().min(1).max(50),
      annualRate: z.number().finite().min(0).max(40),
    })
    .optional(),
  emiSummary: z
    .object({
      principal: z.number().finite().min(0).max(500_000_000),
      annualRate: z.number().finite().min(0).max(40),
      tenureMonths: z.number().int().min(1).max(480),
    })
    .optional(),
});

export const aiInsightResponseSchema = z.object({
  summary: z.string().min(10),
  spendingPatterns: z.array(z.string()).min(1).max(6),
  budgetImprovements: z.array(z.string()).min(1).max(6),
  unusualTrends: z.array(z.string()).min(1).max(5),
  savingsHabits: z.array(z.string()).min(1).max(6),
  sipAndEmiEducation: z.string().min(10),
});

// --- Automatic Transaction Tracker Schemas ---

export const androidIngestSchema = z.object({
  sender: z.string().trim().min(1).max(60),
  messageText: z.string().trim().min(8).max(600),
  receivedAt: z.string().trim().max(40).optional(),
  channel: z.enum(['sms_notification', 'upi_notification']).optional().default('sms_notification'),
});

export const statementParseSchema = z.object({
  fileName: z.string().trim().min(1).max(120),
  fileType: z.enum(['csv', 'pdf']),
  contentBase64OrText: z.string().min(1).max(512_000),
  useAiClassification: z.boolean().optional().default(true),
});

export const statementConfirmSchema = z.object({
  fileName: z.string().trim().min(1).max(120),
  fileType: z.enum(['csv', 'pdf']),
  entries: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(120),
        merchant: z.string().trim().min(1).max(80),
        amount: z.number().finite().positive().max(100_000_000),
        transactionType: z.enum(['expense', 'income']),
        transactionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        paymentMethod: z.string().trim().min(1).max(32),
        externalRefId: z.string().trim().max(80).nullable().optional(),
        category: z.string().trim().min(1).max(40),
        aiConfidence: z.number().min(0).max(1).optional(),
        aiExplanation: z.string().max(240).optional(),
        sendToReviewQueue: z.boolean().optional().default(false),
      })
    )
    .min(1)
    .max(200),
});

export const sourceConsentSchema = z.object({
  sourceType: z.enum(['account_aggregator', 'email_oauth', 'android_companion']),
  providerName: z.string().trim().min(2).max(60),
  durationDays: z.number().int().min(7).max(365).optional().default(90),
  selectedAccounts: z
    .array(
      z.object({
        institutionName: z.string().trim().min(2).max(80),
        accountMask: z.string().trim().min(2).max(20),
        accountType: z.string().trim().min(2).max(30),
      })
    )
    .max(10)
    .optional(),
});

export const sourceStatusUpdateSchema = z.object({
  status: z.enum(['connected', 'paused', 'disconnected']),
});

export const reviewResolveSchema = z.object({
  action: z.enum(['approve', 'reject']),
  category: z.string().trim().min(1).max(40).optional(),
  merchant: z.string().trim().min(1).max(80).optional(),
});

export const aiTransactionClassifyOutputSchema = z.object({
  classifications: z.array(
    z.object({
      index: z.number().int().min(0),
      predictedCategory: z.enum(SMART_TRANSACTION_CATEGORIES),
      confidence: z.number().min(0).max(1),
      explanation: z.string().min(4).max(220),
      transactionType: z.enum(['debit', 'credit']),
      needsReview: z.boolean(),
    })
  ),
});

export const deleteAccountSchema = z.object({
  password: z.string().min(1, 'Enter your current password to confirm account deletion').max(128),
});


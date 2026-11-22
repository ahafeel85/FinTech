import express from 'express';
import type { Request, Response, NextFunction, Express } from 'express';
import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import {
  createDatabase,
  createNotification,
  ensureDemoAccount,
  ensureUserTransactionSources,
  evaluateTransactionSideEffects,
  logAudit,
  seedIndianSampleData,
} from './db.ts';
import {
  SESSION_COOKIE_NAME,
  buildSessionCookie,
  clearSessionCookie,
  createRateLimiter,
  csrfProtectionMiddleware,
  generateOpaqueToken,
  generateTotpCode,
  generateTotpSecret,
  hashPassword,
  hashToken,
  parseCookies,
  securityHeadersMiddleware,
  verifyPassword,
  verifyTotpCode,
} from './security.ts';
import {
  classifyTransactionsWithGemini,
  generateFinancialInsights,
  isGeminiConfigured,
} from './ai.ts';
import {
  buildTransactionFingerprint,
  computeAutoTrackingSummary,
  findDuplicateMatch,
  getProviderEnvironmentStatus,
  parseAndroidFinancialMessage,
  parseCsvStatement,
  parsePdfStatement,
} from './ingestion.ts';
import {
  aiInsightsRequestSchema,
  androidIngestSchema,
  budgetUpdateSchema,
  budgetUpsertSchema,
  contributionCreateSchema,
  deleteAccountSchema,
  goalCreateSchema,
  goalUpdateSchema,
  idParamSchema,
  loginSchema,
  mfaVerifySchema,
  preferencesUpdateSchema,
  profileUpdateSchema,
  resetPasswordConfirmSchema,
  resetPasswordRequestSchema,
  reviewResolveSchema,
  signupSchema,
  sourceConsentSchema,
  sourceStatusUpdateSchema,
  statementConfirmSchema,
  statementParseSchema,
  transactionCategoryUpdateSchema,
  transactionCreateSchema,
  verifyEmailSchema,
} from '../lib/validations/schemas.ts';
import { paiseToRupees, rupeesToPaise } from '../lib/calculations/finance.ts';
import type {
  AuthUser,
  ExpenseCategory,
  SourceType,
  StatementPreviewItem,
} from '../lib/types.ts';
import { EXPENSE_CATEGORIES, SMART_TRANSACTION_CATEGORIES } from '../lib/types.ts';

export interface AuthedRequest extends Request {
  authUser?: AuthUser;
  sessionTokenHash?: string;
}

const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

function mapUserRow(row: {
  id: string;
  email: string;
  email_verified: number;
  mfa_enabled: number;
  is_demo: number;
  full_name: string;
  monthly_income_paise: number;
  risk_profile: string;
  theme: string;
  currency: string;
  ai_consent: number;
  notify_new_tx?: number;
  notify_review?: number;
  notify_budget?: number;
  notify_insights?: number;
}): AuthUser {
  return {
    id: row.id,
    email: row.email,
    emailVerified: row.email_verified === 1,
    mfaEnabled: row.mfa_enabled === 1,
    isDemo: row.is_demo === 1,
    fullName: row.full_name,
    monthlyIncome: paiseToRupees(row.monthly_income_paise),
    riskProfile: row.risk_profile as AuthUser['riskProfile'],
    theme: row.theme as AuthUser['theme'],
    currency: row.currency,
    aiConsent: row.ai_consent === 1,
    notificationPreferences: {
      notifyNewTx: (row.notify_new_tx ?? 1) === 1,
      notifyReview: (row.notify_review ?? 1) === 1,
      notifyBudget: (row.notify_budget ?? 1) === 1,
      notifyInsights: (row.notify_insights ?? 1) === 1,
    },
  };
}

function loadAuthUserById(db: DatabaseSync, userId: string): AuthUser | null {
  const row = db
    .prepare(
      `SELECT u.id, u.email, u.email_verified, u.mfa_enabled, u.is_demo,
              p.full_name, p.monthly_income_paise, p.risk_profile,
              pref.theme, pref.currency, pref.ai_consent,
              pref.notify_new_tx, pref.notify_review, pref.notify_budget, pref.notify_insights
       FROM users u
       JOIN profiles p ON p.id = u.id
       JOIN user_preferences pref ON pref.user_id = u.id
       WHERE u.id = ?`
    )
    .get(userId) as Parameters<typeof mapUserRow>[0] | undefined;

  return row ? mapUserRow(row) : null;
}

function createSessionForUser(db: DatabaseSync, userId: string, req: Request, res: Response): void {
  const rawToken = generateOpaqueToken(32);
  const tokenHash = hashToken(rawToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_SECONDS * 1000).toISOString();

  db.prepare(
    'INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run(crypto.randomUUID(), userId, tokenHash, expiresAt, now.toISOString());

  res.setHeader('Set-Cookie', buildSessionCookie(rawToken, req, SESSION_TTL_SECONDS));
}

export function createApp(options?: {
  dbPath?: string;
  disableRateLimit?: boolean;
}): { app: Express; db: DatabaseSync } {
  const db = createDatabase(options?.dbPath);
  ensureDemoAccount(db);

  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(securityHeadersMiddleware);
  app.use('/api/auto-tracking/import', express.json({ limit: '1mb' }));
  app.use(express.json({ limit: '64kb' }));
  app.use(csrfProtectionMiddleware);

  const makeLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxRequests: 30,
    disabled: options?.disableRateLimit,
  });
  const makeAiLimiter = createRateLimiter({
    windowMs: 10 * 60 * 1000,
    maxRequests: 10,
    disabled: options?.disableRateLimit,
  });
  const makeApiLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    maxRequests: 180,
    disabled: options?.disableRateLimit,
  });

  app.use('/api', makeApiLimiter('api'));

  const requireAuth = (req: AuthedRequest, res: Response, next: NextFunction) => {
    const cookies = parseCookies(req.headers.cookie);
    const rawCookie = cookies[SESSION_COOKIE_NAME];
    const bearer = req.headers.authorization?.startsWith('Bearer ')
      ? req.headers.authorization.slice(7).trim()
      : undefined;
    const rawToken = rawCookie || bearer;

    if (!rawToken) {
      return res.status(401).json({ error: 'Authentication required.' });
    }

    const tokenHash = hashToken(rawToken);
    const nowIso = new Date().toISOString();
    const sessionRow = db
      .prepare('SELECT user_id, expires_at FROM sessions WHERE token_hash = ?')
      .get(tokenHash) as { user_id: string; expires_at: string } | undefined;

    if (!sessionRow || sessionRow.expires_at <= nowIso) {
      if (sessionRow) {
        db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
      }
      res.setHeader('Set-Cookie', clearSessionCookie(req));
      return res.status(401).json({ error: 'Session expired. Please sign in again.' });
    }

    const user = loadAuthUserById(db, sessionRow.user_id);
    if (!user) {
      return res.status(401).json({ error: 'Account unavailable.' });
    }

    req.authUser = user;
    req.sessionTokenHash = tokenHash;
    next();
  };

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'artharise' });
  });

  // --- AUTHENTICATION ---

  app.post('/api/auth/signup', makeLimiter('auth_signup'), (req, res) => {
    const parsed = signupSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration data.' });
    }

    const { fullName, email, password, seedSampleData } = parsed.data;
    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
    if (existing) {
      return res.status(409).json({ error: 'Unable to register with this email address.' });
    }

    const userId = crypto.randomUUID();
    const now = new Date().toISOString();
    const verificationCode = String(crypto.randomInt(100000, 999999));

    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare(
        `INSERT INTO users (id, email, password_hash, email_verified, verification_code_hash, mfa_enabled, is_demo, created_at, updated_at)
         VALUES (?, ?, ?, 0, ?, 0, 0, ?, ?)`
      ).run(userId, email, hashPassword(password), hashToken(verificationCode), now, now);

      db.prepare(
        `INSERT INTO profiles (id, full_name, email, monthly_income_paise, risk_profile, created_at, updated_at)
         VALUES (?, ?, ?, 0, 'moderate', ?, ?)`
      ).run(userId, fullName, email, now, now);

      db.prepare(
        `INSERT INTO user_preferences (id, user_id, theme, currency, ai_consent, updated_at)
         VALUES (?, ?, 'light', 'INR', 0, ?)`
      ).run(crypto.randomUUID(), userId, now);

      if (seedSampleData) {
        seedIndianSampleData(db, userId);
      }

      ensureUserTransactionSources(db, userId);
      logAudit(db, userId, 'USER_REGISTERED', 'Account created with password hashing');
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    createSessionForUser(db, userId, req, res);
    const user = loadAuthUserById(db, userId);

    return res.status(201).json({
      user,
      verificationNotice: `Verification code generated for your new session: ${verificationCode}`,
    });
  });

  app.post('/api/auth/login', makeLimiter('auth_login'), (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid credentials.' });
    }

    const { email, password, totpCode } = parsed.data;
    const userRow = db
      .prepare('SELECT id, password_hash, mfa_enabled, mfa_secret FROM users WHERE email = ?')
      .get(email) as
      | { id: string; password_hash: string; mfa_enabled: number; mfa_secret: string | null }
      | undefined;

    if (!userRow || !verifyPassword(password, userRow.password_hash)) {
      if (userRow) {
        logAudit(db, userRow.id, 'USER_LOGIN_FAILED', 'Incorrect password attempt');
      }
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    if (userRow.mfa_enabled === 1) {
      if (!totpCode) {
        return res.status(200).json({ mfaRequired: true });
      }
      if (!userRow.mfa_secret || !verifyTotpCode(userRow.mfa_secret, totpCode)) {
        logAudit(db, userRow.id, 'USER_LOGIN_FAILED', 'Invalid TOTP MFA code attempt');
        return res.status(401).json({ error: 'Invalid authenticator code.' });
      }
    }

    createSessionForUser(db, userRow.id, req, res);
    logAudit(db, userRow.id, 'USER_LOGIN', userRow.mfa_enabled === 1 ? 'Signed in with MFA' : 'Signed in');
    const user = loadAuthUserById(db, userRow.id);
    return res.json({ user });
  });

  app.post('/api/auth/demo', makeLimiter('auth_demo'), (req, res) => {
    const demoId = ensureDemoAccount(db);
    createSessionForUser(db, demoId, req, res);
    logAudit(db, demoId, 'DEMO_LOGIN', 'Entered evaluation demo session');
    const user = loadAuthUserById(db, demoId);
    return res.json({ user });
  });

  app.post('/api/auth/logout', (req: AuthedRequest, res) => {
    const cookies = parseCookies(req.headers.cookie);
    const rawCookie = cookies[SESSION_COOKIE_NAME];
    if (rawCookie) {
      const tokenHash = hashToken(rawCookie);
      const session = db
        .prepare('SELECT user_id FROM sessions WHERE token_hash = ?')
        .get(tokenHash) as { user_id: string } | undefined;
      if (session) {
        logAudit(db, session.user_id, 'USER_LOGOUT', 'Session terminated');
      }
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    }
    res.setHeader('Set-Cookie', clearSessionCookie(req));
    res.json({ success: true });
  });

  app.get('/api/auth/session', (req, res) => {
    const cookies = parseCookies(req.headers.cookie);
    const rawToken = cookies[SESSION_COOKIE_NAME];
    if (!rawToken) {
      return res.json({ user: null });
    }
    const tokenHash = hashToken(rawToken);
    const nowIso = new Date().toISOString();
    const sessionRow = db
      .prepare('SELECT user_id, expires_at FROM sessions WHERE token_hash = ?')
      .get(tokenHash) as { user_id: string; expires_at: string } | undefined;

    if (!sessionRow || sessionRow.expires_at <= nowIso) {
      res.setHeader('Set-Cookie', clearSessionCookie(req));
      return res.json({ user: null });
    }

    const user = loadAuthUserById(db, sessionRow.user_id);
    return res.json({ user });
  });

  app.post('/api/auth/verify-email', requireAuth, (req: AuthedRequest, res) => {
    const parsed = verifyEmailSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid code.' });
    }

    const row = db
      .prepare('SELECT email_verified, verification_code_hash FROM users WHERE id = ?')
      .get(req.authUser!.id) as { email_verified: number; verification_code_hash: string | null } | undefined;

    if (!row) return res.status(404).json({ error: 'Account not found.' });
    if (row.email_verified === 1) {
      return res.json({ user: req.authUser });
    }

    const expectedHash = row.verification_code_hash;
    const providedHash = hashToken(parsed.data.code);
    const expectedBuf = expectedHash ? Buffer.from(expectedHash, 'utf8') : null;
    const providedBuf = Buffer.from(providedHash, 'utf8');
    if (
      !expectedBuf ||
      expectedBuf.length !== providedBuf.length ||
      !crypto.timingSafeEqual(expectedBuf, providedBuf)
    ) {
      return res.status(400).json({ error: 'Incorrect verification code.' });
    }

    db.prepare(
      'UPDATE users SET email_verified = 1, verification_code_hash = NULL, updated_at = ? WHERE id = ?'
    ).run(new Date().toISOString(), req.authUser!.id);
    logAudit(db, req.authUser!.id, 'EMAIL_VERIFIED', 'Verified account email');

    return res.json({ user: loadAuthUserById(db, req.authUser!.id) });
  });

  app.post('/api/auth/resend-verification', requireAuth, makeLimiter('auth_verify'), (req: AuthedRequest, res) => {
    const code = String(crypto.randomInt(100000, 999999));
    db.prepare('UPDATE users SET verification_code_hash = ?, updated_at = ? WHERE id = ?').run(
      hashToken(code),
      new Date().toISOString(),
      req.authUser!.id
    );
    logAudit(db, req.authUser!.id, 'VERIFICATION_RESENT', 'Generated new verification code');
    return res.json({
      message: 'New verification code issued for your session.',
      verificationNotice: `Verification code: ${code}`,
    });
  });

  app.post('/api/auth/reset-password/request', makeLimiter('auth_reset'), (req, res) => {
    const parsed = resetPasswordRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Please provide a valid email address.' });
    }
    const userRow = db
      .prepare('SELECT id FROM users WHERE email = ? AND is_demo = 0')
      .get(parsed.data.email) as { id: string } | undefined;

    if (userRow) {
      const rawToken = generateOpaqueToken(24);
      const now = new Date();
      const expiresAt = new Date(now.getTime() + 30 * 60 * 1000).toISOString();
      db.prepare(
        'INSERT INTO password_resets (id, user_id, token_hash, expires_at, used, created_at) VALUES (?, ?, ?, ?, 0, ?)'
      ).run(crypto.randomUUID(), userRow.id, hashToken(rawToken), expiresAt, now.toISOString());
      logAudit(db, userRow.id, 'PASSWORD_RESET_REQUESTED', 'Password reset token created');
    }

    // Constant generic response prevents email enumeration
    return res.json({
      message: 'If an account matches that email, password reset instructions have been queued.',
    });
  });

  app.post('/api/auth/reset-password/confirm', makeLimiter('auth_reset_confirm'), (req, res) => {
    const parsed = resetPasswordConfirmSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid reset payload.' });
    }

    const tokenHash = hashToken(parsed.data.token);
    const nowIso = new Date().toISOString();
    const row = db
      .prepare('SELECT id, user_id, expires_at, used FROM password_resets WHERE token_hash = ?')
      .get(tokenHash) as { id: string; user_id: string; expires_at: string; used: number } | undefined;

    if (!row || row.used === 1 || row.expires_at <= nowIso) {
      return res.status(400).json({ error: 'Reset token is invalid or expired.' });
    }

    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(
        hashPassword(parsed.data.newPassword),
        nowIso,
        row.user_id
      );
      db.prepare('UPDATE password_resets SET used = 1 WHERE id = ?').run(row.id);
      db.prepare('DELETE FROM sessions WHERE user_id = ?').run(row.user_id);
      logAudit(db, row.user_id, 'PASSWORD_RESET_COMPLETED', 'Password updated and sessions revoked');
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    return res.json({ message: 'Password updated successfully. Please sign in.' });
  });

  app.post('/api/auth/change-password', requireAuth, makeLimiter('auth_change_pw'), (req: AuthedRequest, res) => {
    if (req.authUser!.isDemo) {
      return res.status(403).json({ error: 'Password changes are disabled on the shared demo account.' });
    }
    const { currentPassword, newPassword } = req.body ?? {};
    if (typeof currentPassword !== 'string' || !currentPassword) {
      return res.status(400).json({ error: 'Current password is required.' });
    }
    const pwCheck = resetPasswordConfirmSchema.shape.newPassword.safeParse(newPassword);
    if (!pwCheck.success) {
      return res.status(400).json({ error: pwCheck.error.issues[0]?.message || 'New password does not meet requirements.' });
    }

    const row = db
      .prepare('SELECT password_hash FROM users WHERE id = ?')
      .get(req.authUser!.id) as { password_hash: string } | undefined;

    if (!row || !verifyPassword(currentPassword, row.password_hash)) {
      return res.status(401).json({ error: 'Current password is incorrect.' });
    }

    db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(
      hashPassword(pwCheck.data),
      new Date().toISOString(),
      req.authUser!.id
    );
    logAudit(db, req.authUser!.id, 'PASSWORD_CHANGED', 'Password updated by authenticated user');
    return res.json({ message: 'Password updated successfully.' });
  });

  app.post('/api/auth/mfa/setup', requireAuth, (req: AuthedRequest, res) => {
    if (req.authUser!.isDemo) {
      return res.status(403).json({ error: 'MFA setup is disabled on the shared demo account.' });
    }
    const secret = generateTotpSecret();
    db.prepare('UPDATE users SET mfa_secret = ?, updated_at = ? WHERE id = ?').run(
      secret,
      new Date().toISOString(),
      req.authUser!.id
    );
    const otpauthUri = `otpauth://totp/ArthaRise:${encodeURIComponent(req.authUser!.email)}?secret=${secret}&issuer=ArthaRise`;
    const currentCode = generateTotpCode(secret);
    return res.json({ secret, otpauthUri, previewCurrentCode: currentCode });
  });

  app.post('/api/auth/mfa/enable', requireAuth, (req: AuthedRequest, res) => {
    const parsed = mfaVerifySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid MFA code.' });
    }

    const row = db
      .prepare('SELECT mfa_secret FROM users WHERE id = ?')
      .get(req.authUser!.id) as { mfa_secret: string | null } | undefined;

    if (!row?.mfa_secret || !verifyTotpCode(row.mfa_secret, parsed.data.code)) {
      return res.status(400).json({ error: 'Authenticator code did not match. Please try again.' });
    }

    db.prepare('UPDATE users SET mfa_enabled = 1, updated_at = ? WHERE id = ?').run(
      new Date().toISOString(),
      req.authUser!.id
    );
    logAudit(db, req.authUser!.id, 'MFA_ENABLED', 'Two-factor authentication enabled');
    return res.json({ user: loadAuthUserById(db, req.authUser!.id) });
  });

  app.post('/api/auth/mfa/disable', requireAuth, (req: AuthedRequest, res) => {
    db.prepare('UPDATE users SET mfa_enabled = 0, mfa_secret = NULL, updated_at = ? WHERE id = ?').run(
      new Date().toISOString(),
      req.authUser!.id
    );
    logAudit(db, req.authUser!.id, 'MFA_DISABLED', 'Two-factor authentication disabled');
    return res.json({ user: loadAuthUserById(db, req.authUser!.id) });
  });

  // --- PROFILE & PREFERENCES ---

  app.get('/api/profile', requireAuth, (req: AuthedRequest, res) => {
    return res.json({ profile: req.authUser });
  });

  app.patch('/api/profile', requireAuth, (req: AuthedRequest, res) => {
    const parsed = profileUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid profile update.' });
    }

    const now = new Date().toISOString();
    db.prepare(
      'UPDATE profiles SET full_name = ?, monthly_income_paise = ?, risk_profile = ?, updated_at = ? WHERE id = ?'
    ).run(
      parsed.data.fullName,
      rupeesToPaise(parsed.data.monthlyIncome),
      parsed.data.riskProfile,
      now,
      req.authUser!.id
    );
    logAudit(db, req.authUser!.id, 'PROFILE_UPDATED', `Updated risk profile (${parsed.data.riskProfile})`);
    return res.json({ profile: loadAuthUserById(db, req.authUser!.id) });
  });

  app.get('/api/preferences', requireAuth, (req: AuthedRequest, res) => {
    return res.json({
      preferences: {
        theme: req.authUser!.theme,
        currency: req.authUser!.currency,
        aiConsent: req.authUser!.aiConsent,
        notificationPreferences: req.authUser!.notificationPreferences,
      },
    });
  });

  app.patch('/api/preferences', requireAuth, (req: AuthedRequest, res) => {
    const parsed = preferencesUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid preferences update.' });
    }

    const currPrefs = req.authUser!.notificationPreferences ?? {
      notifyNewTx: true,
      notifyReview: true,
      notifyBudget: true,
      notifyInsights: true,
    };

    const nextTheme = parsed.data.theme ?? req.authUser!.theme;
    const nextAiConsent =
      parsed.data.aiConsent !== undefined ? (parsed.data.aiConsent ? 1 : 0) : req.authUser!.aiConsent ? 1 : 0;
    const nextNotifyNewTx =
      parsed.data.notifyNewTx !== undefined ? (parsed.data.notifyNewTx ? 1 : 0) : currPrefs.notifyNewTx ? 1 : 0;
    const nextNotifyReview =
      parsed.data.notifyReview !== undefined ? (parsed.data.notifyReview ? 1 : 0) : currPrefs.notifyReview ? 1 : 0;
    const nextNotifyBudget =
      parsed.data.notifyBudget !== undefined ? (parsed.data.notifyBudget ? 1 : 0) : currPrefs.notifyBudget ? 1 : 0;
    const nextNotifyInsights =
      parsed.data.notifyInsights !== undefined ? (parsed.data.notifyInsights ? 1 : 0) : currPrefs.notifyInsights ? 1 : 0;

    db.prepare(
      `UPDATE user_preferences
       SET theme = ?, ai_consent = ?, notify_new_tx = ?, notify_review = ?, notify_budget = ?, notify_insights = ?, updated_at = ?
       WHERE user_id = ?`
    ).run(
      nextTheme,
      nextAiConsent,
      nextNotifyNewTx,
      nextNotifyReview,
      nextNotifyBudget,
      nextNotifyInsights,
      new Date().toISOString(),
      req.authUser!.id
    );
    if (parsed.data.aiConsent !== undefined) {
      logAudit(
        db,
        req.authUser!.id,
        'AI_CONSENT_UPDATED',
        parsed.data.aiConsent ? 'Enabled AI financial analysis consent' : 'Revoked AI financial analysis consent'
      );
    }

    return res.json({ user: loadAuthUserById(db, req.authUser!.id) });
  });

  // --- FINANCIAL GOALS & ATOMIC CONTRIBUTIONS ---

  app.get('/api/goals', requireAuth, (req: AuthedRequest, res) => {
    const goalsRows = db
      .prepare(
        `SELECT id, user_id, title, category, target_amount_paise, current_amount_paise, target_date, created_at, updated_at
         FROM financial_goals WHERE user_id = ? ORDER BY created_at DESC`
      )
      .all(req.authUser!.id) as Array<{
      id: string;
      user_id: string;
      title: string;
      category: string;
      target_amount_paise: number;
      current_amount_paise: number;
      target_date: string;
      created_at: string;
      updated_at: string;
    }>;

    const contribRows = db
      .prepare(
        `SELECT id, user_id, goal_id, amount_paise, note, created_at
         FROM goal_contributions WHERE user_id = ? ORDER BY created_at DESC LIMIT 50`
      )
      .all(req.authUser!.id) as Array<{
      id: string;
      user_id: string;
      goal_id: string;
      amount_paise: number;
      note: string;
      created_at: string;
    }>;

    return res.json({
      goals: goalsRows.map((g) => ({
        id: g.id,
        userId: g.user_id,
        title: g.title,
        category: g.category,
        targetAmount: paiseToRupees(g.target_amount_paise),
        currentAmount: paiseToRupees(g.current_amount_paise),
        targetDate: g.target_date,
        createdAt: g.created_at,
        updatedAt: g.updated_at,
      })),
      contributions: contribRows.map((c) => ({
        id: c.id,
        userId: c.user_id,
        goalId: c.goal_id,
        amount: paiseToRupees(c.amount_paise),
        note: c.note,
        createdAt: c.created_at,
      })),
    });
  });

  app.post('/api/goals', requireAuth, (req: AuthedRequest, res) => {
    const parsed = goalCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid goal payload.' });
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const targetPaise = rupeesToPaise(parsed.data.targetAmount);
    const currentPaise = rupeesToPaise(parsed.data.currentAmount ?? 0);

    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare(
        `INSERT INTO financial_goals (id, user_id, title, category, target_amount_paise, current_amount_paise, target_date, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        id,
        req.authUser!.id,
        parsed.data.title,
        parsed.data.category,
        targetPaise,
        currentPaise,
        parsed.data.targetDate,
        now,
        now
      );

      if (currentPaise > 0) {
        db.prepare(
          'INSERT INTO goal_contributions (id, user_id, goal_id, amount_paise, note, created_at) VALUES (?, ?, ?, ?, ?, ?)'
        ).run(crypto.randomUUID(), req.authUser!.id, id, currentPaise, 'Initial goal allocation', now);
      }

      logAudit(db, req.authUser!.id, 'GOAL_CREATED', `Created goal: ${parsed.data.title}`);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    return res.status(201).json({
      goal: {
        id,
        userId: req.authUser!.id,
        title: parsed.data.title,
        category: parsed.data.category,
        targetAmount: parsed.data.targetAmount,
        currentAmount: parsed.data.currentAmount ?? 0,
        targetDate: parsed.data.targetDate,
        createdAt: now,
        updatedAt: now,
      },
    });
  });

  app.patch('/api/goals/:id', requireAuth, (req: AuthedRequest, res) => {
    const idCheck = idParamSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      return res.status(400).json({ error: 'Invalid goal identifier.' });
    }

    const parsed = goalUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid goal update.' });
    }

    const existing = db
      .prepare('SELECT * FROM financial_goals WHERE id = ? AND user_id = ?')
      .get(idCheck.data, req.authUser!.id) as
      | {
          id: string;
          user_id: string;
          title: string;
          category: string;
          target_amount_paise: number;
          current_amount_paise: number;
          target_date: string;
          created_at: string;
        }
      | undefined;

    if (!existing) {
      return res.status(404).json({ error: 'Goal not found.' });
    }

    const now = new Date().toISOString();
    const nextTitle = parsed.data.title ?? existing.title;
    const nextCategory = parsed.data.category ?? existing.category;
    const nextTargetPaise =
      parsed.data.targetAmount !== undefined
        ? rupeesToPaise(parsed.data.targetAmount)
        : existing.target_amount_paise;
    const nextTargetDate = parsed.data.targetDate ?? existing.target_date;

    db.prepare(
      `UPDATE financial_goals SET title = ?, category = ?, target_amount_paise = ?, target_date = ?, updated_at = ?
       WHERE id = ? AND user_id = ?`
    ).run(nextTitle, nextCategory, nextTargetPaise, nextTargetDate, now, idCheck.data, req.authUser!.id);

    logAudit(db, req.authUser!.id, 'GOAL_UPDATED', `Updated goal: ${nextTitle}`);

    return res.json({
      goal: {
        id: existing.id,
        userId: existing.user_id,
        title: nextTitle,
        category: nextCategory,
        targetAmount: paiseToRupees(nextTargetPaise),
        currentAmount: paiseToRupees(existing.current_amount_paise),
        targetDate: nextTargetDate,
        createdAt: existing.created_at,
        updatedAt: now,
      },
    });
  });

  app.delete('/api/goals/:id', requireAuth, (req: AuthedRequest, res) => {
    const idCheck = idParamSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      return res.status(400).json({ error: 'Invalid goal identifier.' });
    }

    const result = db
      .prepare('DELETE FROM financial_goals WHERE id = ? AND user_id = ?')
      .run(idCheck.data, req.authUser!.id);

    if (result.changes === 0) {
      return res.status(404).json({ error: 'Goal not found.' });
    }

    logAudit(db, req.authUser!.id, 'GOAL_DELETED', `Deleted goal ${idCheck.data}`);
    return res.json({ success: true });
  });

  app.post('/api/goals/:id/contributions', requireAuth, (req: AuthedRequest, res) => {
    const idCheck = idParamSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      return res.status(400).json({ error: 'Invalid goal identifier.' });
    }

    const parsed = contributionCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid contribution.' });
    }

    const amountPaise = rupeesToPaise(parsed.data.amount);
    const now = new Date().toISOString();
    const contribId = crypto.randomUUID();

    db.exec('BEGIN IMMEDIATE');
    try {
      const goal = db
        .prepare('SELECT * FROM financial_goals WHERE id = ? AND user_id = ?')
        .get(idCheck.data, req.authUser!.id) as
        | {
            id: string;
            user_id: string;
            title: string;
            category: string;
            target_amount_paise: number;
            current_amount_paise: number;
            target_date: string;
            created_at: string;
          }
        | undefined;

      if (!goal) {
        db.exec('ROLLBACK');
        return res.status(404).json({ error: 'Goal not found.' });
      }

      const nextCurrentPaise = goal.current_amount_paise + amountPaise;

      db.prepare(
        'INSERT INTO goal_contributions (id, user_id, goal_id, amount_paise, note, created_at) VALUES (?, ?, ?, ?, ?, ?)'
      ).run(contribId, req.authUser!.id, goal.id, amountPaise, parsed.data.note, now);

      db.prepare(
        'UPDATE financial_goals SET current_amount_paise = ?, updated_at = ? WHERE id = ? AND user_id = ?'
      ).run(nextCurrentPaise, now, goal.id, req.authUser!.id);

      logAudit(db, req.authUser!.id, 'GOAL_CONTRIBUTION_ADDED', `Added contribution to ${goal.title}`);
      db.exec('COMMIT');

      return res.status(201).json({
        goal: {
          id: goal.id,
          userId: goal.user_id,
          title: goal.title,
          category: goal.category,
          targetAmount: paiseToRupees(goal.target_amount_paise),
          currentAmount: paiseToRupees(nextCurrentPaise),
          targetDate: goal.target_date,
          createdAt: goal.created_at,
          updatedAt: now,
        },
        contribution: {
          id: contribId,
          userId: req.authUser!.id,
          goalId: goal.id,
          amount: paiseToRupees(amountPaise),
          note: parsed.data.note,
          createdAt: now,
        },
      });
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  });

  // --- TRANSACTIONS ---

  app.get('/api/transactions', requireAuth, (req: AuthedRequest, res) => {
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const typeFilter = req.query.type === 'expense' || req.query.type === 'income' ? req.query.type : null;
    const reviewFilter =
      req.query.reviewStatus === 'verified' || req.query.reviewStatus === 'needs_review'
        ? req.query.reviewStatus
        : null;

    const rows = db
      .prepare(
        `SELECT id, user_id, title, merchant, amount_paise, category, transaction_type,
                payment_method, source_type, external_ref_id, ai_confidence, ai_explanation,
                review_status, transaction_date, created_at
         FROM transactions
         WHERE user_id = ? AND review_status != 'rejected'
         ORDER BY transaction_date DESC, created_at DESC LIMIT 400`
      )
      .all(req.authUser!.id) as Array<{
      id: string;
      user_id: string;
      title: string;
      merchant: string;
      amount_paise: number;
      category: string;
      transaction_type: 'expense' | 'income';
      payment_method: string;
      source_type: SourceType;
      external_ref_id: string | null;
      ai_confidence: number | null;
      ai_explanation: string | null;
      review_status: 'verified' | 'needs_review' | 'rejected';
      transaction_date: string;
      created_at: string;
    }>;

    const mapped = rows
      .filter((t) => {
        if (typeFilter && t.transaction_type !== typeFilter) return false;
        if (reviewFilter && t.review_status !== reviewFilter) return false;
        if (search) {
          const hay = `${t.title} ${t.merchant} ${t.category} ${t.payment_method}`.toLowerCase();
          if (!hay.includes(search)) return false;
        }
        return true;
      })
      .map((t) => ({
        id: t.id,
        userId: t.user_id,
        title: t.title,
        merchant: t.merchant || t.title,
        amount: paiseToRupees(t.amount_paise),
        category: t.category,
        transactionType: t.transaction_type,
        paymentMethod: t.payment_method || 'Manual',
        sourceType: t.source_type || 'manual',
        externalRefId: t.external_ref_id,
        aiConfidence: t.ai_confidence,
        aiExplanation: t.ai_explanation,
        reviewStatus: t.review_status || 'verified',
        transactionDate: t.transaction_date,
        createdAt: t.created_at,
      }));

    return res.json({ transactions: mapped });
  });

  app.post('/api/transactions', requireAuth, (req: AuthedRequest, res) => {
    const parsed = transactionCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid transaction.' });
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const amountPaise = rupeesToPaise(parsed.data.amount);
    const merchant = parsed.data.merchant?.trim() || parsed.data.title.slice(0, 60);
    const paymentMethod = parsed.data.paymentMethod || 'Manual';

    db.prepare(
      `INSERT INTO transactions
       (id, user_id, title, merchant, amount_paise, category, transaction_type, payment_method, source_type, review_status, transaction_date, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'manual', 'verified', ?, ?)`
    ).run(
      id,
      req.authUser!.id,
      parsed.data.title,
      merchant,
      amountPaise,
      parsed.data.category,
      parsed.data.transactionType,
      paymentMethod,
      parsed.data.transactionDate,
      now
    );

    evaluateTransactionSideEffects(db, req.authUser!.id, {
      id,
      title: parsed.data.title,
      merchant,
      amount: parsed.data.amount,
      category: parsed.data.category,
      transactionType: parsed.data.transactionType,
      transactionDate: parsed.data.transactionDate,
      sourceType: 'manual',
    });

    logAudit(db, req.authUser!.id, 'TRANSACTION_ADDED', `Logged ${parsed.data.transactionType}: ${parsed.data.category}`);

    return res.status(201).json({
      transaction: {
        id,
        userId: req.authUser!.id,
        title: parsed.data.title,
        merchant,
        amount: parsed.data.amount,
        category: parsed.data.category,
        transactionType: parsed.data.transactionType,
        paymentMethod,
        sourceType: 'manual' as const,
        reviewStatus: 'verified' as const,
        transactionDate: parsed.data.transactionDate,
        createdAt: now,
      },
    });
  });

  app.patch('/api/transactions/:id', requireAuth, (req: AuthedRequest, res) => {
    const idCheck = idParamSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      return res.status(400).json({ error: 'Invalid transaction identifier.' });
    }

    const parsed = transactionCategoryUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid transaction update.' });
    }

    const existing = db
      .prepare(
        `SELECT id, user_id, title, merchant, amount_paise, category, transaction_type,
                payment_method, source_type, external_ref_id, ai_confidence, ai_explanation,
                transaction_date, created_at
         FROM transactions WHERE id = ? AND user_id = ?`
      )
      .get(idCheck.data, req.authUser!.id) as
      | {
          id: string;
          user_id: string;
          title: string;
          merchant: string;
          amount_paise: number;
          category: string;
          transaction_type: 'expense' | 'income';
          payment_method: string;
          source_type: SourceType;
          external_ref_id: string | null;
          ai_confidence: number | null;
          ai_explanation: string | null;
          transaction_date: string;
          created_at: string;
        }
      | undefined;

    if (!existing) {
      return res.status(404).json({ error: 'Transaction not found.' });
    }

    const nextMerchant = parsed.data.merchant?.trim() || existing.merchant;
    db.prepare(
      `UPDATE transactions
       SET category = ?, merchant = ?, review_status = 'verified'
       WHERE id = ? AND user_id = ?`
    ).run(parsed.data.category, nextMerchant, existing.id, req.authUser!.id);

    logAudit(
      db,
      req.authUser!.id,
      'TRANSACTION_CATEGORY_UPDATED',
      `Updated ${existing.title} to ${parsed.data.category}`
    );

    return res.json({
      transaction: {
        id: existing.id,
        userId: existing.user_id,
        title: existing.title,
        merchant: nextMerchant,
        amount: paiseToRupees(existing.amount_paise),
        category: parsed.data.category,
        transactionType: existing.transaction_type,
        paymentMethod: existing.payment_method,
        sourceType: existing.source_type,
        externalRefId: existing.external_ref_id,
        aiConfidence: existing.ai_confidence,
        aiExplanation: existing.ai_explanation,
        reviewStatus: 'verified' as const,
        transactionDate: existing.transaction_date,
        createdAt: existing.created_at,
      },
    });
  });

  app.delete('/api/transactions/:id', requireAuth, (req: AuthedRequest, res) => {
    const idCheck = idParamSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      return res.status(400).json({ error: 'Invalid transaction identifier.' });
    }

    const result = db
      .prepare('DELETE FROM transactions WHERE id = ? AND user_id = ?')
      .run(idCheck.data, req.authUser!.id);

    if (result.changes === 0) {
      return res.status(404).json({ error: 'Transaction not found.' });
    }

    logAudit(db, req.authUser!.id, 'TRANSACTION_DELETED', `Deleted transaction ${idCheck.data}`);
    return res.json({ success: true });
  });

  // --- BUDGETS ---

  app.get('/api/budgets', requireAuth, (req: AuthedRequest, res) => {
    const rows = db
      .prepare(
        `SELECT id, user_id, category, monthly_limit_paise, created_at, updated_at
         FROM budgets WHERE user_id = ? ORDER BY category ASC`
      )
      .all(req.authUser!.id) as Array<{
      id: string;
      user_id: string;
      category: ExpenseCategory;
      monthly_limit_paise: number;
      created_at: string;
      updated_at: string;
    }>;

    return res.json({
      budgets: rows.map((b) => ({
        id: b.id,
        userId: b.user_id,
        category: b.category,
        monthlyLimit: paiseToRupees(b.monthly_limit_paise),
        createdAt: b.created_at,
        updatedAt: b.updated_at,
      })),
    });
  });

  app.post('/api/budgets', requireAuth, (req: AuthedRequest, res) => {
    const parsed = budgetUpsertSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid budget payload.' });
    }

    const now = new Date().toISOString();
    const limitPaise = rupeesToPaise(parsed.data.monthlyLimit);

    const existing = db
      .prepare('SELECT id, created_at FROM budgets WHERE user_id = ? AND category = ?')
      .get(req.authUser!.id, parsed.data.category) as { id: string; created_at: string } | undefined;

    if (existing) {
      db.prepare('UPDATE budgets SET monthly_limit_paise = ?, updated_at = ? WHERE id = ? AND user_id = ?').run(
        limitPaise,
        now,
        existing.id,
        req.authUser!.id
      );
      logAudit(db, req.authUser!.id, 'BUDGET_UPDATED', `Updated ${parsed.data.category} limit`);
      return res.json({
        budget: {
          id: existing.id,
          userId: req.authUser!.id,
          category: parsed.data.category,
          monthlyLimit: parsed.data.monthlyLimit,
          createdAt: existing.created_at,
          updatedAt: now,
        },
      });
    }

    const id = crypto.randomUUID();
    db.prepare(
      `INSERT INTO budgets (id, user_id, category, monthly_limit_paise, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(id, req.authUser!.id, parsed.data.category, limitPaise, now, now);

    logAudit(db, req.authUser!.id, 'BUDGET_CREATED', `Created ${parsed.data.category} budget`);
    return res.status(201).json({
      budget: {
        id,
        userId: req.authUser!.id,
        category: parsed.data.category,
        monthlyLimit: parsed.data.monthlyLimit,
        createdAt: now,
        updatedAt: now,
      },
    });
  });

  app.patch('/api/budgets/:id', requireAuth, (req: AuthedRequest, res) => {
    const idCheck = idParamSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      return res.status(400).json({ error: 'Invalid budget identifier.' });
    }

    const parsed = budgetUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid budget limit.' });
    }

    const existing = db
      .prepare('SELECT id, user_id, category, created_at FROM budgets WHERE id = ? AND user_id = ?')
      .get(idCheck.data, req.authUser!.id) as
      | { id: string; user_id: string; category: ExpenseCategory; created_at: string }
      | undefined;

    if (!existing) {
      return res.status(404).json({ error: 'Budget not found.' });
    }

    const now = new Date().toISOString();
    db.prepare('UPDATE budgets SET monthly_limit_paise = ?, updated_at = ? WHERE id = ? AND user_id = ?').run(
      rupeesToPaise(parsed.data.monthlyLimit),
      now,
      existing.id,
      req.authUser!.id
    );

    logAudit(db, req.authUser!.id, 'BUDGET_UPDATED', `Updated ${existing.category} limit`);
    return res.json({
      budget: {
        id: existing.id,
        userId: existing.user_id,
        category: existing.category,
        monthlyLimit: parsed.data.monthlyLimit,
        createdAt: existing.created_at,
        updatedAt: now,
      },
    });
  });

  app.delete('/api/budgets/:id', requireAuth, (req: AuthedRequest, res) => {
    const idCheck = idParamSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      return res.status(400).json({ error: 'Invalid budget identifier.' });
    }

    const result = db
      .prepare('DELETE FROM budgets WHERE id = ? AND user_id = ?')
      .run(idCheck.data, req.authUser!.id);

    if (result.changes === 0) {
      return res.status(404).json({ error: 'Budget not found.' });
    }
    return res.json({ success: true });
  });

  // --- SAMPLE DATA HELPER & AUDIT LOGS ---

  app.post('/api/demo-data/load', requireAuth, (req: AuthedRequest, res) => {
    seedIndianSampleData(db, req.authUser!.id);
    logAudit(db, req.authUser!.id, 'SAMPLE_DATA_LOADED', 'Loaded starter Indian household transactions and goals');
    return res.json({ user: loadAuthUserById(db, req.authUser!.id) });
  });

  app.get('/api/audit-logs', requireAuth, (req: AuthedRequest, res) => {
    const rows = db
      .prepare(
        'SELECT id, user_id, action, metadata, created_at FROM audit_logs WHERE user_id = ? ORDER BY created_at DESC LIMIT 40'
      )
      .all(req.authUser!.id) as Array<{
      id: string;
      user_id: string;
      action: string;
      metadata: string;
      created_at: string;
    }>;

    return res.json({
      logs: rows.map((r) => ({
        id: r.id,
        userId: r.user_id,
        action: r.action,
        metadata: r.metadata,
        createdAt: r.created_at,
      })),
    });
  });

  // --- GEMINI AI FINANCIAL INSIGHTS ---

  app.post('/api/ai/insights', requireAuth, makeAiLimiter('ai_insights'), async (req: AuthedRequest, res, next) => {
    try {
      if (!req.authUser!.aiConsent) {
        return res.status(403).json({
          error: 'Please enable AI Financial Insights consent before generating personalized insights.',
        });
      }

      const parsed = aiInsightsRequestSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        return res.status(400).json({ error: 'Invalid insights request parameters.' });
      }

      const currentMonthPrefix = new Date().toISOString().slice(0, 7);
      const txRows = db
        .prepare(
          `SELECT title, amount_paise, category, transaction_type, transaction_date
           FROM transactions WHERE user_id = ? ORDER BY transaction_date DESC LIMIT 200`
        )
        .all(req.authUser!.id) as Array<{
        title: string;
        amount_paise: number;
        category: string;
        transaction_type: 'expense' | 'income';
        transaction_date: string;
      }>;

      const monthRows = txRows.filter((t) => t.transaction_date.startsWith(currentMonthPrefix));
      const activeRows = monthRows.length > 0 ? monthRows : txRows;

      let monthlyIncomeInr = 0;
      let monthlyExpensesInr = 0;
      const categoryTotalsMap = new Map<string, number>();

      for (const cat of EXPENSE_CATEGORIES) {
        categoryTotalsMap.set(cat, 0);
      }

      for (const row of activeRows) {
        const amt = paiseToRupees(row.amount_paise);
        if (row.transaction_type === 'income') {
          monthlyIncomeInr += amt;
        } else {
          monthlyExpensesInr += amt;
          categoryTotalsMap.set(row.category, (categoryTotalsMap.get(row.category) ?? 0) + amt);
        }
      }

      if (monthlyIncomeInr === 0 && req.authUser!.monthlyIncome > 0) {
        monthlyIncomeInr = req.authUser!.monthlyIncome;
      }

      const savingsRatePercent =
        monthlyIncomeInr > 0
          ? Math.round(((monthlyIncomeInr - monthlyExpensesInr) / monthlyIncomeInr) * 100)
          : 0;

      const budgetsRows = db
        .prepare('SELECT category, monthly_limit_paise FROM budgets WHERE user_id = ?')
        .all(req.authUser!.id) as Array<{ category: string; monthly_limit_paise: number }>;
      const budgetMap = new Map(budgetsRows.map((b) => [b.category, paiseToRupees(b.monthly_limit_paise)]));

      const goalsRows = db
        .prepare('SELECT category, target_amount_paise, current_amount_paise FROM financial_goals WHERE user_id = ?')
        .all(req.authUser!.id) as Array<{
        category: string;
        target_amount_paise: number;
        current_amount_paise: number;
      }>;

      const report = await generateFinancialInsights({
        monthlyIncomeInr,
        monthlyExpensesInr,
        savingsRatePercent,
        riskProfile: req.authUser!.riskProfile,
        categoryTotals: Array.from(categoryTotalsMap.entries()).map(([category, spentInr]) => ({
          category,
          spentInr,
          budgetInr: budgetMap.get(category) ?? null,
        })),
        goalsSummary: goalsRows.map((g) => {
          const target = paiseToRupees(g.target_amount_paise);
          const current = paiseToRupees(g.current_amount_paise);
          return {
            category: g.category,
            progressPercent: target > 0 ? Math.min(100, Math.round((current / target) * 100)) : 0,
            remainingInr: Math.max(0, target - current),
          };
        }),
        recentExpenseLabels: activeRows
          .filter((r) => r.transaction_type === 'expense')
          .slice(0, 8)
          .map((r) => ({
            label: r.title,
            category: r.category,
            amountInr: paiseToRupees(r.amount_paise),
          })),
        userQuestion: parsed.data.question,
        sipSummary: parsed.data.sipSummary,
        emiSummary: parsed.data.emiSummary,
      });

      logAudit(db, req.authUser!.id, 'AI_INSIGHTS_GENERATED', 'Generated anonymized Gemini financial summary');
      return res.json({ report });
    } catch (err) {
      next(err);
    }
  });

  // --- AUTOMATIC TRANSACTION TRACKER ---

  app.get('/api/auto-tracking/overview', requireAuth, (req: AuthedRequest, res) => {
    const userId = req.authUser!.id;
    ensureUserTransactionSources(db, userId);
    const providerStatus = getProviderEnvironmentStatus();

    const sourceRows = db
      .prepare(
        `SELECT id, user_id, source_type, provider_name, display_label, status, last_synced_at, created_at, updated_at
         FROM transaction_sources WHERE user_id = ? ORDER BY created_at ASC`
      )
      .all(userId) as Array<{
      id: string;
      user_id: string;
      source_type: 'android_companion' | 'account_aggregator' | 'email_oauth' | 'statement_import';
      provider_name: string;
      display_label: string;
      status: 'connected' | 'paused' | 'disconnected' | 'requires_provider_config';
      last_synced_at: string | null;
      created_at: string;
      updated_at: string;
    }>;

    const sources = sourceRows.map((s) => {
      const providerConfigured =
        s.source_type === 'account_aggregator'
          ? providerStatus.accountAggregatorConfigured
          : s.source_type === 'email_oauth'
            ? providerStatus.emailOAuthConfigured
            : true;

      return {
        id: s.id,
        userId: s.user_id,
        sourceType: s.source_type,
        providerName: s.provider_name,
        displayLabel: s.display_label,
        status: !providerConfigured && s.status === 'disconnected' ? 'requires_provider_config' : s.status,
        providerConfigured,
        lastSyncedAt: s.last_synced_at,
        createdAt: s.created_at,
        updatedAt: s.updated_at,
      };
    });

    const accounts = db
      .prepare(
        `SELECT id, user_id, source_id, institution_name, account_mask, account_type, status, created_at
         FROM financial_accounts WHERE user_id = ? ORDER BY created_at DESC`
      )
      .all(userId) as Array<{
      id: string;
      user_id: string;
      source_id: string;
      institution_name: string;
      account_mask: string;
      account_type: string;
      status: string;
      created_at: string;
    }>;

    const consents = db
      .prepare(
        `SELECT id, user_id, source_id, consent_scope, duration_days, expires_at, revoked_at, created_at
         FROM integration_consents WHERE user_id = ? ORDER BY created_at DESC LIMIT 20`
      )
      .all(userId) as Array<{
      id: string;
      user_id: string;
      source_id: string;
      consent_scope: string;
      duration_days: number;
      expires_at: string;
      revoked_at: string | null;
      created_at: string;
    }>;

    const reviewRows = db
      .prepare(
        `SELECT id, user_id, source_type, raw_merchant, raw_description, amount_paise, transaction_type,
                transaction_date, payment_method, external_ref_id, predicted_category, ai_confidence,
                ai_explanation, reason, duplicate_of_tx_id, status, created_at
         FROM transaction_review_queue
         WHERE user_id = ? AND status = 'pending'
         ORDER BY created_at DESC LIMIT 100`
      )
      .all(userId) as Array<{
      id: string;
      user_id: string;
      source_type: SourceType;
      raw_merchant: string;
      raw_description: string;
      amount_paise: number;
      transaction_type: 'expense' | 'income';
      transaction_date: string;
      payment_method: string;
      external_ref_id: string | null;
      predicted_category: string;
      ai_confidence: number;
      ai_explanation: string;
      reason: 'low_confidence' | 'possible_duplicate' | 'ambiguous_import';
      duplicate_of_tx_id: string | null;
      status: 'pending' | 'approved' | 'rejected';
      created_at: string;
    }>;

    const syncLogs = db
      .prepare(
        `SELECT id, user_id, source_id, source_type, status, fetched_count, inserted_count,
                review_count, duplicate_count, message, created_at
         FROM transaction_sync_logs WHERE user_id = ? ORDER BY created_at DESC LIMIT 20`
      )
      .all(userId) as Array<{
      id: string;
      user_id: string;
      source_id: string | null;
      source_type: SourceType;
      status: 'success' | 'partial' | 'blocked' | 'error';
      fetched_count: number;
      inserted_count: number;
      review_count: number;
      duplicate_count: number;
      message: string;
      created_at: string;
    }>;

    return res.json({
      sources,
      accounts: accounts.map((a) => ({
        id: a.id,
        userId: a.user_id,
        sourceId: a.source_id,
        institutionName: a.institution_name,
        accountMask: a.account_mask,
        accountType: a.account_type,
        status: a.status,
        createdAt: a.created_at,
      })),
      consents: consents.map((c) => ({
        id: c.id,
        userId: c.user_id,
        sourceId: c.source_id,
        consentScope: c.consent_scope,
        durationDays: c.duration_days,
        expiresAt: c.expires_at,
        revokedAt: c.revoked_at,
        createdAt: c.created_at,
      })),
      reviewQueue: reviewRows.map((r) => ({
        id: r.id,
        userId: r.user_id,
        sourceType: r.source_type,
        rawMerchant: r.raw_merchant,
        rawDescription: r.raw_description,
        amount: paiseToRupees(r.amount_paise),
        transactionType: r.transaction_type,
        transactionDate: r.transaction_date,
        paymentMethod: r.payment_method,
        externalRefId: r.external_ref_id,
        predictedCategory: r.predicted_category,
        aiConfidence: r.ai_confidence,
        aiExplanation: r.ai_explanation,
        reason: r.reason,
        duplicateOfTxId: r.duplicate_of_tx_id,
        status: r.status,
        createdAt: r.created_at,
      })),
      syncLogs: syncLogs.map((l) => ({
        id: l.id,
        userId: l.user_id,
        sourceId: l.source_id,
        sourceType: l.source_type,
        status: l.status,
        fetchedCount: l.fetched_count,
        insertedCount: l.inserted_count,
        reviewCount: l.review_count,
        duplicateCount: l.duplicate_count,
        message: l.message,
        createdAt: l.created_at,
      })),
      summary: computeAutoTrackingSummary(db, userId),
      providerStatus,
      smartCategories: [...SMART_TRANSACTION_CATEGORIES],
    });
  });

  app.post('/api/auto-tracking/sources/consent', requireAuth, (req: AuthedRequest, res) => {
    const parsed = sourceConsentSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid consent payload.' });
    }

    const userId = req.authUser!.id;
    ensureUserTransactionSources(db, userId);
    const providerStatus = getProviderEnvironmentStatus();

    if (parsed.data.sourceType === 'account_aggregator' && !providerStatus.accountAggregatorConfigured) {
      return res.status(503).json({
        error:
          'Regulated Account Aggregator (FIU) credentials are not configured yet (AA_FIU_BASE_URL and AA_FIU_CLIENT_ID required). ArthaRise will not simulate a live bank link.',
        providerConfigured: false,
      });
    }
    if (parsed.data.sourceType === 'email_oauth' && !providerStatus.emailOAuthConfigured) {
      return res.status(503).json({
        error:
          'Read-only Email OAuth credentials are not configured yet (GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET required). Use Statement Upload or Android Companion in the meantime.',
        providerConfigured: false,
      });
    }

    const source = db
      .prepare('SELECT id FROM transaction_sources WHERE user_id = ? AND source_type = ?')
      .get(userId, parsed.data.sourceType) as { id: string } | undefined;

    if (!source) {
      return res.status(404).json({ error: 'Transaction source not found.' });
    }

    const now = new Date();
    const expiresAt = new Date(now.getTime() + parsed.data.durationDays * 86_400_000).toISOString();
    const nowIso = now.toISOString();
    const consentId = crypto.randomUUID();
    const consentScope =
      parsed.data.sourceType === 'account_aggregator'
        ? 'READ_ONLY_FIU_STATEMENTS'
        : parsed.data.sourceType === 'email_oauth'
          ? 'GMAIL_READONLY_BANK_ALERTS'
          : 'ANDROID_FINANCIAL_ALERTS_NO_OTP';

    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare(
        `UPDATE transaction_sources
         SET provider_name = ?, status = 'connected', updated_at = ?
         WHERE id = ? AND user_id = ?`
      ).run(parsed.data.providerName, nowIso, source.id, userId);

      db.prepare(
        `INSERT INTO integration_consents (id, user_id, source_id, consent_scope, duration_days, expires_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(consentId, userId, source.id, consentScope, parsed.data.durationDays, expiresAt, nowIso);

      if (parsed.data.selectedAccounts && parsed.data.selectedAccounts.length > 0) {
        const insertAcc = db.prepare(
          `INSERT INTO financial_accounts (id, user_id, source_id, institution_name, account_mask, account_type, status, created_at)
           VALUES (?, ?, ?, ?, ?, ?, 'active', ?)`
        );
        for (const acc of parsed.data.selectedAccounts) {
          insertAcc.run(
            crypto.randomUUID(),
            userId,
            source.id,
            acc.institutionName,
            acc.accountMask,
            acc.accountType,
            nowIso
          );
        }
      }

      logAudit(db, userId, 'SOURCE_CONSENT_GRANTED', `Granted ${consentScope} (${parsed.data.durationDays}d)`);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    return res.status(201).json({ success: true, consentId, expiresAt });
  });

  app.patch('/api/auto-tracking/sources/:sourceType/status', requireAuth, (req: AuthedRequest, res) => {
    const sourceType = req.params.sourceType;
    if (
      sourceType !== 'android_companion' &&
      sourceType !== 'account_aggregator' &&
      sourceType !== 'email_oauth' &&
      sourceType !== 'statement_import'
    ) {
      return res.status(400).json({ error: 'Invalid transaction source type.' });
    }

    const parsed = sourceStatusUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid status value.' });
    }

    const userId = req.authUser!.id;
    ensureUserTransactionSources(db, userId);
    const providerStatus = getProviderEnvironmentStatus();

    if (
      parsed.data.status === 'connected' &&
      ((sourceType === 'account_aggregator' && !providerStatus.accountAggregatorConfigured) ||
        (sourceType === 'email_oauth' && !providerStatus.emailOAuthConfigured))
    ) {
      return res.status(503).json({
        error: 'External provider credentials are not configured on the server.',
      });
    }

    const source = db
      .prepare('SELECT id FROM transaction_sources WHERE user_id = ? AND source_type = ?')
      .get(userId, sourceType) as { id: string } | undefined;

    if (!source) {
      return res.status(404).json({ error: 'Source record not found.' });
    }

    const nowIso = new Date().toISOString();
    db.exec('BEGIN IMMEDIATE');
    try {
      if (parsed.data.status === 'disconnected') {
        db.prepare(
          `UPDATE transaction_sources
           SET status = 'disconnected', sync_token_hash = NULL, updated_at = ?
           WHERE id = ? AND user_id = ?`
        ).run(nowIso, source.id, userId);

        db.prepare(
          `UPDATE integration_consents
           SET revoked_at = ?
           WHERE user_id = ? AND source_id = ? AND revoked_at IS NULL`
        ).run(nowIso, userId, source.id);

        db.prepare(
          `UPDATE financial_accounts
           SET status = 'revoked'
           WHERE user_id = ? AND source_id = ?`
        ).run(userId, source.id);
      } else {
        db.prepare(
          `UPDATE transaction_sources SET status = ?, updated_at = ? WHERE id = ? AND user_id = ?`
        ).run(parsed.data.status, nowIso, source.id, userId);
      }

      logAudit(db, userId, 'SOURCE_STATUS_CHANGED', `${sourceType} -> ${parsed.data.status}`);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    return res.json({ success: true, sourceType, status: parsed.data.status });
  });

  app.post('/api/auto-tracking/sources/android/token', requireAuth, (req: AuthedRequest, res) => {
    const userId = req.authUser!.id;
    ensureUserTransactionSources(db, userId);

    const source = db
      .prepare('SELECT id FROM transaction_sources WHERE user_id = ? AND source_type = ?')
      .get(userId, 'android_companion') as { id: string } | undefined;

    if (!source) {
      return res.status(404).json({ error: 'Android companion source unavailable.' });
    }

    const rawToken = `art_and_${generateOpaqueToken(24)}`;
    const tokenHash = hashToken(rawToken);
    const now = new Date();
    const nowIso = now.toISOString();
    const expiresAt = new Date(now.getTime() + 90 * 86_400_000).toISOString();

    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare(
        `UPDATE transaction_sources
         SET status = 'connected', sync_token_hash = ?, updated_at = ?
         WHERE id = ? AND user_id = ?`
      ).run(tokenHash, nowIso, source.id, userId);

      db.prepare(
        `INSERT INTO integration_consents (id, user_id, source_id, consent_scope, duration_days, expires_at, created_at)
         VALUES (?, ?, ?, 'ANDROID_FINANCIAL_ALERTS_NO_OTP', 90, ?, ?)`
      ).run(crypto.randomUUID(), userId, source.id, expiresAt, nowIso);

      logAudit(db, userId, 'ANDROID_COMPANION_TOKEN_ISSUED', 'Generated scoped Android companion sync token');
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    return res.status(201).json({
      companionToken: rawToken,
      permissionsRequired: [
        {
          permission: 'NotificationListenerService (or scoped SMS alert parser)',
          purpose: 'Reads only bank & UPI credit/debit alert notifications locally on device.',
        },
        {
          permission: 'Strictly Excluded Data',
          purpose: 'OTPs, UPI PINs, ATM PINs, CVVs, passwords, and personal chats are discarded on-device and blocked by server validation.',
        },
      ],
    });
  });

  app.post('/api/auto-tracking/ingest/android', async (req: AuthedRequest, res, next) => {
    try {
      const companionHeader =
        (typeof req.headers['x-companion-token'] === 'string' && req.headers['x-companion-token'].trim()) ||
        (req.headers.authorization?.startsWith('Bearer art_and_')
          ? req.headers.authorization.slice(7).trim()
          : '');

      let userId: string | null = null;
      let sourceRow: { id: string; status: string } | undefined;

      if (companionHeader) {
        const tokenHash = hashToken(companionHeader);
        const match = db
          .prepare(
            `SELECT id, user_id, status FROM transaction_sources
             WHERE source_type = 'android_companion' AND sync_token_hash = ?`
          )
          .get(tokenHash) as { id: string; user_id: string; status: string } | undefined;

        if (!match) {
          return res.status(401).json({ error: 'Invalid or revoked Android companion token.' });
        }
        userId = match.user_id;
        sourceRow = { id: match.id, status: match.status };
      } else {
        // Fallback to HttpOnly session cookie for logged-in companion payload testing
        const cookies = parseCookies(req.headers.cookie);
        const rawCookie = cookies[SESSION_COOKIE_NAME];
        if (!rawCookie) {
          return res.status(401).json({ error: 'Authentication or companion token required.' });
        }
        const sessionRow = db
          .prepare('SELECT user_id, expires_at FROM sessions WHERE token_hash = ?')
          .get(hashToken(rawCookie)) as { user_id: string; expires_at: string } | undefined;

        if (!sessionRow || sessionRow.expires_at <= new Date().toISOString()) {
          return res.status(401).json({ error: 'Session expired. Please sign in again.' });
        }
        userId = sessionRow.user_id;
        ensureUserTransactionSources(db, userId);
        sourceRow = db
          .prepare(
            `SELECT id, status FROM transaction_sources
             WHERE user_id = ? AND source_type = 'android_companion'`
          )
          .get(userId) as { id: string; status: string } | undefined;
      }

      if (!userId || !sourceRow) {
        return res.status(404).json({ error: 'Android companion integration not initialized.' });
      }

      if (sourceRow.status === 'paused') {
        return res.status(403).json({
          error: 'Android transaction synchronization is currently paused. Resume sync to ingest alerts.',
        });
      }
      if (sourceRow.status !== 'connected') {
        return res.status(403).json({
          error: 'Android companion sync is disconnected. Connect and authorize companion sync first.',
        });
      }

      const parsed = androidIngestSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid Android alert payload.' });
      }

      const authUser = loadAuthUserById(db, userId);
      if (!authUser) {
        return res.status(401).json({ error: 'Account unavailable.' });
      }

      let extracted;
      try {
        extracted = parseAndroidFinancialMessage(
          parsed.data.sender,
          parsed.data.messageText,
          parsed.data.receivedAt
        );
      } catch (err) {
        if ((err as Error).message === 'SENSITIVE_MESSAGE_BLOCKED') {
          db.prepare(
            `INSERT INTO transaction_sync_logs
             (id, user_id, source_id, source_type, status, fetched_count, inserted_count, review_count, duplicate_count, message, created_at)
             VALUES (?, ?, ?, 'android_companion', 'blocked', 1, 0, 0, 0, 'Blocked sensitive OTP/PIN message before storage', ?)`
          ).run(crypto.randomUUID(), userId, sourceRow.id, new Date().toISOString());

          return res.status(422).json({
            error:
              'Message rejected: OTPs, UPI PINs, passwords, and sensitive verification messages are strictly blocked and never stored.',
          });
        }
        throw err;
      }

      if (!extracted) {
        return res.status(422).json({
          error: 'No valid financial debit or credit transaction found in the message.',
        });
      }

      const fingerprint = buildTransactionFingerprint({
        transactionDate: extracted.transactionDate,
        transactionType: extracted.transactionType,
        amount: extracted.amount,
        merchant: extracted.merchant,
        externalRefId: extracted.externalRefId,
      });

      const dup = findDuplicateMatch(db, userId, {
        transactionDate: extracted.transactionDate,
        transactionType: extracted.transactionType,
        amount: extracted.amount,
        merchant: extracted.merchant,
        externalRefId: extracted.externalRefId,
        fingerprint,
      });

      const nowIso = new Date().toISOString();

      if (dup.status === 'exact_duplicate') {
        db.prepare(
          `INSERT INTO transaction_sync_logs
           (id, user_id, source_id, source_type, status, fetched_count, inserted_count, review_count, duplicate_count, message, created_at)
           VALUES (?, ?, ?, 'android_companion', 'success', 1, 0, 0, 1, 'Skipped duplicate Android transaction', ?)`
        ).run(crypto.randomUUID(), userId, sourceRow.id, nowIso);

        return res.json({
          outcome: 'duplicate_skipped',
          message: 'Duplicate transaction detected and skipped safely.',
          duplicateOfTxId: dup.duplicateOfTxId,
        });
      }

      let predictedCategory = extracted.transactionType === 'income' ? 'Salary & Income' : 'Other';
      let aiConfidence = 0.55;
      let aiExplanation = 'AI auto-classification disabled or unconfigured — queued for category confirmation.';
      let needsReview = true;

      if (authUser.aiConsent && isGeminiConfigured()) {
        try {
          const [classified] = await classifyTransactionsWithGemini([
            {
              index: 0,
              merchant: extracted.merchant,
              description: extracted.title,
              amount: extracted.amount,
              transactionType: extracted.transactionType,
              paymentMethod: extracted.paymentMethod,
              transactionDate: extracted.transactionDate,
            },
          ]);
          if (classified) {
            predictedCategory = classified.predictedCategory;
            aiConfidence = classified.confidence;
            aiExplanation = classified.explanation;
            needsReview = classified.needsReview;
          }
        } catch {
          aiExplanation = 'Gemini classification temporarily unavailable — queued for review.';
          needsReview = true;
        }
      }

      if (dup.status === 'possible_duplicate' || needsReview) {
        const reviewId = crypto.randomUUID();
        const reason = dup.status === 'possible_duplicate' ? 'possible_duplicate' : 'low_confidence';
        db.prepare(
          `INSERT INTO transaction_review_queue
           (id, user_id, source_type, raw_merchant, raw_description, amount_paise, transaction_type,
            transaction_date, payment_method, external_ref_id, fingerprint, predicted_category,
            ai_confidence, ai_explanation, reason, duplicate_of_tx_id, status, created_at)
           VALUES (?, ?, 'android_companion', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`
        ).run(
          reviewId,
          userId,
          extracted.merchant,
          extracted.title,
          rupeesToPaise(extracted.amount),
          extracted.transactionType,
          extracted.transactionDate,
          extracted.paymentMethod,
          extracted.externalRefId,
          fingerprint,
          predictedCategory,
          aiConfidence,
          aiExplanation,
          reason,
          dup.duplicateOfTxId,
          nowIso
        );

        db.prepare(
          'UPDATE transaction_sources SET last_synced_at = ?, updated_at = ? WHERE id = ? AND user_id = ?'
        ).run(nowIso, nowIso, sourceRow.id, userId);

        db.prepare(
          `INSERT INTO transaction_sync_logs
           (id, user_id, source_id, source_type, status, fetched_count, inserted_count, review_count, duplicate_count, message, created_at)
           VALUES (?, ?, ?, 'android_companion', 'partial', 1, 0, 1, 0, ?, ?)`
        ).run(
          crypto.randomUUID(),
          userId,
          sourceRow.id,
          reason === 'possible_duplicate'
            ? 'Possible duplicate routed to Review Queue'
            : 'Low-confidence transaction routed to Review Queue',
          nowIso
        );

        if (authUser.notificationPreferences?.notifyReview !== false) {
          createNotification(
            db,
            userId,
            'review_required',
            'Transaction Needs Confirmation',
            `${extracted.merchant} (₹${extracted.amount.toLocaleString('en-IN')}) needs confirmation in Review Queue.`,
            reviewId
          );
        }

        return res.status(202).json({
          outcome: 'queued_for_review',
          reviewItemId: reviewId,
          reason,
          predictedCategory,
          aiConfidence,
        });
      }

      const txId = crypto.randomUUID();
      db.prepare(
        `INSERT INTO transactions
         (id, user_id, title, merchant, amount_paise, category, transaction_type, payment_method,
          source_type, source_id, external_ref_id, fingerprint, ai_confidence, ai_explanation,
          review_status, transaction_date, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'android_companion', ?, ?, ?, ?, ?, 'verified', ?, ?)`
      ).run(
        txId,
        userId,
        extracted.title,
        extracted.merchant,
        rupeesToPaise(extracted.amount),
        predictedCategory,
        extracted.transactionType,
        extracted.paymentMethod,
        sourceRow.id,
        extracted.externalRefId,
        fingerprint,
        aiConfidence,
        aiExplanation,
        extracted.transactionDate,
        nowIso
      );

      db.prepare(
        'UPDATE transaction_sources SET last_synced_at = ?, updated_at = ? WHERE id = ? AND user_id = ?'
      ).run(nowIso, nowIso, sourceRow.id, userId);

      db.prepare(
        `INSERT INTO transaction_sync_logs
         (id, user_id, source_id, source_type, status, fetched_count, inserted_count, review_count, duplicate_count, message, created_at)
         VALUES (?, ?, ?, 'android_companion', 'success', 1, 1, 0, 0, ?, ?)`
      ).run(crypto.randomUUID(), userId, sourceRow.id, `Imported ${extracted.merchant}`, nowIso);

      evaluateTransactionSideEffects(db, userId, {
        id: txId,
        title: extracted.title,
        merchant: extracted.merchant,
        amount: extracted.amount,
        category: predictedCategory,
        transactionType: extracted.transactionType,
        transactionDate: extracted.transactionDate,
        sourceType: 'android_companion',
      });

      logAudit(db, userId, 'ANDROID_TX_INGESTED', `Auto-tracked ${extracted.merchant} (${predictedCategory})`);

      return res.status(201).json({
        outcome: 'imported',
        transaction: {
          id: txId,
          userId,
          title: extracted.title,
          merchant: extracted.merchant,
          amount: extracted.amount,
          category: predictedCategory,
          transactionType: extracted.transactionType,
          paymentMethod: extracted.paymentMethod,
          sourceType: 'android_companion',
          externalRefId: extracted.externalRefId,
          aiConfidence,
          aiExplanation,
          reviewStatus: 'verified',
          transactionDate: extracted.transactionDate,
          createdAt: nowIso,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/auto-tracking/import/parse', requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const parsed = statementParseSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid statement upload.' });
      }

      const rawRows =
        parsed.data.fileType === 'csv'
          ? parseCsvStatement(parsed.data.contentBase64OrText)
          : parsePdfStatement(parsed.data.contentBase64OrText);

      if (rawRows.length === 0) {
        return res.status(400).json({ error: 'No valid transaction rows were found in the uploaded file.' });
      }

      const aiMap = new Map<
        number,
        {
          predictedCategory: string;
          confidence: number;
          explanation: string;
          needsReview: boolean;
        }
      >();

      if (parsed.data.useAiClassification && req.authUser!.aiConsent && isGeminiConfigured()) {
        for (let offset = 0; offset < rawRows.length; offset += 40) {
          const chunk = rawRows.slice(offset, offset + 40);
          try {
            const results = await classifyTransactionsWithGemini(
              chunk.map((row, idx) => ({
                index: offset + idx,
                merchant: row.merchant,
                description: row.title,
                amount: row.amount,
                transactionType: row.transactionType,
                paymentMethod: row.paymentMethod,
                transactionDate: row.transactionDate,
              }))
            );
            for (const c of results) {
              aiMap.set(c.index, {
                predictedCategory: c.predictedCategory,
                confidence: c.confidence,
                explanation: c.explanation,
                needsReview: c.needsReview,
              });
            }
          } catch {
            // Leave remaining chunk rows marked for manual review
          }
        }
      }

      const entries: StatementPreviewItem[] = rawRows.map((row, idx) => {
        const fingerprint = buildTransactionFingerprint({
          transactionDate: row.transactionDate,
          transactionType: row.transactionType,
          amount: row.amount,
          merchant: row.merchant,
          externalRefId: row.externalRefId,
        });
        const dup = findDuplicateMatch(db, req.authUser!.id, {
          transactionDate: row.transactionDate,
          transactionType: row.transactionType,
          amount: row.amount,
          merchant: row.merchant,
          externalRefId: row.externalRefId,
          fingerprint,
        });

        const ai = aiMap.get(idx);
        const defaultCategory = row.transactionType === 'income' ? 'Salary & Income' : 'Other';
        const predictedCategory = ai?.predictedCategory || defaultCategory;
        const aiConfidence = ai?.confidence ?? 0.5;
        const aiExplanation =
          ai?.explanation ||
          (req.authUser!.aiConsent && !isGeminiConfigured()
            ? 'Gemini API key not configured — verify category before importing.'
            : 'Verify category before confirming import.');

        return {
          rowIndex: row.rowIndex,
          title: row.title,
          merchant: row.merchant,
          amount: row.amount,
          transactionType: row.transactionType,
          transactionDate: row.transactionDate,
          paymentMethod: row.paymentMethod,
          externalRefId: row.externalRefId,
          predictedCategory,
          aiConfidence,
          aiExplanation,
          needsReview: Boolean(row.ambiguous || ai?.needsReview || !ai || dup.status === 'possible_duplicate'),
          duplicateStatus: dup.status,
          duplicateOfTxId: dup.duplicateOfTxId,
        };
      });

      return res.json({
        entries,
        count: entries.length,
        aiUsed: aiMap.size > 0,
      });
    } catch (err) {
      return res.status(400).json({ error: (err as Error).message || 'Unable to parse statement.' });
    }
  });

  app.post('/api/auto-tracking/import/confirm', requireAuth, (req: AuthedRequest, res) => {
    const parsed = statementConfirmSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid import entries.' });
    }

    const userId = req.authUser!.id;
    ensureUserTransactionSources(db, userId);
    const sourceRow = db
      .prepare("SELECT id FROM transaction_sources WHERE user_id = ? AND source_type = 'statement_import'")
      .get(userId) as { id: string } | undefined;

    const sourceType: SourceType = parsed.data.fileType === 'csv' ? 'csv_import' : 'pdf_import';
    const nowIso = new Date().toISOString();

    let insertedCount = 0;
    let reviewCount = 0;
    let duplicateCount = 0;

    const insertedForEffects: Array<{
      id: string;
      title: string;
      merchant: string;
      amount: number;
      category: string;
      transactionType: 'expense' | 'income';
      transactionDate: string;
      sourceType: string;
    }> = [];

    db.exec('BEGIN IMMEDIATE');
    try {
      for (const entry of parsed.data.entries) {
        const fingerprint = buildTransactionFingerprint({
          transactionDate: entry.transactionDate,
          transactionType: entry.transactionType,
          amount: entry.amount,
          merchant: entry.merchant,
          externalRefId: entry.externalRefId,
        });

        const dup = findDuplicateMatch(db, userId, {
          transactionDate: entry.transactionDate,
          transactionType: entry.transactionType,
          amount: entry.amount,
          merchant: entry.merchant,
          externalRefId: entry.externalRefId,
          fingerprint,
        });

        if (dup.status === 'exact_duplicate') {
          duplicateCount++;
          continue;
        }

        if (entry.sendToReviewQueue || dup.status === 'possible_duplicate') {
          db.prepare(
            `INSERT INTO transaction_review_queue
             (id, user_id, source_type, raw_merchant, raw_description, amount_paise, transaction_type,
              transaction_date, payment_method, external_ref_id, fingerprint, predicted_category,
              ai_confidence, ai_explanation, reason, duplicate_of_tx_id, status, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`
          ).run(
            crypto.randomUUID(),
            userId,
            sourceType,
            entry.merchant,
            entry.title,
            rupeesToPaise(entry.amount),
            entry.transactionType,
            entry.transactionDate,
            entry.paymentMethod,
            entry.externalRefId ?? null,
            fingerprint,
            entry.category,
            entry.aiConfidence ?? 0.6,
            entry.aiExplanation ?? 'Flagged during statement import review',
            dup.status === 'possible_duplicate' ? 'possible_duplicate' : 'ambiguous_import',
            dup.duplicateOfTxId,
            nowIso
          );
          reviewCount++;
          continue;
        }

        const txId = crypto.randomUUID();
        db.prepare(
          `INSERT INTO transactions
           (id, user_id, title, merchant, amount_paise, category, transaction_type, payment_method,
            source_type, source_id, external_ref_id, fingerprint, ai_confidence, ai_explanation,
            review_status, transaction_date, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'verified', ?, ?)`
        ).run(
          txId,
          userId,
          entry.title,
          entry.merchant,
          rupeesToPaise(entry.amount),
          entry.category,
          entry.transactionType,
          entry.paymentMethod,
          sourceType,
          sourceRow?.id ?? null,
          entry.externalRefId ?? null,
          fingerprint,
          entry.aiConfidence ?? null,
          entry.aiExplanation ?? null,
          entry.transactionDate,
          nowIso
        );
        insertedCount++;
        insertedForEffects.push({
          id: txId,
          title: entry.title,
          merchant: entry.merchant,
          amount: entry.amount,
          category: entry.category,
          transactionType: entry.transactionType,
          transactionDate: entry.transactionDate,
          sourceType,
        });
      }

      if (sourceRow) {
        db.prepare(
          'UPDATE transaction_sources SET last_synced_at = ?, updated_at = ? WHERE id = ? AND user_id = ?'
        ).run(nowIso, nowIso, sourceRow.id, userId);
      }

      db.prepare(
        `INSERT INTO transaction_sync_logs
         (id, user_id, source_id, source_type, status, fetched_count, inserted_count, review_count, duplicate_count, message, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        crypto.randomUUID(),
        userId,
        sourceRow?.id ?? null,
        sourceType,
        reviewCount > 0 ? 'partial' : 'success',
        parsed.data.entries.length,
        insertedCount,
        reviewCount,
        duplicateCount,
        `Imported ${parsed.data.fileName}: ${insertedCount} added, ${reviewCount} review, ${duplicateCount} duplicates skipped`,
        nowIso
      );

      logAudit(
        db,
        userId,
        'STATEMENT_IMPORTED',
        `${parsed.data.fileName} (${insertedCount} added, ${reviewCount} queued, ${duplicateCount} skipped)`
      );

      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    for (const tx of insertedForEffects) {
      evaluateTransactionSideEffects(db, userId, tx);
    }

    if (reviewCount > 0 && req.authUser!.notificationPreferences?.notifyReview !== false) {
      createNotification(
        db,
        userId,
        'review_required',
        'Statement Entries Need Review',
        `${reviewCount} statement entries require your confirmation in the Review Queue.`,
        null
      );
    }

    return res.status(201).json({
      insertedCount,
      reviewCount,
      duplicateCount,
    });
  });

  app.post('/api/auto-tracking/analyze', requireAuth, makeAiLimiter('ai_classify'), async (req: AuthedRequest, res, next) => {
    try {
      if (!req.authUser!.aiConsent) {
        return res.status(403).json({
          error: 'Enable AI consent in Privacy & Security or Insights before running AI transaction analysis.',
        });
      }

      const rows = db
        .prepare(
          `SELECT id, title, merchant, amount_paise, transaction_type, payment_method, transaction_date
           FROM transactions
           WHERE user_id = ? AND review_status != 'rejected'
           ORDER BY transaction_date DESC, created_at DESC LIMIT 25`
        )
        .all(req.authUser!.id) as Array<{
        id: string;
        title: string;
        merchant: string;
        amount_paise: number;
        transaction_type: 'expense' | 'income';
        payment_method: string;
        transaction_date: string;
      }>;

      if (rows.length === 0) {
        return res.json({ updatedCount: 0, classifications: [] });
      }

      const results = await classifyTransactionsWithGemini(
        rows.map((r, idx) => ({
          index: idx,
          merchant: r.merchant || r.title,
          description: r.title,
          amount: paiseToRupees(r.amount_paise),
          transactionType: r.transaction_type,
          paymentMethod: r.payment_method || 'Manual',
          transactionDate: r.transaction_date,
        }))
      );

      const updateStmt = db.prepare(
        `UPDATE transactions
         SET category = ?, ai_confidence = ?, ai_explanation = ?, review_status = ?
         WHERE id = ? AND user_id = ?`
      );

      let updatedCount = 0;
      for (const c of results) {
        const target = rows[c.index];
        if (!target) continue;
        updateStmt.run(
          c.predictedCategory,
          c.confidence,
          c.explanation,
          c.needsReview ? 'needs_review' : 'verified',
          target.id,
          req.authUser!.id
        );
        updatedCount++;
      }

      logAudit(db, req.authUser!.id, 'AI_TRANSACTIONS_CLASSIFIED', `Classified ${updatedCount} ledger transactions`);

      return res.json({ updatedCount, classifications: results });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/auto-tracking/review/:id/resolve', requireAuth, (req: AuthedRequest, res) => {
    const idCheck = idParamSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      return res.status(400).json({ error: 'Invalid review item identifier.' });
    }

    const parsed = reviewResolveSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid review action.' });
    }

    const userId = req.authUser!.id;
    const item = db
      .prepare('SELECT * FROM transaction_review_queue WHERE id = ? AND user_id = ? AND status = ?')
      .get(idCheck.data, userId, 'pending') as
      | {
          id: string;
          user_id: string;
          source_type: SourceType;
          raw_merchant: string;
          raw_description: string;
          amount_paise: number;
          transaction_type: 'expense' | 'income';
          transaction_date: string;
          payment_method: string;
          external_ref_id: string | null;
          fingerprint: string | null;
          predicted_category: string;
          ai_confidence: number;
          ai_explanation: string;
          reason: string;
        }
      | undefined;

    if (!item) {
      return res.status(404).json({ error: 'Pending review item not found.' });
    }

    if (parsed.data.action === 'reject') {
      db.prepare("UPDATE transaction_review_queue SET status = 'rejected' WHERE id = ? AND user_id = ?").run(
        item.id,
        userId
      );
      logAudit(db, userId, 'REVIEW_ITEM_REJECTED', `Rejected queued transaction: ${item.raw_merchant}`);
      return res.json({ status: 'rejected' });
    }

    const finalCategory = parsed.data.category || item.predicted_category;
    const finalMerchant = parsed.data.merchant || item.raw_merchant;
    const txId = crypto.randomUUID();
    const nowIso = new Date().toISOString();

    // If the user explicitly overrides a possible duplicate, store a distinct fingerprint to allow deliberate confirmation
    const safeFingerprint =
      item.reason === 'possible_duplicate' ? null : item.fingerprint;

    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare(
        `INSERT INTO transactions
         (id, user_id, title, merchant, amount_paise, category, transaction_type, payment_method,
          source_type, external_ref_id, fingerprint, ai_confidence, ai_explanation,
          review_status, transaction_date, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'verified', ?, ?)`
      ).run(
        txId,
        userId,
        item.raw_description,
        finalMerchant,
        item.amount_paise,
        finalCategory,
        item.transaction_type,
        item.payment_method,
        item.source_type,
        item.external_ref_id,
        safeFingerprint,
        item.ai_confidence,
        item.ai_explanation,
        item.transaction_date,
        nowIso
      );

      db.prepare("UPDATE transaction_review_queue SET status = 'approved' WHERE id = ? AND user_id = ?").run(
        item.id,
        userId
      );

      logAudit(db, userId, 'REVIEW_ITEM_APPROVED', `Approved ${finalMerchant} under ${finalCategory}`);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    const amountInr = paiseToRupees(item.amount_paise);
    evaluateTransactionSideEffects(db, userId, {
      id: txId,
      title: item.raw_description,
      merchant: finalMerchant,
      amount: amountInr,
      category: finalCategory,
      transactionType: item.transaction_type,
      transactionDate: item.transaction_date,
      sourceType: item.source_type,
    });

    return res.json({
      status: 'approved',
      transaction: {
        id: txId,
        userId,
        title: item.raw_description,
        merchant: finalMerchant,
        amount: amountInr,
        category: finalCategory,
        transactionType: item.transaction_type,
        paymentMethod: item.payment_method,
        sourceType: item.source_type,
        externalRefId: item.external_ref_id,
        aiConfidence: item.ai_confidence,
        aiExplanation: item.ai_explanation,
        reviewStatus: 'verified',
        transactionDate: item.transaction_date,
        createdAt: nowIso,
      },
    });
  });

  // --- IN-APP NOTIFICATIONS ---

  app.get('/api/notifications', requireAuth, (req: AuthedRequest, res) => {
    const rows = db
      .prepare(
        `SELECT id, user_id, kind, title, message, is_read, related_entity_id, created_at
         FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 30`
      )
      .all(req.authUser!.id) as Array<{
      id: string;
      user_id: string;
      kind: string;
      title: string;
      message: string;
      is_read: number;
      related_entity_id: string | null;
      created_at: string;
    }>;

    const unreadCount = rows.filter((r) => r.is_read === 0).length;

    return res.json({
      unreadCount,
      notifications: rows.map((r) => ({
        id: r.id,
        userId: r.user_id,
        kind: r.kind,
        title: r.title,
        message: r.message,
        isRead: r.is_read === 1,
        relatedEntityId: r.related_entity_id,
        createdAt: r.created_at,
      })),
    });
  });

  app.patch('/api/notifications/read', requireAuth, (req: AuthedRequest, res) => {
    const notificationId =
      typeof req.body?.notificationId === 'string' ? req.body.notificationId.trim() : null;

    if (notificationId) {
      db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(
        notificationId,
        req.authUser!.id
      );
    } else {
      db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0').run(
        req.authUser!.id
      );
    }

    return res.json({ success: true });
  });

  // --- USER-CONTROLLED DATA WIPE & PERMANENT ACCOUNT DELETION ---

  app.delete('/api/account/data', requireAuth, (req: AuthedRequest, res) => {
    if (req.authUser!.isDemo) {
      return res.status(403).json({
        error: 'Clearing data is disabled on the shared demo account. Create a free account to manage your own ledger.',
      });
    }

    const userId = req.authUser!.id;
    const nowIso = new Date().toISOString();

    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare('DELETE FROM transaction_review_queue WHERE user_id = ?').run(userId);
      db.prepare('DELETE FROM transaction_sync_logs WHERE user_id = ?').run(userId);
      db.prepare('DELETE FROM notifications WHERE user_id = ?').run(userId);
      db.prepare('DELETE FROM goal_contributions WHERE user_id = ?').run(userId);
      db.prepare('DELETE FROM financial_goals WHERE user_id = ?').run(userId);
      db.prepare('DELETE FROM transactions WHERE user_id = ?').run(userId);
      db.prepare('DELETE FROM budgets WHERE user_id = ?').run(userId);
      db.prepare('DELETE FROM financial_accounts WHERE user_id = ?').run(userId);
      db.prepare('UPDATE integration_consents SET revoked_at = COALESCE(revoked_at, ?) WHERE user_id = ?').run(
        nowIso,
        userId
      );
      db.prepare(
        `UPDATE transaction_sources
         SET status = CASE WHEN source_type = 'statement_import' THEN 'connected' ELSE 'disconnected' END,
             sync_token_hash = NULL,
             last_synced_at = NULL,
             updated_at = ?
         WHERE user_id = ?`
      ).run(nowIso, userId);
      db.prepare('UPDATE profiles SET monthly_income_paise = 0, updated_at = ? WHERE id = ?').run(nowIso, userId);

      logAudit(db, userId, 'USER_DATA_CLEARED', 'Cleared transactions, goals, budgets, and disconnected sources');
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    return res.json({ user: loadAuthUserById(db, userId), success: true });
  });

  app.delete('/api/account', requireAuth, makeLimiter('auth_delete_account'), (req: AuthedRequest, res) => {
    if (req.authUser!.isDemo) {
      return res.status(403).json({
        error: 'The shared demo account cannot be deleted.',
      });
    }

    const parsed = deleteAccountSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Password confirmation required.' });
    }

    const userRow = db
      .prepare('SELECT password_hash FROM users WHERE id = ?')
      .get(req.authUser!.id) as { password_hash: string } | undefined;

    if (!userRow || !verifyPassword(parsed.data.password, userRow.password_hash)) {
      return res.status(401).json({ error: 'Incorrect password. Account deletion cancelled.' });
    }

    db.exec('BEGIN IMMEDIATE');
    try {
      // Foreign key ON DELETE CASCADE removes profiles, preferences, sessions, transactions, goals, budgets, consents, logs
      db.prepare('DELETE FROM users WHERE id = ?').run(req.authUser!.id);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    res.setHeader('Set-Cookie', clearSessionCookie(req));
    return res.json({ success: true });
  });

  // Catch-all for unknown /api/* routes so they return structured JSON 404 instead of SPA HTML
  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Safe error handler (never leaks stack traces or SQL internals)
  app.use((err: Error & { statusCode?: number; status?: number }, _req: Request, res: Response, _next: NextFunction) => {
    const status = err.statusCode || err.status || 500;
    if (status >= 500) {
      console.error('Server error:', err.message);
    }
    res.status(status).json({
      error: status >= 500 && status !== 503 ? 'An unexpected server error occurred.' : err.message,
    });
  });

  return { app, db };
}

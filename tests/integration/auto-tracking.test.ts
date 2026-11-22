import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../../src/server/app.ts';

function extractCookie(res: request.Response): string {
  const raw = res.headers['set-cookie'];
  if (!raw || !Array.isArray(raw) || raw.length === 0) {
    throw new Error('Expected Set-Cookie header');
  }
  return raw[0].split(';')[0];
}

describe('ArthaRise Automatic Transaction Tracker Integration & Security', () => {
  it('honestly refuses unconfigured Account Aggregator and Email OAuth connections', async () => {
    const { app } = createApp({ dbPath: ':memory:', disableRateLimit: true });

    const signup = await request(app)
      .post('/api/auth/signup')
      .set('X-Requested-With', 'ArthaRise')
      .send({
        fullName: 'Priya Nair',
        email: 'priya@artharise.in',
        password: 'StrongPassword1',
      });
    const cookie = extractCookie(signup);

    const overview = await request(app).get('/api/auto-tracking/overview').set('Cookie', cookie);
    expect(overview.status).toBe(200);
    expect(overview.body.providerStatus.accountAggregatorConfigured).toBe(false);
    expect(overview.body.providerStatus.emailOAuthConfigured).toBe(false);

    const aaConsent = await request(app)
      .post('/api/auto-tracking/sources/consent')
      .set('Cookie', cookie)
      .set('X-Requested-With', 'ArthaRise')
      .send({
        sourceType: 'account_aggregator',
        providerName: 'HDFC Bank FIU',
        durationDays: 90,
      });
    expect(aaConsent.status).toBe(503);

    const emailConsent = await request(app)
      .post('/api/auto-tracking/sources/consent')
      .set('Cookie', cookie)
      .set('X-Requested-With', 'ArthaRise')
      .send({
        sourceType: 'email_oauth',
        providerName: 'Gmail Read-Only',
        durationDays: 90,
      });
    expect(emailConsent.status).toBe(503);
  });

  it('enforces Android companion token auth, blocks OTPs, deduplicates alerts, and respects pause/disconnect', async () => {
    const { app } = createApp({ dbPath: ':memory:', disableRateLimit: true });

    const signupA = await request(app)
      .post('/api/auth/signup')
      .set('X-Requested-With', 'ArthaRise')
      .send({
        fullName: 'Rohan Mehta',
        email: 'rohan@artharise.in',
        password: 'StrongPassword1',
      });
    const cookieA = extractCookie(signupA);

    const signupB = await request(app)
      .post('/api/auth/signup')
      .set('X-Requested-With', 'ArthaRise')
      .send({
        fullName: 'Other User',
        email: 'other@artharise.in',
        password: 'StrongPassword2',
      });
    const cookieB = extractCookie(signupB);

    // Issue scoped Android companion token
    const tokenRes = await request(app)
      .post('/api/auto-tracking/sources/android/token')
      .set('Cookie', cookieA)
      .set('X-Requested-With', 'ArthaRise')
      .send({});
    expect(tokenRes.status).toBe(201);
    const companionToken: string = tokenRes.body.companionToken;
    expect(companionToken.startsWith('art_and_')).toBe(true);

    // Reject OTP message strictly (no storage)
    const otpBlocked = await request(app)
      .post('/api/auto-tracking/ingest/android')
      .set('X-Companion-Token', companionToken)
      .send({
        sender: 'HDFCBK',
        messageText: '491820 is your OTP for Rs. 5,000 transaction. Do not share this code.',
      });
    expect(otpBlocked.status).toBe(422);

    // Ingest valid UPI alert -> queued for review because AI key/consent is off in test env
    const today = new Date().toISOString().slice(0, 10);
    const ingest1 = await request(app)
      .post('/api/auto-tracking/ingest/android')
      .set('X-Companion-Token', companionToken)
      .send({
        sender: 'HDFCBK',
        messageText: `Rs. 540.00 debited from A/c **4219 via UPI to Swiggy on ${today}. Ref No 9981234.`,
      });
    expect(ingest1.status).toBe(202);
    expect(ingest1.body.outcome).toBe('queued_for_review');
    const reviewId: string = ingest1.body.reviewItemId;

    // User B cannot approve User A's Review Queue item
    const crossUserApprove = await request(app)
      .post(`/api/auto-tracking/review/${reviewId}/resolve`)
      .set('Cookie', cookieB)
      .set('X-Requested-With', 'ArthaRise')
      .send({ action: 'approve', category: 'Food & Dining' });
    expect(crossUserApprove.status).toBe(404);

    // User A approves Review Queue item
    const approveRes = await request(app)
      .post(`/api/auto-tracking/review/${reviewId}/resolve`)
      .set('Cookie', cookieA)
      .set('X-Requested-With', 'ArthaRise')
      .send({ action: 'approve', category: 'Food & Dining' });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.transaction.category).toBe('Food & Dining');

    // Re-ingesting the same alert is skipped as exact duplicate
    const ingestDup = await request(app)
      .post('/api/auto-tracking/ingest/android')
      .set('X-Companion-Token', companionToken)
      .send({
        sender: 'HDFCBK',
        messageText: `Rs. 540.00 debited from A/c **4219 via UPI to Swiggy on ${today}. Ref No 9981234.`,
      });
    expect(ingestDup.status).toBe(200);
    expect(ingestDup.body.outcome).toBe('duplicate_skipped');

    // Pausing Android sync rejects new ingestion
    await request(app)
      .patch('/api/auto-tracking/sources/android_companion/status')
      .set('Cookie', cookieA)
      .set('X-Requested-With', 'ArthaRise')
      .send({ status: 'paused' });

    const whilePaused = await request(app)
      .post('/api/auto-tracking/ingest/android')
      .set('X-Companion-Token', companionToken)
      .send({
        sender: 'HDFCBK',
        messageText: `Rs. 200 debited via UPI to Metro on ${today}. Ref No 8812301.`,
      });
    expect(whilePaused.status).toBe(403);

    // Disconnecting revokes companion token
    await request(app)
      .patch('/api/auto-tracking/sources/android_companion/status')
      .set('Cookie', cookieA)
      .set('X-Requested-With', 'ArthaRise')
      .send({ status: 'disconnected' });

    const afterDisconnect = await request(app)
      .post('/api/auto-tracking/ingest/android')
      .set('X-Companion-Token', companionToken)
      .send({
        sender: 'HDFCBK',
        messageText: `Rs. 200 debited via UPI to Metro on ${today}. Ref No 8812302.`,
      });
    expect(afterDisconnect.status).toBe(401);
  });

  it('imports CSV statements, triggers budget warnings, and supports inline category & notification preference updates', async () => {
    const { app } = createApp({ dbPath: ':memory:', disableRateLimit: true });

    const signup = await request(app)
      .post('/api/auth/signup')
      .set('X-Requested-With', 'ArthaRise')
      .send({
        fullName: 'Ananya Verma',
        email: 'ananya@artharise.in',
        password: 'StrongPassword1',
      });
    const cookie = extractCookie(signup);

    // Set monthly Food budget limit of ₹1,000
    await request(app)
      .post('/api/budgets')
      .set('Cookie', cookie)
      .set('X-Requested-With', 'ArthaRise')
      .send({ category: 'Food', monthlyLimit: 1000 });

    const today = new Date().toISOString().slice(0, 10);
    const csvContent = [
      'Date,Narration,Debit,Credit,Reference',
      `${today},UPI/ZEPTO/GROCERIES,1450.00,,UTR551100`,
      `${today},NEFT/SALARY CREDIT,,75000.00,NEFT22001`,
    ].join('\n');

    const parseRes = await request(app)
      .post('/api/auto-tracking/import/parse')
      .set('Cookie', cookie)
      .set('X-Requested-With', 'ArthaRise')
      .send({
        fileName: 'october.csv',
        fileType: 'csv',
        contentBase64OrText: csvContent,
        useAiClassification: false,
      });
    expect(parseRes.status).toBe(200);
    expect(parseRes.body.entries).toHaveLength(2);

    const confirmRes = await request(app)
      .post('/api/auto-tracking/import/confirm')
      .set('Cookie', cookie)
      .set('X-Requested-With', 'ArthaRise')
      .send({
        fileName: 'october.csv',
        fileType: 'csv',
        entries: [
          {
            title: 'UPI/ZEPTO/GROCERIES',
            merchant: 'ZEPTO',
            amount: 1450,
            transactionType: 'expense',
            transactionDate: today,
            paymentMethod: 'UPI',
            externalRefId: 'UTR551100',
            category: 'Groceries',
            sendToReviewQueue: false,
          },
          {
            title: 'NEFT/SALARY CREDIT',
            merchant: 'SALARY CREDIT',
            amount: 75000,
            transactionType: 'income',
            transactionDate: today,
            paymentMethod: 'Bank Transfer',
            externalRefId: 'NEFT22001',
            category: 'Salary & Income',
            sendToReviewQueue: false,
          },
        ],
      });
    expect(confirmRes.status).toBe(201);
    expect(confirmRes.body.insertedCount).toBe(2);

    // Budget exceeded notification should be created (Groceries maps to Food group > ₹1,000 limit)
    const notifRes = await request(app).get('/api/notifications').set('Cookie', cookie);
    expect(notifRes.status).toBe(200);
    expect(notifRes.body.unreadCount).toBeGreaterThanOrEqual(1);
    expect(
      notifRes.body.notifications.some((n: { kind: string }) => n.kind === 'budget_exceeded')
    ).toBe(true);

    // Mark notifications read
    await request(app)
      .patch('/api/notifications/read')
      .set('Cookie', cookie)
      .set('X-Requested-With', 'ArthaRise')
      .send({});
    const notifAfter = await request(app).get('/api/notifications').set('Cookie', cookie);
    expect(notifAfter.body.unreadCount).toBe(0);

    // Update category inline on imported transaction
    const txList = await request(app).get('/api/transactions').set('Cookie', cookie);
    const zeptoTx = txList.body.transactions.find((t: { merchant: string }) => t.merchant === 'ZEPTO');
    expect(zeptoTx).toBeDefined();

    const patchTx = await request(app)
      .patch(`/api/transactions/${zeptoTx.id}`)
      .set('Cookie', cookie)
      .set('X-Requested-With', 'ArthaRise')
      .send({ category: 'Food & Dining' });
    expect(patchTx.status).toBe(200);
    expect(patchTx.body.transaction.category).toBe('Food & Dining');

    // Update notification preferences
    const prefRes = await request(app)
      .patch('/api/preferences')
      .set('Cookie', cookie)
      .set('X-Requested-With', 'ArthaRise')
      .send({ notifyBudget: false });
    expect(prefRes.status).toBe(200);
    expect(prefRes.body.user.notificationPreferences.notifyBudget).toBe(false);
  });
});

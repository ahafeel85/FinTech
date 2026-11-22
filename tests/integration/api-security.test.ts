import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../../src/server/app.ts';
import { generateTotpCode } from '../../src/server/security.ts';

function extractCookie(res: request.Response): string {
  const raw = res.headers['set-cookie'];
  if (!raw || !Array.isArray(raw) || raw.length === 0) {
    throw new Error('Expected Set-Cookie header');
  }
  return raw[0].split(';')[0];
}

describe('ArthaRise API Integration & Security Controls', () => {
  it('enforces security headers and CSRF origin checks on mutations', async () => {
    const { app } = createApp({ dbPath: ':memory:', disableRateLimit: true });

    const health = await request(app).get('/api/health');
    expect(health.status).toBe(200);
    expect(health.headers['x-content-type-options']).toBe('nosniff');
    expect(health.headers['content-security-policy']).toContain("object-src 'none'");

    // Mutating request without X-Requested-With or matching Origin is rejected
    const csrfBlocked = await request(app)
      .post('/api/auth/login')
      .send({ email: 'a@b.com', password: 'Password1' });
    expect(csrfBlocked.status).toBe(403);
  });

  it('blocks unauthenticated access to protected endpoints', async () => {
    const { app } = createApp({ dbPath: ':memory:', disableRateLimit: true });

    const goalsRes = await request(app).get('/api/goals');
    expect(goalsRes.status).toBe(401);

    const txRes = await request(app).get('/api/transactions');
    expect(txRes.status).toBe(401);

    const aiRes = await request(app)
      .post('/api/ai/insights')
      .set('X-Requested-With', 'ArthaRise')
      .send({});
    expect(aiRes.status).toBe(401);
  });

  it('registers users with HttpOnly cookies and isolates resources across users', async () => {
    const { app } = createApp({ dbPath: ':memory:', disableRateLimit: true });

    const signupA = await request(app)
      .post('/api/auth/signup')
      .set('X-Requested-With', 'ArthaRise')
      .send({
        fullName: 'User Alpha',
        email: 'alpha@artharise.in',
        password: 'StrongPass1',
        seedSampleData: false,
      });

    expect(signupA.status).toBe(201);
    const setCookieHeader = signupA.headers['set-cookie']?.[0] || '';
    expect(setCookieHeader).toContain('HttpOnly');
    expect(signupA.body.user.password_hash).toBeUndefined();
    const cookieA = extractCookie(signupA);

    const signupB = await request(app)
      .post('/api/auth/signup')
      .set('X-Requested-With', 'ArthaRise')
      .send({
        fullName: 'User Beta',
        email: 'beta@artharise.in',
        password: 'StrongPass2',
        seedSampleData: false,
      });
    expect(signupB.status).toBe(201);
    const cookieB = extractCookie(signupB);

    // User A creates a financial goal
    const createGoal = await request(app)
      .post('/api/goals')
      .set('Cookie', cookieA)
      .set('X-Requested-With', 'ArthaRise')
      .send({
        title: 'User A Emergency Fund',
        category: 'Safety Net',
        targetAmount: 100000,
        currentAmount: 10000,
        targetDate: '2027-06-01',
      });
    expect(createGoal.status).toBe(201);
    const goalId = createGoal.body.goal.id;

    // User B tries to mutate, delete, or contribute to User A's goal -> blocked with 404
    const patchByB = await request(app)
      .patch(`/api/goals/${goalId}`)
      .set('Cookie', cookieB)
      .set('X-Requested-With', 'ArthaRise')
      .send({ title: 'Hijacked Goal' });
    expect(patchByB.status).toBe(404);

    const contribByB = await request(app)
      .post(`/api/goals/${goalId}/contributions`)
      .set('Cookie', cookieB)
      .set('X-Requested-With', 'ArthaRise')
      .send({ amount: 5000 });
    expect(contribByB.status).toBe(404);

    const deleteByB = await request(app)
      .delete(`/api/goals/${goalId}`)
      .set('Cookie', cookieB)
      .set('X-Requested-With', 'ArthaRise');
    expect(deleteByB.status).toBe(404);

    // Negative contribution is rejected by Zod
    const negContrib = await request(app)
      .post(`/api/goals/${goalId}/contributions`)
      .set('Cookie', cookieA)
      .set('X-Requested-With', 'ArthaRise')
      .send({ amount: -2000 });
    expect(negContrib.status).toBe(400);

    // Valid atomic contribution by User A updates balance cleanly
    const validContrib = await request(app)
      .post(`/api/goals/${goalId}/contributions`)
      .set('Cookie', cookieA)
      .set('X-Requested-With', 'ArthaRise')
      .send({ amount: 15000, note: 'Monthly bonus' });
    expect(validContrib.status).toBe(201);
    expect(validContrib.body.goal.currentAmount).toBe(25000);
  });

  it('enforces TOTP MFA login challenge and AI consent gate', async () => {
    const { app } = createApp({ dbPath: ':memory:', disableRateLimit: true });

    const signup = await request(app)
      .post('/api/auth/signup')
      .set('X-Requested-With', 'ArthaRise')
      .send({
        fullName: 'MFA Tester',
        email: 'mfa@artharise.in',
        password: 'MfaPassword1',
      });
    const cookie = extractCookie(signup);

    // AI insights blocked while aiConsent is false
    const aiDenied = await request(app)
      .post('/api/ai/insights')
      .set('Cookie', cookie)
      .set('X-Requested-With', 'ArthaRise')
      .send({});
    expect(aiDenied.status).toBe(403);

    // Setup and enable TOTP MFA
    const setupRes = await request(app)
      .post('/api/auth/mfa/setup')
      .set('Cookie', cookie)
      .set('X-Requested-With', 'ArthaRise')
      .send({});
    expect(setupRes.status).toBe(200);
    const { secret } = setupRes.body;

    const validTotp = generateTotpCode(secret);
    const enableRes = await request(app)
      .post('/api/auth/mfa/enable')
      .set('Cookie', cookie)
      .set('X-Requested-With', 'ArthaRise')
      .send({ code: validTotp });
    expect(enableRes.status).toBe(200);
    expect(enableRes.body.user.mfaEnabled).toBe(true);

    // Logout and test login MFA challenge
    await request(app)
      .post('/api/auth/logout')
      .set('Cookie', cookie)
      .set('X-Requested-With', 'ArthaRise')
      .send({});

    const loginNoCode = await request(app)
      .post('/api/auth/login')
      .set('X-Requested-With', 'ArthaRise')
      .send({ email: 'mfa@artharise.in', password: 'MfaPassword1' });
    expect(loginNoCode.status).toBe(200);
    expect(loginNoCode.body.mfaRequired).toBe(true);

    const loginBadCode = await request(app)
      .post('/api/auth/login')
      .set('X-Requested-With', 'ArthaRise')
      .send({ email: 'mfa@artharise.in', password: 'MfaPassword1', totpCode: '000000' });
    expect(loginBadCode.status).toBe(401);

    const loginGoodCode = await request(app)
      .post('/api/auth/login')
      .set('X-Requested-With', 'ArthaRise')
      .send({
        email: 'mfa@artharise.in',
        password: 'MfaPassword1',
        totpCode: generateTotpCode(secret),
      });
    expect(loginGoodCode.status).toBe(200);
    expect(loginGoodCode.body.user.email).toBe('mfa@artharise.in');
  });

  it('returns structured JSON 404 for unknown API routes and enforces user-controlled data wipe & account deletion', async () => {
    const { app } = createApp({ dbPath: ':memory:', disableRateLimit: true });

    const unknownApi = await request(app).get('/api/does-not-exist');
    expect(unknownApi.status).toBe(404);
    expect(unknownApi.body.error).toBe('API endpoint not found.');

    // Demo account cannot wipe data or delete account
    const demoLogin = await request(app)
      .post('/api/auth/demo')
      .set('X-Requested-With', 'ArthaRise')
      .send({});
    expect(demoLogin.status).toBe(200);
    const demoCookie = extractCookie(demoLogin);

    const demoWipe = await request(app)
      .delete('/api/account/data')
      .set('Cookie', demoCookie)
      .set('X-Requested-With', 'ArthaRise');
    expect(demoWipe.status).toBe(403);

    const demoDelete = await request(app)
      .delete('/api/account')
      .set('Cookie', demoCookie)
      .set('X-Requested-With', 'ArthaRise')
      .send({ password: 'anything' });
    expect(demoDelete.status).toBe(403);

    // Register a personal user with sample data
    const signup = await request(app)
      .post('/api/auth/signup')
      .set('X-Requested-With', 'ArthaRise')
      .send({
        fullName: 'Kavya Rao',
        email: 'kavya@artharise.in',
        password: 'KavyaPassword1',
        seedSampleData: true,
      });
    expect(signup.status).toBe(201);
    const cookie = extractCookie(signup);

    // Failed login attempt gets recorded in user audit log
    await request(app)
      .post('/api/auth/login')
      .set('X-Requested-With', 'ArthaRise')
      .send({ email: 'kavya@artharise.in', password: 'WrongPassword1' });

    const auditLogs = await request(app).get('/api/audit-logs').set('Cookie', cookie);
    expect(auditLogs.status).toBe(200);
    expect(auditLogs.body.logs.some((l: { action: string }) => l.action === 'USER_LOGIN_FAILED')).toBe(true);

    // Wipe user's financial data cleanly
    const wipeRes = await request(app)
      .delete('/api/account/data')
      .set('Cookie', cookie)
      .set('X-Requested-With', 'ArthaRise');
    expect(wipeRes.status).toBe(200);

    const txAfterWipe = await request(app).get('/api/transactions').set('Cookie', cookie);
    expect(txAfterWipe.body.transactions).toHaveLength(0);
    const goalsAfterWipe = await request(app).get('/api/goals').set('Cookie', cookie);
    expect(goalsAfterWipe.body.goals).toHaveLength(0);

    // Wrong password cannot delete account
    const badDelete = await request(app)
      .delete('/api/account')
      .set('Cookie', cookie)
      .set('X-Requested-With', 'ArthaRise')
      .send({ password: 'WrongPassword1' });
    expect(badDelete.status).toBe(401);

    // Correct password permanently deletes account and invalidates session
    const goodDelete = await request(app)
      .delete('/api/account')
      .set('Cookie', cookie)
      .set('X-Requested-With', 'ArthaRise')
      .send({ password: 'KavyaPassword1' });
    expect(goodDelete.status).toBe(200);

    const sessionAfterDelete = await request(app).get('/api/auth/session').set('Cookie', cookie);
    expect(sessionAfterDelete.body.user).toBeNull();
  });
});

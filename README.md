# ArthaRise — Your Money. Your Goals. Your Future.

ArthaRise is a full-stack Indian personal finance web application formatted for INR (`₹`) and `en-IN`, helping students, young professionals, and families manage income and expenses, model SIP investments and loan EMIs, track financial goals atomically, and receive private Gemini AI financial education insights.

## Tech Stack

- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Lucide Icons, bespoke SVG data visualizations
- **Backend**: Express 4 + Node.js (`server.ts`), Zod request & AI output validation
- **Database**: Persistent relational SQLite (`node:sqlite`) with foreign keys, WAL mode, and atomic `BEGIN IMMEDIATE` transactions (plus reference PostgreSQL + Supabase RLS migrations in `supabase/migrations/001_artharise_schema_and_rls.sql`, `002_auto_tracking_and_rls.sql`, and `003_security_hardening_and_policies.sql`)
- **AI**: Server-side Google Gemini (`@google/genai`, `gemini-4-hydrogen`) with strict JSON `responseSchema`, data minimization, and explicit user consent
- **Testing**: Vitest, Supertest, and React Testing Library

## Environment Configuration

Copy `.env.example` to `.env` for local or external deployments:

- `GEMINI_API_KEY`: Server-only Gemini API key (configured via AI Studio **Settings > Secrets**). Never exposed to browser JS.
- `APP_URL`: Hosted application URL.
- `SESSION_SECRET`: Optional 32+ character secret used to HMAC-hash session tokens (uses a secure runtime-generated fallback if unset in development).
- `SQLITE_DB_PATH`: Optional path to the SQLite database file (defaults to `./data/artharise.db`).
- `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL`, `DIRECT_URL`: Optional variables if deploying the schemas in `supabase/migrations/` to external Supabase PostgreSQL.
- `AA_FIU_BASE_URL`, `AA_FIU_CLIENT_ID`: Optional regulated Indian Account Aggregator (FIU) partner credentials. When unset, ArthaRise clearly reports `requires_provider_config` and never simulates a live bank link.
- `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`: Optional read-only Email OAuth credentials for bank/card transaction confirmation alerts.

## Scripts

- `npm run dev` — Starts the Express + Vite development server on port `3000`
- `npm run build` — Builds the production client bundle into `dist/`
- `npm start` — Runs the production Express server on port `3000`
- `npm run lint` — Runs TypeScript type checking (`tsc --noEmit`)
- `npm test` — Runs the Vitest unit, React component, and API security integration test suite

## Security Safeguards

- **Authentication & Sessions**: Salted `scrypt` password hashing (`crypto.timingSafeEqual`), optional RFC 6238 TOTP two-factor authentication, and server-verified opaque session tokens stored in `HttpOnly; SameSite` cookies (no auth tokens in `localStorage`).
- **Ownership & Atomic Integrity**: Every API endpoint derives user identity exclusively from the verified session (or scoped Android companion HMAC token hash) and scopes queries by `user_id`. Goal contributions and batch statement imports execute inside `BEGIN IMMEDIATE` transactions.
- **API & Browser Hardening**: Zod input validation, sliding-window rate limiting, `X-Requested-With` / `Origin` mutation checks, `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, JSON 404 API fallback, and CSV formula-injection escaping.
- **Automatic Transaction Privacy**: Strict OTP, UPI PIN, ATM PIN, CVV, and password rejection prior to storage or AI classification; read-only consent tracking with duration and revocation; SHA-256 deduplication; and Review Queue verification for low-confidence or ambiguous entries.
- **AI Privacy & User Controls**: Requires explicit user opt-in (`aiConsent`), strips PII before calling Gemini, sanitizes user-entered labels as untrusted data, validates AI JSON responses with Zod, and provides dedicated Privacy (`/privacy`), Terms (`/terms`), and Disclaimer (`/disclaimer`) pages alongside one-click data wipe (`DELETE /api/account/data`) and password-confirmed permanent account deletion (`DELETE /api/account`).

## Hackathon Demo Guide

1. Visit `/` to preview the landing page and live SIP / Loan EMI calculators (including `0%` edge cases).
2. Click **Try Demo Account** on `/login` (or **Create Free Account** on `/signup` with sample data enabled) to enter the full workspace.
3. Open `/auto-tracking` (**Automatic Tracking**) to generate an Android companion token, test bank/UPI alert parsing & OTP blocking, preview/import the sample Indian bank CSV statement, approve items from the **Review Queue**, and edit smart categories inline.
4. Watch `/dashboard`, `/analytics`, category budgets, and the header Notification Bell update automatically as transactions are verified.
5. Enable AI consent on `/insights` to generate structured Gemini cashflow coaching, and test TOTP two-factor authentication, audit logging, and data ownership controls on `/security`.

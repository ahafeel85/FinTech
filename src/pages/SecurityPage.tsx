import React, { useCallback, useEffect, useState } from 'react';
import { ShieldCheck, Trash2 } from 'lucide-react';
import { api, ApiError } from '../lib/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { AppShell } from '../components/ui/AppShell.tsx';
import type { AuditLogEntry } from '../lib/types.ts';

export function SecurityPage() {
  const { user, setUser, logout, bumpLedgerVersion, navigate } = useAuth();
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  // MFA setup state
  const [mfaSetup, setMfaSetup] = useState<{
    secret: string;
    otpauthUri: string;
    previewCurrentCode: string;
  } | null>(null);
  const [mfaCode, setMfaCode] = useState('');
  const [mfaSubmitting, setMfaSubmitting] = useState(false);

  // Change password state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [pwSubmitting, setPwSubmitting] = useState(false);

  // Data wipe & account deletion state
  const [confirmClearData, setConfirmClearData] = useState(false);
  const [clearingData, setClearingData] = useState(false);
  const [confirmDeleteAccount, setConfirmDeleteAccount] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);

  const loadLogs = useCallback(async () => {
    setLoadingLogs(true);
    try {
      const res = await api.getAuditLogs();
      setLogs(res.logs);
    } catch {
      // ignore initial error
    } finally {
      setLoadingLogs(false);
    }
  }, []);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  const handleStartMfa = async () => {
    setError(null);
    setMessage(null);
    try {
      const res = await api.setupMfa();
      setMfaSetup(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to start MFA setup.');
    }
  };

  const handleEnableMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    setMfaSubmitting(true);
    setError(null);
    try {
      const res = await api.enableMfa(mfaCode.trim());
      setUser(res.user);
      setMfaSetup(null);
      setMfaCode('');
      setMessage('Two-factor authentication is now enabled.');
      void loadLogs();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Invalid authenticator code.');
    } finally {
      setMfaSubmitting(false);
    }
  };

  const handleDisableMfa = async () => {
    setError(null);
    try {
      const res = await api.disableMfa();
      setUser(res.user);
      setMessage('Two-factor authentication has been disabled.');
      void loadLogs();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to disable MFA.');
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwSubmitting(true);
    setError(null);
    setMessage(null);
    try {
      const res = await api.changePassword(currentPassword, newPassword);
      setMessage(res.message);
      setCurrentPassword('');
      setNewPassword('');
      void loadLogs();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update password.');
    } finally {
      setPwSubmitting(false);
    }
  };

  const handleToggleAiConsent = async () => {
    if (!user) return;
    setError(null);
    try {
      const res = await api.updatePreferences({ aiConsent: !user.aiConsent });
      setUser(res.user);
      void loadLogs();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update AI consent.');
    }
  };

  const handleClearFinancialData = async () => {
    setClearingData(true);
    setError(null);
    setMessage(null);
    try {
      const res = await api.clearAccountData();
      setUser(res.user);
      bumpLedgerVersion();
      setConfirmClearData(false);
      setMessage('All transactions, goals, budgets, sync logs, and connected sources have been cleared.');
      void loadLogs();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to clear financial data.');
    } finally {
      setClearingData(false);
    }
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setDeletingAccount(true);
    setError(null);
    try {
      await api.deleteAccount(deletePassword);
      setUser(null);
      navigate('/');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to delete account.');
    } finally {
      setDeletingAccount(false);
    }
  };

  return (
    <AppShell
      title="Privacy & Security Settings"
      subtitle="Manage two-factor authentication, password credentials, AI data-sharing consent, and security audit logs."
    >
      <div className="max-w-4xl space-y-6">
        {error && (
          <div role="alert" className="p-3.5 rounded-lg border border-[#E4572E]/40 bg-[#E4572E]/10 text-sm text-[#E4572E]">
            {error}
          </div>
        )}
        {message && (
          <div className="p-3.5 rounded-lg border border-[#0E7C66]/40 bg-[#0E7C66]/10 text-sm text-[#0E7C66] dark:text-[#6EE7B7]">
            {message}
          </div>
        )}

        {/* Two-Factor Authentication */}
        <section className="bg-white dark:bg-[#14251D] border border-[#10231C]/10 dark:border-[#F3F6F2]/10 rounded-xl p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#0E7C66]" aria-hidden="true" />
                <h2 className="font-display text-lg font-semibold">Two-Factor Authentication (TOTP)</h2>
              </div>
              <p className="text-xs text-[#10231C]/70 dark:text-[#F3F6F2]/70">
                Status: {user?.mfaEnabled ? 'Enabled (6-digit authenticator required on login)' : 'Not enabled'}
              </p>
            </div>

            {user?.mfaEnabled ? (
              <button
                type="button"
                onClick={() => {
                  void handleDisableMfa();
                }}
                className="px-4 py-2 min-h-[40px] rounded-lg border border-[#E4572E]/50 text-[#E4572E] text-xs font-semibold hover:bg-[#E4572E]/10 cursor-pointer"
              >
                Disable MFA
              </button>
            ) : (
              !mfaSetup && (
                <button
                  type="button"
                  disabled={user?.isDemo}
                  onClick={() => {
                    void handleStartMfa();
                  }}
                  className="px-4 py-2 min-h-[40px] rounded-lg bg-[#0E7C66] text-white text-xs font-semibold hover:bg-[#0B6654] disabled:opacity-50 cursor-pointer"
                >
                  {user?.isDemo ? 'Disabled on Demo Account' : 'Configure TOTP MFA'}
                </button>
              )
            )}
          </div>

          {mfaSetup && (
            <form onSubmit={handleEnableMfa} className="pt-4 border-t border-[#10231C]/10 dark:border-[#F3F6F2]/10 space-y-3">
              <p className="text-xs text-[#10231C]/80 dark:text-[#F3F6F2]/80">
                Add this Base32 key to Google Authenticator / 1Password, then enter the 6-digit code below:
              </p>
              <div className="p-3 rounded-lg bg-[#F3F6F2] dark:bg-[#0B1712] font-mono text-xs break-all">
                Secret: {mfaSetup.secret}
                <span className="block text-[#0E7C66] dark:text-[#F2B632] mt-1">
                  Preview code for this 30s window: {mfaSetup.previewCurrentCode}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={mfaCode}
                  onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="Enter 6-digit code"
                  aria-label="Authenticator verification code"
                  className="w-44 px-3.5 py-2 min-h-[40px] rounded-lg border border-[#10231C]/15 dark:border-[#F3F6F2]/15 bg-[#F3F6F2] dark:bg-[#0B1712] font-mono text-sm"
                />
                <button
                  type="submit"
                  disabled={mfaSubmitting}
                  className="px-4 py-2 min-h-[40px] rounded-lg bg-[#0E7C66] text-white text-xs font-semibold cursor-pointer"
                >
                  {mfaSubmitting ? 'Activating...' : 'Verify & Enable'}
                </button>
                <button
                  type="button"
                  onClick={() => setMfaSetup(null)}
                  className="px-3 py-2 min-h-[40px] rounded-lg text-xs font-medium cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}
        </section>

        {/* Password & Session */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <section className="bg-white dark:bg-[#14251D] border border-[#10231C]/10 dark:border-[#F3F6F2]/10 rounded-xl p-6 space-y-4">
            <h2 className="font-display text-base font-semibold">Update Password</h2>
            <form onSubmit={handleChangePassword} className="space-y-3">
              <input
                type="password"
                required
                disabled={user?.isDemo}
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Current password"
                aria-label="Current password"
                className="w-full px-3.5 py-2 min-h-[40px] rounded-lg border border-[#10231C]/15 dark:border-[#F3F6F2]/15 bg-[#F3F6F2] dark:bg-[#0B1712] text-sm disabled:opacity-50"
              />
              <input
                type="password"
                required
                disabled={user?.isDemo}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="New strong password (8+ chars, A-z, 0-9)"
                aria-label="New password"
                className="w-full px-3.5 py-2 min-h-[40px] rounded-lg border border-[#10231C]/15 dark:border-[#F3F6F2]/15 bg-[#F3F6F2] dark:bg-[#0B1712] text-sm disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={pwSubmitting || user?.isDemo}
                className="px-4 py-2 min-h-[40px] rounded-lg bg-[#0E7C66] text-white text-xs font-semibold hover:bg-[#0B6654] disabled:opacity-50 cursor-pointer"
              >
                {user?.isDemo ? 'Disabled on Demo Account' : pwSubmitting ? 'Updating...' : 'Change Password'}
              </button>
            </form>
          </section>

          <section className="bg-white dark:bg-[#14251D] border border-[#10231C]/10 dark:border-[#F3F6F2]/10 rounded-xl p-6 space-y-4 flex flex-col justify-between">
            <div className="space-y-2">
              <h2 className="font-display text-base font-semibold">AI & Session Privacy</h2>
              <p className="text-xs text-[#10231C]/70 dark:text-[#F3F6F2]/75 leading-relaxed">
                Sessions are stored in HttpOnly cookies verified against the server session store—zero tokens are written to localStorage.
              </p>
            </div>

            <div className="space-y-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  void handleToggleAiConsent();
                }}
                className="w-full px-4 py-2 min-h-[40px] rounded-lg border border-[#10231C]/20 dark:border-[#F3F6F2]/20 text-xs font-semibold hover:bg-[#10231C]/5 dark:hover:bg-[#F3F6F2]/10 cursor-pointer"
              >
                AI Data Consent: {user?.aiConsent ? 'Enabled (Click to Revoke)' : 'Disabled (Click to Enable)'}
              </button>
              <button
                type="button"
                onClick={() => {
                  void logout();
                }}
                className="w-full px-4 py-2 min-h-[40px] rounded-lg border border-[#E4572E]/50 text-[#E4572E] text-xs font-semibold hover:bg-[#E4572E]/10 cursor-pointer"
              >
                Revoke Current Session & Sign Out
              </button>
            </div>
          </section>
        </div>

        {/* Security Audit Log */}
        <section className="bg-white dark:bg-[#14251D] border border-[#10231C]/10 dark:border-[#F3F6F2]/10 rounded-xl p-6 space-y-4">
          <h2 className="font-display text-lg font-semibold">Account Security Audit Trail</h2>
          {loadingLogs ? (
            <div className="h-28 rounded-lg bg-[#10231C]/5 dark:bg-[#F3F6F2]/5 animate-pulse" />
          ) : logs.length === 0 ? (
            <p className="text-sm text-[#10231C]/65 dark:text-[#F3F6F2]/65">No security events recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#10231C]/10 dark:border-[#F3F6F2]/10 text-[#10231C]/60 dark:text-[#F3F6F2]/60">
                    <th className="py-2 pr-4 font-medium">Event</th>
                    <th className="py-2 px-4 font-medium">Details</th>
                    <th className="py-2 pl-4 font-medium text-right">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#10231C]/8 dark:divide-[#F3F6F2]/8">
                  {logs.map((log) => (
                    <tr key={log.id}>
                      <td className="py-2.5 pr-4 font-mono font-medium text-[#0E7C66] dark:text-[#6EE7B7]">
                        {log.action}
                      </td>
                      <td className="py-2.5 px-4 text-[#10231C]/80 dark:text-[#F3F6F2]/80">
                        {log.metadata || '—'}
                      </td>
                      <td className="py-2.5 pl-4 text-right font-mono tabular-nums text-[#10231C]/60 dark:text-[#F3F6F2]/60">
                        {log.createdAt.replace('T', ' ').slice(0, 19)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Data Ownership & Account Deletion */}
        <section className="bg-white dark:bg-[#14251D] border border-[#E4572E]/30 rounded-xl p-6 space-y-5">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Trash2 className="w-4 h-4 text-[#E4572E]" aria-hidden="true" />
              <h2 className="font-display text-lg font-semibold">Data Ownership & Account Removal</h2>
            </div>
            <p className="text-xs text-[#10231C]/70 dark:text-[#F3F6F2]/75">
              Export your ledger in Account Settings before clearing financial data or permanently deleting your account.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 rounded-lg border border-[#10231C]/12 dark:border-[#F3F6F2]/12 space-y-3">
              <div>
                <h3 className="text-sm font-semibold">Clear Stored Financial Data</h3>
                <p className="text-xs text-[#10231C]/70 dark:text-[#F3F6F2]/70 mt-1">
                  Deletes all transactions, goals, budgets, review queue entries, notifications, and revokes connected data sources while keeping your login.
                </p>
              </div>
              {!confirmClearData ? (
                <button
                  type="button"
                  disabled={user?.isDemo}
                  onClick={() => setConfirmClearData(true)}
                  className="px-4 py-2 min-h-[38px] rounded-lg border border-[#E4572E]/50 text-[#E4572E] text-xs font-semibold hover:bg-[#E4572E]/10 disabled:opacity-50 cursor-pointer"
                >
                  {user?.isDemo ? 'Disabled on Demo Account' : 'Clear All Financial Data'}
                </button>
              ) : (
                <div className="space-y-2.5 pt-1">
                  <p className="text-xs font-medium text-[#E4572E]">
                    Confirm clearing all ledger records? This cannot be undone.
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={clearingData}
                      onClick={() => {
                        void handleClearFinancialData();
                      }}
                      className="px-3.5 py-2 rounded-lg bg-[#E4572E] text-white text-xs font-semibold hover:opacity-90 cursor-pointer"
                    >
                      {clearingData ? 'Clearing...' : 'Yes, Clear My Data'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClearData(false)}
                      className="px-3 py-2 rounded-lg text-xs font-medium cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="p-4 rounded-lg border border-[#E4572E]/25 space-y-3">
              <div>
                <h3 className="text-sm font-semibold text-[#E4572E]">Permanently Delete Account</h3>
                <p className="text-xs text-[#10231C]/70 dark:text-[#F3F6F2]/70 mt-1">
                  Permanently removes your profile, authentication record, sessions, audit logs, and all financial data.
                </p>
              </div>
              {!confirmDeleteAccount ? (
                <button
                  type="button"
                  disabled={user?.isDemo}
                  onClick={() => setConfirmDeleteAccount(true)}
                  className="px-4 py-2 min-h-[38px] rounded-lg bg-[#E4572E]/10 text-[#E4572E] border border-[#E4572E]/40 text-xs font-semibold hover:bg-[#E4572E]/20 disabled:opacity-50 cursor-pointer"
                >
                  {user?.isDemo ? 'Disabled on Demo Account' : 'Delete My Account'}
                </button>
              ) : (
                <form onSubmit={handleDeleteAccount} className="space-y-2.5 pt-1">
                  <input
                    type="password"
                    required
                    value={deletePassword}
                    onChange={(e) => setDeletePassword(e.target.value)}
                    placeholder="Enter password to confirm"
                    aria-label="Password to confirm permanent account deletion"
                    className="w-full px-3 py-2 rounded-lg border border-[#E4572E]/40 bg-[#F3F6F2] dark:bg-[#0B1712] text-xs"
                  />
                  <div className="flex items-center gap-2">
                    <button
                      type="submit"
                      disabled={deletingAccount}
                      className="px-3.5 py-2 rounded-lg bg-[#E4572E] text-white text-xs font-semibold hover:opacity-90 cursor-pointer"
                    >
                      {deletingAccount ? 'Deleting...' : 'Confirm Permanent Delete'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmDeleteAccount(false);
                        setDeletePassword('');
                      }}
                      className="px-3 py-2 rounded-lg text-xs font-medium cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </section>
      </div>
    </AppShell>
  );
}

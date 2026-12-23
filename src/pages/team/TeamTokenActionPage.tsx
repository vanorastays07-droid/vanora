import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { CheckCircle2, KeyRound, MailCheck } from 'lucide-react';
import { VanoraMark } from '../../components/VanoraMark';
import { useTeamAuth } from '../../context/TeamAuthContext';
import { teamApi } from '../../lib/teamApi';

export function TeamTokenActionPage({ mode }: { mode: 'invite' | 'reset' }) {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { establishSession } = useTeamAuth();
  const token = (searchParams.get('token') || '').trim();

  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  const isInvite = mode === 'invite';

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (!token) {
      setError('This link is missing its security token. Request a fresh link from your Team Super Admin.');
      return;
    }
    if (password.length < 10) {
      setError('Password must be at least 10 characters.');
      return;
    }
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      const res = isInvite
        ? await teamApi.acceptInvite(token, password)
        : await teamApi.completeResetPassword(token, password);
      establishSession(res.token, res.user);
      setDone(true);
      setTimeout(() => navigate('/team-admin', { replace: true }), 900);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete request.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F7F6F2] text-[#1D231F] flex flex-col">
      <header className="border-b border-[#E2DDD3] bg-[#F7F6F2]">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link to="/" className="inline-flex items-center gap-2.5 font-serif-display text-2xl font-semibold text-[#1D231F]">
            <VanoraMark size={26} />
            <span>Vanora Stays</span>
          </Link>
          <Link to="/team-admin/login" className="text-sm font-medium text-[#525B54] hover:text-[#1D231F]">
            Team Sign In
          </Link>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md bg-white border border-[#E2DDD3] rounded-2xl p-8 shadow-sm">
          {done ? (
            <div className="text-center py-6 space-y-3">
              <CheckCircle2 className="w-10 h-10 text-[#234232] mx-auto" />
              <h1 className="font-serif-display text-2xl font-semibold">
                {isInvite ? 'Account Activated' : 'Password Updated'}
              </h1>
              <p className="text-sm text-[#525B54]">Redirecting you to the Team Admin Portal…</p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#8C6D46]">
                {isInvite ? <MailCheck className="w-4 h-4" /> : <KeyRound className="w-4 h-4" />}
                <span>{isInvite ? 'Team Invitation' : 'Password Reset'}</span>
              </div>
              <h1 className="font-serif-display text-3xl font-semibold text-[#1D231F]">
                {isInvite ? 'Activate Your Team Account' : 'Set a New Password'}
              </h1>
              <p className="text-sm text-[#525B54] leading-relaxed">
                {isInvite
                  ? 'Choose a strong password (10+ characters) to finish setting up your Vanora Stays Team Portal account.'
                  : 'Choose a new strong password (10+ characters). All previous sessions will be signed out.'}
              </p>

              {!token && (
                <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
                  No token was detected in the link. Make sure you opened the complete invitation or reset URL.
                </div>
              )}

              {error && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">{error}</div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[#1D231F] mb-1.5" htmlFor="tok-pass">
                  New Password
                </label>
                <input
                  id="tok-pass"
                  type="password"
                  required
                  minLength={10}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#234232]/25 focus:border-[#234232]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#1D231F] mb-1.5" htmlFor="tok-confirm">
                  Confirm New Password
                </label>
                <input
                  id="tok-confirm"
                  type="password"
                  required
                  minLength={10}
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#234232]/25 focus:border-[#234232]"
                />
              </div>

              <button
                type="submit"
                disabled={submitting || !token}
                className="w-full py-3 px-5 rounded-lg bg-[#234232] hover:bg-[#1A3326] text-white text-sm font-semibold transition-colors disabled:opacity-60"
              >
                {submitting ? 'Saving…' : isInvite ? 'Activate Account & Sign In' : 'Save New Password'}
              </button>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}

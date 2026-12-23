import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, KeyRound, Lock, ShieldCheck, UserPlus } from 'lucide-react';
import { VanoraMark } from '../../components/VanoraMark';
import { useTeamAuth } from '../../context/TeamAuthContext';
import { teamApi, TeamApiError } from '../../lib/teamApi';

export function TeamAdminLoginPage() {
  const navigate = useNavigate();
  const { isAuthenticated, establishSession } = useTeamAuth();

  const [checkingStatus, setCheckingStatus] = useState(true);
  const [needsBootstrap, setNeedsBootstrap] = useState(false);
  const [backendError, setBackendError] = useState('');

  // Sign-in fields
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');

  // First-run Super Admin bootstrap fields
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [setupPassword, setSetupPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    document.title = 'Team Admin Portal Sign In · Vanora Stays';
    if (isAuthenticated) {
      navigate('/team-admin', { replace: true });
      return;
    }
    let mounted = true;
    teamApi
      .getAuthStatus()
      .then((res) => {
        if (!mounted) return;
        setNeedsBootstrap(Boolean(res.needsBootstrap));
      })
      .catch((err) => {
        if (!mounted) return;
        setBackendError(
          err instanceof TeamApiError
            ? err.message
            : 'Unable to reach the Team Admin server. Ensure the Node.js backend is running.'
        );
      })
      .finally(() => {
        if (mounted) setCheckingStatus(false);
      });
    return () => {
      mounted = false;
    };
  }, [isAuthenticated, navigate]);

  async function handleLogin(e: FormEvent) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await teamApi.login(identifier.trim(), password);
      establishSession(res.token, res.user);
      navigate('/team-admin', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed. Please check your credentials.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleBootstrap(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (setupPassword.length < 10) {
      setError('Please choose a strong password with at least 10 characters.');
      return;
    }
    if (setupPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await teamApi.bootstrapSuperAdmin({
        displayName: displayName.trim(),
        username: username.trim().toLowerCase(),
        email: email.trim().toLowerCase(),
        password: setupPassword,
      });
      establishSession(res.token, res.user);
      navigate('/team-admin', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete initial Super Admin setup.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F7F6F2] text-[#1D231F] flex flex-col">
      <header className="border-b border-[#E2DDD3] bg-[#F7F6F2]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link to="/" className="inline-flex items-center gap-2.5 font-serif-display text-2xl font-semibold text-[#1D231F]">
            <VanoraMark size={26} />
            <span>Vanora Stays</span>
          </Link>
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[#525B54] hover:text-[#1D231F]"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Website</span>
          </Link>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-12 sm:py-16">
        <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 bg-white border border-[#E2DDD3] rounded-2xl overflow-hidden shadow-sm">
          {/* Left brand panel */}
          <div className="lg:col-span-5 bg-[#234232] text-[#F7F6F2] p-8 sm:p-10 flex flex-col justify-between">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#D7C4A3]">
                Internal Team Workspace
              </p>
              <h1 className="font-serif-display text-3xl sm:text-4xl font-semibold mt-3 leading-tight text-white">
                Vanora Stays Team Portal
              </h1>
              <p className="text-sm text-[#E2DDD3]/90 mt-4 leading-relaxed">
                Dedicated workspace for Super Admins, Content Managers, and Content Editors to collaborate on SEO guides, editorial reviews, and scheduled publishing to stayvanora.com.
              </p>
            </div>

            <div className="mt-10 pt-6 border-t border-white/15 space-y-3 text-xs text-[#E2DDD3]/90">
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-[#D7C4A3] shrink-0 mt-0.5" />
                <span>Isolated authentication &amp; sessions — completely separate from the Owner Admin Dashboard.</span>
              </div>
              <div className="flex items-start gap-2.5">
                <Lock className="w-4 h-4 text-[#D7C4A3] shrink-0 mt-0.5" />
                <span>Role-based editorial permissions keep live publishing protected.</span>
              </div>
              <p className="pt-2 text-[11px] text-[#E2DDD3]/70">
                Property owner?{' '}
                <Link to="/admin" className="underline underline-offset-4 text-white hover:text-[#D7C4A3]">
                  Go to Owner Admin
                </Link>
              </p>
            </div>
          </div>

          {/* Right auth form */}
          <div className="lg:col-span-7 p-8 sm:p-10 flex flex-col justify-center">
            {checkingStatus ? (
              <div className="py-12 text-center text-sm text-[#525B54]">Checking portal authentication status…</div>
            ) : backendError ? (
              <div className="space-y-4">
                <h2 className="font-serif-display text-2xl font-semibold text-[#1D231F]">Server Connection Needed</h2>
                <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-sm text-amber-900 leading-relaxed">
                  {backendError}
                </div>
                <p className="text-xs text-[#525B54]">
                  For Hostinger deployments, use the Node.js Web App / VPS setup (`dist/server.js`) so separate Team Admin authentication and server-side AI generation stay active.
                </p>
              </div>
            ) : needsBootstrap ? (
              <form onSubmit={handleBootstrap} className="space-y-4">
                <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#8C6D46]">
                  <UserPlus className="w-4 h-4" />
                  <span>One-Time First-Run Setup</span>
                </div>
                <h2 className="font-serif-display text-3xl font-semibold text-[#1D231F]">
                  Claim Team Super Admin
                </h2>
                <p className="text-sm text-[#525B54] leading-relaxed">
                  No Team Super Admin account exists yet. Create your initial Super Admin credentials to unlock team invitations and the AI Blog Studio. This setup screen locks automatically once saved.
                </p>

                {error && (
                  <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">{error}</div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-[#1D231F] mb-1.5" htmlFor="setup-name">
                      Full Name
                    </label>
                    <input
                      id="setup-name"
                      type="text"
                      required
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="e.g. Rohan Sharma"
                      className="w-full px-3.5 py-2.5 text-sm bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#234232]/25 focus:border-[#234232]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#1D231F] mb-1.5" htmlFor="setup-username">
                      Unique Username
                    </label>
                    <input
                      id="setup-username"
                      type="text"
                      required
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="e.g. team-lead"
                      className="w-full px-3.5 py-2.5 text-sm bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#234232]/25 focus:border-[#234232]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#1D231F] mb-1.5" htmlFor="setup-email">
                    Work Email
                  </label>
                  <input
                    id="setup-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="team-admin@stayvanora.com"
                    className="w-full px-3.5 py-2.5 text-sm bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#234232]/25 focus:border-[#234232]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-[#1D231F] mb-1.5" htmlFor="setup-pass">
                      Password (10+ chars)
                    </label>
                    <input
                      id="setup-pass"
                      type="password"
                      required
                      minLength={10}
                      value={setupPassword}
                      onChange={(e) => setSetupPassword(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#234232]/25 focus:border-[#234232]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#1D231F] mb-1.5" htmlFor="setup-confirm">
                      Confirm Password
                    </label>
                    <input
                      id="setup-confirm"
                      type="password"
                      required
                      minLength={10}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#234232]/25 focus:border-[#234232]"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full mt-2 py-3 px-5 rounded-lg bg-[#234232] hover:bg-[#1A3326] text-white text-sm font-semibold transition-colors disabled:opacity-60"
                >
                  {submitting ? 'Creating Team Super Admin…' : 'Create Super Admin & Open Portal'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleLogin} className="space-y-5">
                <div>
                  <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#8C6D46]">
                    <KeyRound className="w-4 h-4" />
                    <span>Team Member Sign In</span>
                  </div>
                  <h2 className="font-serif-display text-3xl font-semibold text-[#1D231F] mt-1">
                    Welcome back
                  </h2>
                  <p className="text-sm text-[#525B54] mt-1">
                    Enter your assigned Vanora Stays team username or work email and password.
                  </p>
                </div>

                {error && (
                  <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">{error}</div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-[#1D231F] mb-1.5" htmlFor="team-identifier">
                    Username or Work Email
                  </label>
                  <input
                    id="team-identifier"
                    type="text"
                    required
                    autoComplete="username"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="username or name@stayvanora.com"
                    className="w-full px-3.5 py-2.5 text-sm bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#234232]/25 focus:border-[#234232]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#1D231F] mb-1.5" htmlFor="team-password">
                    Password
                  </label>
                  <input
                    id="team-password"
                    type="password"
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your team password"
                    className="w-full px-3.5 py-2.5 text-sm bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#234232]/25 focus:border-[#234232]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3 px-5 rounded-lg bg-[#234232] hover:bg-[#1A3326] text-white text-sm font-semibold transition-colors disabled:opacity-60"
                >
                  {submitting ? 'Signing in…' : 'Sign In to Team Portal'}
                </button>

                <p className="text-xs text-[#525B54] leading-relaxed pt-2 border-t border-[#E2DDD3]">
                  Need access or forgot your password? Contact your Team Super Admin for a secure invitation or one-time password reset link.
                </p>
              </form>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}

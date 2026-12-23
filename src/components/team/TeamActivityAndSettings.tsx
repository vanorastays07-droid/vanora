import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Activity, CheckCircle2, KeyRound, RefreshCw, Settings2, ShieldAlert } from 'lucide-react';
import { useTeamAuth } from '../../context/TeamAuthContext';
import { teamApi } from '../../lib/teamApi';
import type { TeamActivityLog, TeamPortalSettings, TeamPortalSettingsStatus } from '../../types/teamPortal';

export function TeamActivityPanel() {
  const { token } = useTeamAuth();
  const [logs, setLogs] = useState<TeamActivityLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterType, setFilterType] = useState('all');
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const res = await teamApi.listActivity(token, 200);
      setLogs(res.logs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load activity log.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = logs.filter((log) => {
    if (filterType !== 'all' && log.targetType !== filterType) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        log.summary.toLowerCase().includes(q) ||
        log.actorUsername.toLowerCase().includes(q) ||
        log.action.toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="bg-white border border-[#E2DDD3] rounded-2xl overflow-hidden">
      <div className="px-5 py-4 border-b border-[#E2DDD3] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Activity className="w-4 h-4 text-[#8C6D46]" />
          <h2 className="font-serif-display text-2xl font-semibold text-[#1D231F]">Team Activity Log</h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search action or user…"
            className="px-3 py-1.5 text-xs bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg"
          />
          <select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value)}
            className="px-3 py-1.5 text-xs bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg"
          >
            <option value="all">All events</option>
            <option value="blog">Blogs</option>
            <option value="ai_studio">AI Studio</option>
            <option value="team_user">Team Accounts</option>
            <option value="auth">Sign-ins &amp; Security</option>
            <option value="scheduler">Auto Scheduler</option>
            <option value="settings">Settings</option>
          </select>
          <button
            type="button"
            onClick={load}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium border border-[#E2DDD3] rounded-lg hover:bg-[#F7F6F2]"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
        </div>
      </div>

      {error && <div className="p-4 text-sm text-red-700 bg-red-50 border-b border-red-200">{error}</div>}

      {loading ? (
        <div className="p-8 text-center text-sm text-[#525B54]">Loading activity log…</div>
      ) : filtered.length === 0 ? (
        <div className="p-8 text-center text-sm text-[#525B54]">No team activity matches this filter yet.</div>
      ) : (
        <div className="divide-y divide-[#E2DDD3] max-h-[600px] overflow-y-auto">
          {filtered.map((log) => (
            <div key={log.id} className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="space-y-0.5">
                <p className="text-sm text-[#1D231F]">{log.summary}</p>
                <p className="text-xs text-[#525B54]">
                  <span className="font-medium text-[#1D231F]">{log.actorName}</span> (@{log.actorUsername}) ·{' '}
                  <span className="uppercase text-[10px] tracking-wider text-[#8C6D46]">{log.actorRole}</span> ·{' '}
                  <code className="font-mono text-[11px]">{log.action}</code>
                </p>
              </div>
              <span className="text-[11px] text-[#525B54] whitespace-nowrap tabular-nums">
                {new Date(log.createdAt).toLocaleString()}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function TeamSettingsPanel({
  status,
  onSettingsUpdated,
}: {
  status: TeamPortalSettingsStatus;
  onSettingsUpdated: (next: TeamPortalSettings) => void;
}) {
  const { token, teamUser, updateCurrentUser } = useTeamAuth();
  const isSuper = teamUser?.role === 'super_admin';

  const [portalName, setPortalName] = useState(status.settings.portalName);
  const [defaultAuthorByline, setDefaultAuthorByline] = useState(status.settings.defaultAuthorByline);
  const [defaultBlogCategory, setDefaultBlogCategory] = useState(status.settings.defaultBlogCategory);
  const [editorialTone, setEditorialTone] = useState(status.settings.editorialTone);
  const [allowEditorAiGeneration, setAllowEditorAiGeneration] = useState(status.settings.allowEditorAiGeneration);
  const [savingSettings, setSavingSettings] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [changingPass, setChangingPass] = useState(false);

  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function handleSaveSettings(e: FormEvent) {
    e.preventDefault();
    if (!token || !isSuper) return;
    setError('');
    setMessage('');
    setSavingSettings(true);
    try {
      const res = await teamApi.updateSettings(token, {
        portalName,
        defaultAuthorByline,
        defaultBlogCategory,
        editorialTone,
        allowEditorAiGeneration,
      });
      onSettingsUpdated(res.settings);
      setMessage('Team Studio settings saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save settings.');
    } finally {
      setSavingSettings(false);
    }
  }

  async function handleChangePassword(e: FormEvent) {
    e.preventDefault();
    if (!token) return;
    setError('');
    setMessage('');
    setChangingPass(true);
    try {
      const res = await teamApi.changeOwnPassword(token, currentPassword, newPassword);
      updateCurrentUser(res.user);
      setCurrentPassword('');
      setNewPassword('');
      setMessage('Your password has been updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to change password.');
    } finally {
      setChangingPass(false);
    }
  }

  return (
    <div className="space-y-6">
      {message && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{message}</span>
        </div>
      )}
      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800">{error}</div>
      )}

      {/* Integration Readiness */}
      <div className="bg-white border border-[#E2DDD3] rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 text-[#8C6D46]" />
          <h2 className="font-serif-display text-2xl font-semibold text-[#1D231F]">
            Server Configuration Checklist
          </h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 text-xs">
          <div className="p-4 rounded-xl bg-[#F7F6F2] border border-[#E2DDD3] space-y-1.5">
            <p className="font-semibold text-[#1D231F]">OpenAI API (AI Blog Studio)</p>
            <p className={status.openAiConfigured ? 'text-emerald-800 font-semibold' : 'text-amber-800 font-semibold'}>
              {status.openAiConfigured ? `Configured (${status.openAiModel})` : 'Pending Setup'}
            </p>
            <p className="text-[#525B54] leading-relaxed">
              Server env var: <code className="font-mono text-[#1D231F]">OPENAI_API_KEY</code> (optional:{' '}
              <code className="font-mono text-[#1D231F]">OPENAI_MODEL</code>).
            </p>
          </div>
          <div className="p-4 rounded-xl bg-[#F7F6F2] border border-[#E2DDD3] space-y-1.5">
            <p className="font-semibold text-[#1D231F]">Invite &amp; Reset Email Delivery</p>
            <p className={status.emailConfigured ? 'text-emerald-800 font-semibold' : 'text-[#525B54] font-semibold'}>
              {status.emailConfigured ? 'Configured' : 'Manual Share Link Mode'}
            </p>
            <p className="text-[#525B54] leading-relaxed">
              Optional env vars: <code className="font-mono text-[#1D231F]">EMAIL_API_URL</code>,{' '}
              <code className="font-mono text-[#1D231F]">EMAIL_API_KEY</code>.
            </p>
          </div>
          <div className="p-4 rounded-xl bg-[#F7F6F2] border border-[#E2DDD3] space-y-1.5">
            <p className="font-semibold text-[#1D231F]">Team Super Admin Auth</p>
            <p className="text-emerald-800 font-semibold">
              {status.envSuperAdminConfigured ? 'Env-Synced Credentials' : 'Claimed DB Account Active'}
            </p>
            <p className="text-[#525B54] leading-relaxed">
              Optional env override: <code className="font-mono text-[#1D231F]">TEAM_SUPER_ADMIN_PASSWORD</code>.
            </p>
          </div>
        </div>
      </div>

      {/* Super Admin Portal Settings */}
      {isSuper && (
        <form onSubmit={handleSaveSettings} className="bg-white border border-[#E2DDD3] rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Settings2 className="w-4 h-4 text-[#8C6D46]" />
            <h3 className="font-serif-display text-2xl font-semibold text-[#1D231F]">Editorial Studio Settings</h3>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold mb-1">Portal Name</label>
              <input
                type="text"
                value={portalName}
                onChange={(e) => setPortalName(e.target.value)}
                className="w-full px-3.5 py-2 text-sm bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Default Author Byline</label>
              <input
                type="text"
                value={defaultAuthorByline}
                onChange={(e) => setDefaultAuthorByline(e.target.value)}
                className="w-full px-3.5 py-2 text-sm bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Default Blog Category</label>
              <input
                type="text"
                value={defaultBlogCategory}
                onChange={(e) => setDefaultBlogCategory(e.target.value)}
                className="w-full px-3.5 py-2 text-sm bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg"
              />
            </div>
            <div className="flex items-center pt-5">
              <label className="inline-flex items-center gap-2.5 text-sm text-[#1D231F] cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowEditorAiGeneration}
                  onChange={(e) => setAllowEditorAiGeneration(e.target.checked)}
                />
                <span>Allow Content Editors to use AI Blog Studio</span>
              </label>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Default Brand Editorial Tone</label>
            <textarea
              rows={2}
              value={editorialTone}
              onChange={(e) => setEditorialTone(e.target.value)}
              className="w-full px-3.5 py-2 text-sm bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg"
            />
          </div>
          <button
            type="submit"
            disabled={savingSettings}
            className="px-5 py-2.5 text-sm font-semibold rounded-lg bg-[#234232] text-white hover:bg-[#1A3326] disabled:opacity-50"
          >
            {savingSettings ? 'Saving…' : 'Save Editorial Settings'}
          </button>
        </form>
      )}

      {/* Own password change */}
      <form onSubmit={handleChangePassword} className="bg-white border border-[#E2DDD3] rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-[#8C6D46]" />
          <h3 className="font-serif-display text-2xl font-semibold text-[#1D231F]">Change My Password</h3>
        </div>
        {teamUser?.mustChangePassword && (
          <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
            You signed in with a temporary password. Please set a personal password (10+ characters) now.
          </div>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-2xl">
          <div>
            <label className="block text-xs font-semibold mb-1">Current Password</label>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full px-3.5 py-2 text-sm bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">New Password (10+ chars)</label>
            <input
              type="password"
              required
              minLength={10}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full px-3.5 py-2 text-sm bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg"
            />
          </div>
        </div>
        <button
          type="submit"
          disabled={changingPass}
          className="px-5 py-2.5 text-sm font-semibold rounded-lg border border-[#234232] text-[#234232] hover:bg-[#234232]/5 disabled:opacity-50"
        >
          {changingPass ? 'Updating…' : 'Update Password'}
        </button>
      </form>
    </div>
  );
}

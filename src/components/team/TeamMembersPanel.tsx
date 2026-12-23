import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Copy,
  KeyRound,
  MailPlus,
  RefreshCw,
  Shield,
  UserCheck,
  UserPlus,
  UserX,
} from 'lucide-react';
import { useTeamAuth } from '../../context/TeamAuthContext';
import { teamApi } from '../../lib/teamApi';
import {
  DEFAULT_ROLE_PERMISSIONS,
  roleLabel,
  type TeamPermissions,
  type TeamRole,
  type TeamUserPublic,
} from '../../types/teamPortal';

const PERMISSION_ITEMS: { key: keyof TeamPermissions; label: string }[] = [
  { key: 'canGenerateAi', label: 'Use AI Blog Studio' },
  { key: 'canCreateEditDrafts', label: 'Create & edit drafts' },
  { key: 'canSubmitForApproval', label: 'Submit for approval' },
  { key: 'canApproveBlogs', label: 'Approve / return blogs' },
  { key: 'canPublishImmediately', label: 'Publish immediately' },
  { key: 'canSchedulePublish', label: 'Schedule publishing' },
  { key: 'canUnpublishDelete', label: 'Unpublish & delete' },
  { key: 'canViewActivity', label: 'View team activity log' },
];

export function TeamMembersPanel({ emailConfigured }: { emailConfigured: boolean }) {
  const { token, teamUser } = useTeamAuth();
  const [users, setUsers] = useState<TeamUserPublic[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [generatedLink, setGeneratedLink] = useState<{ label: string; url: string; emailSent: boolean } | null>(null);

  // Create form
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<TeamRole>('content_editor');
  const [tempPassword, setTempPassword] = useState('');
  const [customPerms, setCustomPerms] = useState<TeamPermissions>({ ...DEFAULT_ROLE_PERMISSIONS.content_editor });
  const [creating, setCreating] = useState(false);

  // Edit user drawer
  const [editingUser, setEditingUser] = useState<TeamUserPublic | null>(null);
  const [editRole, setEditRole] = useState<TeamRole>('content_editor');
  const [editPerms, setEditPerms] = useState<TeamPermissions>({ ...DEFAULT_ROLE_PERMISSIONS.content_editor });
  const [editName, setEditName] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const loadUsers = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const res = await teamApi.listUsers(token);
      setUsers(res.users);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load team members.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  function handleRoleChange(nextRole: TeamRole) {
    setRole(nextRole);
    setCustomPerms({ ...DEFAULT_ROLE_PERMISSIONS[nextRole] });
  }

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    if (!token) return;
    setError('');
    setMessage('');
    setGeneratedLink(null);
    setCreating(true);
    try {
      const res = await teamApi.createUser(token, {
        displayName: displayName.trim(),
        username: username.trim().toLowerCase(),
        email: email.trim().toLowerCase(),
        role,
        permissions: customPerms,
        temporaryPassword: tempPassword.trim() || undefined,
      });
      setUsers((prev) => [res.user, ...prev]);
      setDisplayName('');
      setUsername('');
      setEmail('');
      setTempPassword('');
      setRole('content_editor');
      setCustomPerms({ ...DEFAULT_ROLE_PERMISSIONS.content_editor });
      if (res.inviteUrl) {
        setGeneratedLink({
          label: `Secure invite link for @${res.user.username} (valid 72h)`,
          url: res.inviteUrl,
          emailSent: Boolean(res.emailSent),
        });
      }
      setMessage(
        res.inviteUrl
          ? `Created and generated invite link for @${res.user.username}.`
          : `Created active account for @${res.user.username} with temporary password (change forced at first login).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create team member.');
    } finally {
      setCreating(false);
    }
  }

  function openEdit(u: TeamUserPublic) {
    setEditingUser(u);
    setEditName(u.displayName);
    setEditRole(u.role);
    setEditPerms({ ...u.permissions });
  }

  async function handleSaveEdit() {
    if (!token || !editingUser) return;
    setSavingEdit(true);
    setError('');
    setMessage('');
    try {
      const res = await teamApi.updateUser(token, editingUser.id, {
        displayName: editName.trim(),
        role: editRole,
        permissions: editPerms,
      });
      setUsers((prev) => prev.map((u) => (u.id === res.user.id ? res.user : u)));
      setEditingUser(null);
      setMessage(`Updated role & permissions for @${res.user.username}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update team member.');
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleReissueInvite(u: TeamUserPublic) {
    if (!token) return;
    setError('');
    setMessage('');
    try {
      const res = await teamApi.reissueInvite(token, u.id);
      setUsers((prev) => prev.map((item) => (item.id === res.user.id ? res.user : item)));
      setGeneratedLink({
        label: `Fresh invite link for @${u.username} (valid 72h)`,
        url: res.inviteUrl,
        emailSent: res.emailSent,
      });
      setMessage(`Issued a new invitation link for @${u.username}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to issue invite link.');
    }
  }

  async function handleResetPassword(u: TeamUserPublic) {
    if (!token) return;
    setError('');
    setMessage('');
    try {
      const res = await teamApi.resetUserPassword(token, u.id);
      if (res.resetUrl) {
        setGeneratedLink({
          label: `One-time password reset link for @${u.username} (valid 2h)`,
          url: res.resetUrl,
          emailSent: Boolean(res.emailSent),
        });
      }
      setMessage(`Issued password reset link and signed out existing sessions for @${u.username}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reset password.');
    }
  }

  async function handleToggleStatus(u: TeamUserPublic) {
    if (!token) return;
    setError('');
    setMessage('');
    const nextStatus = u.status === 'deactivated' ? 'active' : 'deactivated';
    try {
      const res = await teamApi.toggleUserStatus(token, u.id, nextStatus);
      setUsers((prev) => prev.map((item) => (item.id === res.user.id ? res.user : item)));
      setMessage(
        nextStatus === 'deactivated'
          ? `Deactivated @${u.username} and revoked all active sessions.`
          : `Reactivated @${u.username}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update account status.');
    }
  }

  return (
    <div className="space-y-6">
      <div className="bg-white border border-[#E2DDD3] rounded-2xl p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="font-serif-display text-2xl sm:text-3xl font-semibold text-[#1D231F]">
              Team Accounts &amp; Permissions
            </h2>
            <p className="text-xs text-[#525B54] mt-1">
              Super Admin accounts here never receive access to the separate Owner Admin Dashboard (/admin).
            </p>
          </div>
          <span className="text-[11px] font-medium px-2.5 py-1 rounded-md bg-[#F7F6F2] border border-[#E2DDD3] text-[#525B54]">
            Email Invites: {emailConfigured ? 'SMTP/API Active' : 'Shareable Link Mode'}
          </span>
        </div>

        {message && (
          <div className="mb-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-900 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{message}</span>
          </div>
        )}
        {error && (
          <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">{error}</div>
        )}

        {generatedLink && (
          <div className="mb-5 p-4 rounded-xl bg-[#F7F6F2] border border-[#8C6D46]/40 space-y-2">
            <p className="text-xs font-semibold text-[#1D231F]">
              {generatedLink.label}{' '}
              {generatedLink.emailSent ? '(also emailed)' : '(share securely with the team member)'}
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                readOnly
                value={generatedLink.url}
                className="flex-1 px-3 py-2 text-xs font-mono bg-white border border-[#E2DDD3] rounded-lg"
              />
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(generatedLink.url);
                  setMessage('Copied secure link to clipboard.');
                }}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#234232] text-white rounded-lg"
              >
                <Copy className="w-3.5 h-3.5" />
                Copy Link
              </button>
            </div>
          </div>
        )}

        <form onSubmit={handleCreate} className="space-y-4 pt-4 border-t border-[#E2DDD3]">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#8C6D46]">
            <UserPlus className="w-4 h-4" />
            <span>Create or Invite Team Member</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-[#1D231F] mb-1">Full Name</label>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g. Ananya Verma"
                className="w-full px-3 py-2 text-sm bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1D231F] mb-1">Unique Username</label>
              <input
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="ananya.editor"
                className="w-full px-3 py-2 text-sm bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1D231F] mb-1">Work Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="ananya@stayvanora.com"
                className="w-full px-3 py-2 text-sm bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1D231F] mb-1">Role</label>
              <select
                value={role}
                onChange={(e) => handleRoleChange(e.target.value as TeamRole)}
                className="w-full px-3 py-2 text-sm bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg"
              >
                <option value="content_editor">Content Editor (draft &amp; submit only)</option>
                <option value="content_manager">Content Manager (approve &amp; publish)</option>
                <option value="super_admin">Super Admin (team &amp; full control)</option>
              </select>
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-[#1D231F] mb-1">
                Optional Temporary Password (leave blank to send secure invite link)
              </label>
              <input
                type="password"
                value={tempPassword}
                onChange={(e) => setTempPassword(e.target.value)}
                placeholder="Min 10 characters — user must change on first sign-in"
                className="w-full px-3 py-2 text-sm bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
            {PERMISSION_ITEMS.map((perm) => {
              const lockedOff =
                role === 'content_editor' &&
                ['canApproveBlogs', 'canPublishImmediately', 'canSchedulePublish', 'canUnpublishDelete'].includes(
                  perm.key
                );
              return (
                <label
                  key={perm.key}
                  className={`flex items-center gap-2 text-xs p-2 rounded-lg border ${
                    lockedOff
                      ? 'bg-stone-100 border-stone-200 text-stone-400 cursor-not-allowed'
                      : 'bg-[#F7F6F2] border-[#E2DDD3] text-[#1D231F] cursor-pointer'
                  }`}
                >
                  <input
                    type="checkbox"
                    disabled={lockedOff}
                    checked={!lockedOff && customPerms[perm.key]}
                    onChange={(e) => setCustomPerms((prev) => ({ ...prev, [perm.key]: e.target.checked }))}
                  />
                  <span>{perm.label}</span>
                </label>
              );
            })}
          </div>

          <button
            type="submit"
            disabled={creating}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg bg-[#234232] hover:bg-[#1A3326] text-white disabled:opacity-50"
          >
            <MailPlus className="w-4 h-4" />
            {creating ? 'Saving…' : tempPassword.trim() ? 'Create Active Account' : 'Create & Generate Invite Link'}
          </button>
        </form>
      </div>

      {/* Directory Table */}
      <div className="bg-white border border-[#E2DDD3] rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E2DDD3] flex items-center justify-between">
          <h3 className="font-serif-display text-xl font-semibold text-[#1D231F]">
            Team Directory ({users.length})
          </h3>
          <button
            type="button"
            onClick={loadUsers}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#E2DDD3] rounded-lg hover:bg-[#F7F6F2]"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
        </div>

        {loading ? (
          <div className="p-8 text-center text-sm text-[#525B54]">Loading team members…</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-[#F7F6F2] text-[11px] font-semibold uppercase tracking-wider text-[#525B54]">
                <tr>
                  <th className="px-5 py-3">Member</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Last Login</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2DDD3]">
                {users.map((u) => (
                  <tr key={u.id} className="hover:bg-[#F7F6F2]/50">
                    <td className="px-5 py-3.5">
                      <p className="font-semibold text-[#1D231F]">{u.displayName}</p>
                      <p className="text-xs text-[#525B54]">
                        @{u.username} · {u.email}
                      </p>
                    </td>
                    <td className="px-4 py-3.5">
                      <span className="inline-flex items-center gap-1 text-xs font-medium px-2.5 py-1 rounded-md bg-[#EFECE6] text-[#1D231F]">
                        <Shield className="w-3 h-3 text-[#8C6D46]" />
                        {roleLabel(u.role)}
                      </span>
                    </td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`text-xs font-semibold px-2 py-0.5 rounded-md ${
                          u.status === 'active'
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            : u.status === 'invited'
                              ? 'bg-amber-50 text-amber-900 border border-amber-200'
                              : 'bg-stone-200 text-stone-700'
                        }`}
                      >
                        {u.status}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-xs text-[#525B54]">
                      {u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString() : 'Never'}
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap space-x-1.5">
                      <button
                        type="button"
                        onClick={() => openEdit(u)}
                        className="px-2.5 py-1 text-xs font-medium border border-[#E2DDD3] rounded-md hover:bg-[#F7F6F2]"
                      >
                        Permissions
                      </button>
                      {u.status === 'invited' && (
                        <button
                          type="button"
                          onClick={() => handleReissueInvite(u)}
                          className="px-2.5 py-1 text-xs font-medium border border-[#8C6D46]/40 text-[#8C6D46] rounded-md hover:bg-[#F7F6F2]"
                        >
                          New Invite
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleResetPassword(u)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium border border-[#E2DDD3] rounded-md hover:bg-[#F7F6F2]"
                      >
                        <KeyRound className="w-3 h-3" />
                        Reset
                      </button>
                      {u.id !== teamUser?.id && (
                        <button
                          type="button"
                          onClick={() => handleToggleStatus(u)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md ${
                            u.status === 'deactivated'
                              ? 'bg-emerald-700 text-white'
                              : 'border border-red-200 text-red-700 hover:bg-red-50'
                          }`}
                        >
                          {u.status === 'deactivated' ? (
                            <>
                              <UserCheck className="w-3 h-3" /> Activate
                            </>
                          ) : (
                            <>
                              <UserX className="w-3 h-3" /> Deactivate
                            </>
                          )}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Inline Permissions Editor Modal */}
      {editingUser && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-white border border-[#E2DDD3] rounded-2xl p-6 space-y-4 shadow-xl">
            <h3 className="font-serif-display text-2xl font-semibold text-[#1D231F]">
              Edit @{editingUser.username}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Display Name</label>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Role</label>
                <select
                  value={editRole}
                  onChange={(e) => {
                    const next = e.target.value as TeamRole;
                    setEditRole(next);
                    setEditPerms({ ...DEFAULT_ROLE_PERMISSIONS[next] });
                  }}
                  className="w-full px-3 py-2 text-sm bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg"
                >
                  <option value="content_editor">Content Editor</option>
                  <option value="content_manager">Content Manager</option>
                  <option value="super_admin">Super Admin</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {PERMISSION_ITEMS.map((perm) => {
                const lockedOff =
                  editRole === 'content_editor' &&
                  ['canApproveBlogs', 'canPublishImmediately', 'canSchedulePublish', 'canUnpublishDelete'].includes(
                    perm.key
                  );
                return (
                  <label
                    key={perm.key}
                    className={`flex items-center gap-2 text-xs p-2 rounded-lg border ${
                      lockedOff
                        ? 'bg-stone-100 border-stone-200 text-stone-400'
                        : 'bg-[#F7F6F2] border-[#E2DDD3] text-[#1D231F]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      disabled={lockedOff}
                      checked={!lockedOff && editPerms[perm.key]}
                      onChange={(e) => setEditPerms((prev) => ({ ...prev, [perm.key]: e.target.checked }))}
                    />
                    <span>{perm.label}</span>
                  </label>
                );
              })}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="px-4 py-2 text-xs font-medium border border-[#E2DDD3] rounded-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingEdit}
                onClick={handleSaveEdit}
                className="px-4 py-2 text-xs font-semibold bg-[#234232] text-white rounded-lg disabled:opacity-50"
              >
                {savingEdit ? 'Saving…' : 'Save Changes'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

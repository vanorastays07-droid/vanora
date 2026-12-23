import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import {
  Activity,
  ExternalLink,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  Search,
  Settings,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { AiBlogStudio } from '../../components/team/AiBlogStudio';
import { TeamActivityPanel, TeamSettingsPanel } from '../../components/team/TeamActivityAndSettings';
import { TeamMembersPanel } from '../../components/team/TeamMembersPanel';
import { VanoraMark } from '../../components/VanoraMark';
import { useTeamAuth } from '../../context/TeamAuthContext';
import { teamApi } from '../../lib/teamApi';
import {
  roleLabel,
  type BlogPostRecord,
  type TeamPortalSettings,
  type TeamPortalSettingsStatus,
} from '../../types/teamPortal';

type PortalSection = 'overview' | 'studio' | 'blogs' | 'team' | 'activity' | 'settings';

export function TeamAdminDashboardPage() {
  const navigate = useNavigate();
  const { token, teamUser, isAuthenticated, signOutTeam } = useTeamAuth();

  const [section, setSection] = useState<PortalSection>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [blogs, setBlogs] = useState<BlogPostRecord[]>([]);
  const [blogFilter, setBlogFilter] = useState('all');
  const [blogSearch, setBlogSearch] = useState('');
  const [selectedBlog, setSelectedBlog] = useState<BlogPostRecord | null>(null);

  const [statusInfo, setStatusInfo] = useState<TeamPortalSettingsStatus | null>(null);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const [settingsRes, blogsRes] = await Promise.all([
        teamApi.getSettings(token),
        teamApi.listBlogs(token, 'all', ''),
      ]);
      setStatusInfo(settingsRes);
      setBlogs(blogsRes.blogs);
    } catch {
      // Session revoked/expired -> redirect to login
      await signOutTeam();
      navigate('/team-admin/login', { replace: true });
    } finally {
      setLoading(false);
    }
  }, [token, signOutTeam, navigate]);

  useEffect(() => {
    document.title = 'Team Admin Portal · Vanora Stays';
    if (!isAuthenticated) return;
    loadData();
  }, [isAuthenticated, loadData]);

  useEffect(() => {
    if (teamUser?.mustChangePassword) {
      setSection('settings');
    }
  }, [teamUser?.mustChangePassword]);

  if (!isAuthenticated || !teamUser) {
    return <Navigate to="/team-admin/login" replace />;
  }

  const navItems: { id: PortalSection; label: string; icon: typeof LayoutDashboard; show: boolean }[] = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard, show: true },
    { id: 'studio', label: 'AI Blog Studio', icon: Sparkles, show: true },
    { id: 'blogs', label: 'All Articles', icon: FileText, show: true },
    { id: 'team', label: 'Team Members', icon: Users, show: teamUser.permissions.canManageTeam },
    { id: 'activity', label: 'Activity Log', icon: Activity, show: teamUser.permissions.canViewActivity },
    { id: 'settings', label: 'Settings & Account', icon: Settings, show: true },
  ];

  const visibleNav = navItems.filter((n) => n.show);

  const filteredBlogs = blogs.filter((b) => {
    if (blogFilter !== 'all' && b.status !== blogFilter) return false;
    if (blogSearch.trim()) {
      const q = blogSearch.toLowerCase();
      return (
        b.seoTitle.toLowerCase().includes(q) ||
        b.slug.toLowerCase().includes(q) ||
        b.authorName.toLowerCase().includes(q) ||
        b.primaryKeyword.toLowerCase().includes(q)
      );
    }
    return true;
  });

  function openNewArticle() {
    setSelectedBlog(null);
    setSection('studio');
    setMobileMenuOpen(false);
  }

  function openBlogForEdit(blog: BlogPostRecord) {
    setSelectedBlog(blog);
    setSection('studio');
    setMobileMenuOpen(false);
  }

  function handleBlogSaved(saved: BlogPostRecord) {
    setBlogs((prev) => {
      const exists = prev.some((b) => b.id === saved.id);
      return exists ? prev.map((b) => (b.id === saved.id ? saved : b)) : [saved, ...prev];
    });
    setSelectedBlog(saved);
    if (token) {
      teamApi.getSettings(token).then(setStatusInfo).catch(() => {});
    }
  }

  function handleBlogDeleted(blogId: string) {
    setBlogs((prev) => prev.filter((b) => b.id !== blogId));
    setSelectedBlog(null);
    setSection('blogs');
    if (token) {
      teamApi.getSettings(token).then(setStatusInfo).catch(() => {});
    }
  }

  function handleSettingsUpdated(next: TeamPortalSettings) {
    setStatusInfo((prev) => (prev ? { ...prev, settings: next } : prev));
  }

  const stats = statusInfo?.stats || {
    totalTeamMembers: 0,
    activeTeamMembers: 0,
    totalBlogs: blogs.length,
    publishedBlogs: blogs.filter((b) => b.status === 'published').length,
    pendingApprovalBlogs: blogs.filter((b) => b.status === 'pending_approval').length,
    scheduledBlogs: blogs.filter((b) => b.status === 'scheduled').length,
    draftBlogs: blogs.filter((b) => b.status === 'draft').length,
  };

  return (
    <div className="min-h-screen bg-[#F7F6F2] text-[#1D231F] flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-[#234232] text-[#F7F6F2] border-r border-[#1A3326]">
        <div className="px-6 h-16 flex items-center gap-2.5 border-b border-white/10">
          <div className="p-1 rounded bg-[#F7F6F2]">
            <VanoraMark size={22} />
          </div>
          <div>
            <p className="font-serif-display text-lg font-semibold leading-none text-white">Vanora Stays</p>
            <p className="text-[10px] tracking-wider uppercase text-[#D7C4A3] mt-0.5">Team Portal</p>
          </div>
        </div>

        <nav className="flex-1 px-3 py-5 space-y-1">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  active ? 'bg-white/15 text-white' : 'text-[#E2DDD3]/85 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10 space-y-3">
          <Link
            to="/blog"
            target="_blank"
            className="flex items-center justify-between px-3 py-2 rounded-lg bg-white/5 hover:bg-white/10 text-xs text-[#E2DDD3]"
          >
            <span>Public Journal</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </Link>
          <div className="px-1">
            <p className="text-xs font-semibold text-white truncate">{teamUser.displayName}</p>
            <p className="text-[11px] text-[#D7C4A3]">{roleLabel(teamUser.role)} · @{teamUser.username}</p>
          </div>
          <button
            type="button"
            onClick={async () => {
              await signOutTeam();
              navigate('/team-admin/login', { replace: true });
            }}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold rounded-lg bg-white/10 hover:bg-white/20 text-white"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Mobile Header */}
      <header className="lg:hidden sticky top-0 z-30 bg-[#234232] text-white px-4 h-14 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="p-0.5 rounded bg-[#F7F6F2]">
            <VanoraMark size={20} />
          </div>
          <span className="font-serif-display text-lg font-semibold">Vanora Team Portal</span>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen((o) => !o)}
          className="p-1.5 rounded-lg bg-white/10"
          aria-label="Toggle menu"
        >
          {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </header>

      {mobileMenuOpen && (
        <div className="lg:hidden bg-[#234232] text-white px-4 pb-4 space-y-1 border-b border-white/10">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setSection(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm ${
                  section === item.id ? 'bg-white/15 text-white' : 'text-[#E2DDD3]'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{item.label}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={async () => {
              await signOutTeam();
              navigate('/team-admin/login', { replace: true });
            }}
            className="w-full flex items-center gap-3 px-3 py-2 text-sm text-amber-200"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1 lg:pl-64">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-7 space-y-6">
          {/* Top Utility Strip */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#8C6D46]">
                {statusInfo?.settings.portalName || 'Vanora Stays Team Studio'}
              </p>
              <h1 className="font-serif-display text-3xl sm:text-4xl font-semibold text-[#1D231F] leading-tight">
                {section === 'overview' && `Welcome, ${teamUser.displayName.split(' ')[0]}`}
                {section === 'studio' && 'Content & AI Studio'}
                {section === 'blogs' && 'Blog Library'}
                {section === 'team' && 'Team Management'}
                {section === 'activity' && 'Activity Audit'}
                {section === 'settings' && 'Settings & Account'}
              </h1>
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={openNewArticle}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold rounded-lg bg-[#234232] hover:bg-[#1A3326] text-white"
              >
                <Plus className="w-4 h-4" />
                New Blog Article
              </button>
            </div>
          </div>

          {loading ? (
            <div className="bg-white border border-[#E2DDD3] rounded-2xl p-10 text-center text-sm text-[#525B54]">
              Loading Team Admin workspace…
            </div>
          ) : section === 'overview' ? (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {[
                  { label: 'Published Live', value: stats.publishedBlogs, note: 'Visible on /blog' },
                  { label: 'Pending Approval', value: stats.pendingApprovalBlogs, note: 'Awaiting manager review' },
                  { label: 'Scheduled', value: stats.scheduledBlogs, note: 'Queued auto-publish' },
                  { label: 'Active Team', value: stats.activeTeamMembers, note: `${stats.totalTeamMembers} total accounts` },
                ].map((kpi) => (
                  <div key={kpi.label} className="bg-white border border-[#E2DDD3] rounded-2xl p-5">
                    <p className="text-xs font-medium text-[#525B54]">{kpi.label}</p>
                    <p className="font-serif-display text-4xl font-semibold text-[#1D231F] mt-1 tabular-nums">
                      {kpi.value}
                    </p>
                    <p className="text-[11px] text-[#8C6D46] mt-1">{kpi.note}</p>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                <div className="lg:col-span-2 bg-white border border-[#E2DDD3] rounded-2xl p-5">
                  <div className="flex items-center justify-between mb-4">
                    <h2 className="font-serif-display text-2xl font-semibold">Recent Articles</h2>
                    <button
                      type="button"
                      onClick={() => setSection('blogs')}
                      className="text-xs font-semibold text-[#234232] underline underline-offset-4"
                    >
                      View all
                    </button>
                  </div>
                  {blogs.length === 0 ? (
                    <div className="py-10 text-center space-y-3">
                      <p className="text-sm text-[#525B54]">No blog articles created yet.</p>
                      <button
                        type="button"
                        onClick={openNewArticle}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#234232] text-white"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        Open AI Blog Studio
                      </button>
                    </div>
                  ) : (
                    <div className="divide-y divide-[#E2DDD3]">
                      {blogs.slice(0, 6).map((b) => (
                        <div key={b.id} className="py-3 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => openBlogForEdit(b)}
                              className="text-sm font-semibold text-[#1D231F] hover:text-[#234232] truncate block text-left"
                            >
                              {b.seoTitle}
                            </button>
                            <p className="text-xs text-[#525B54] truncate">
                              /blog/{b.slug} · {b.authorName}
                            </p>
                          </div>
                          <span className="text-[11px] font-semibold px-2.5 py-1 rounded-md bg-[#EFECE6] text-[#1D231F] shrink-0">
                            {b.status.replace('_', ' ')}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="bg-white border border-[#E2DDD3] rounded-2xl p-5 space-y-4">
                  <h2 className="font-serif-display text-2xl font-semibold">Portal Access &amp; AI</h2>
                  <div className="space-y-2.5 text-xs">
                    <div className="p-3 rounded-xl bg-[#F7F6F2] border border-[#E2DDD3]">
                      <p className="font-semibold text-[#1D231F]">Signed-In Role</p>
                      <p className="text-[#234232] font-medium mt-0.5">{roleLabel(teamUser.role)}</p>
                    </div>
                    <div className="p-3 rounded-xl bg-[#F7F6F2] border border-[#E2DDD3]">
                      <p className="font-semibold text-[#1D231F]">OpenAI Blog Studio</p>
                      <p className="mt-0.5 text-[#525B54]">
                        {statusInfo?.openAiConfigured
                          ? `Ready (${statusInfo.openAiModel})`
                          : 'Add OPENAI_API_KEY in server env vars'}
                      </p>
                    </div>
                    <div className="p-3 rounded-xl bg-[#F7F6F2] border border-[#E2DDD3]">
                      <p className="font-semibold text-[#1D231F]">Admin Separation</p>
                      <p className="mt-0.5 text-[#525B54]">
                        Strictly isolated from the Owner Admin Dashboard. No access to bookings, payments, or owner settings.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : section === 'studio' ? (
            <AiBlogStudio
              initialBlog={selectedBlog}
              openAiConfigured={Boolean(statusInfo?.openAiConfigured)}
              openAiModel={statusInfo?.openAiModel || 'gpt-4o-mini'}
              onSaved={handleBlogSaved}
              onDeleted={handleBlogDeleted}
              onStartFresh={() => setSelectedBlog(null)}
            />
          ) : section === 'blogs' ? (
            <div className="bg-white border border-[#E2DDD3] rounded-2xl overflow-hidden">
              <div className="p-4 sm:p-5 border-b border-[#E2DDD3] flex flex-col sm:flex-row gap-3 justify-between">
                <div className="relative flex-1 max-w-sm">
                  <Search className="w-4 h-4 text-[#525B54] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={blogSearch}
                    onChange={(e) => setBlogSearch(e.target.value)}
                    placeholder="Search title, slug, keyword, author…"
                    className="w-full pl-9 pr-3 py-2 text-xs bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg"
                  />
                </div>
                <select
                  value={blogFilter}
                  onChange={(e) => setBlogFilter(e.target.value)}
                  className="px-3 py-2 text-xs bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg"
                >
                  <option value="all">All statuses ({blogs.length})</option>
                  <option value="draft">Drafts</option>
                  <option value="pending_approval">Pending Approval</option>
                  <option value="approved">Approved</option>
                  <option value="scheduled">Scheduled</option>
                  <option value="published">Published</option>
                  <option value="unpublished">Unpublished</option>
                </select>
              </div>
              {filteredBlogs.length === 0 ? (
                <div className="p-10 text-center text-sm text-[#525B54]">No articles match your current filter.</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-[#F7F6F2] text-[11px] uppercase tracking-wider text-[#525B54]">
                      <tr>
                        <th className="px-5 py-3">Article</th>
                        <th className="px-4 py-3">Category</th>
                        <th className="px-4 py-3">Author</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3">Updated</th>
                        <th className="px-5 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2DDD3]">
                      {filteredBlogs.map((b) => (
                        <tr key={b.id} className="hover:bg-[#F7F6F2]/50">
                          <td className="px-5 py-3.5">
                            <p className="font-semibold text-[#1D231F]">{b.seoTitle}</p>
                            <p className="text-xs text-[#525B54] font-mono">/blog/{b.slug}</p>
                          </td>
                          <td className="px-4 py-3.5 text-xs text-[#525B54]">{b.category}</td>
                          <td className="px-4 py-3.5 text-xs text-[#525B54]">{b.authorName}</td>
                          <td className="px-4 py-3.5">
                            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-[#EFECE6] text-[#1D231F]">
                              {b.status.replace('_', ' ')}
                            </span>
                            {b.scheduledFor && b.status === 'scheduled' && (
                              <p className="text-[10px] text-[#8C6D46] mt-0.5">
                                {new Date(b.scheduledFor).toLocaleString()}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3.5 text-xs text-[#525B54] whitespace-nowrap">
                            {new Date(b.updatedAt).toLocaleDateString()}
                          </td>
                          <td className="px-5 py-3.5 text-right whitespace-nowrap space-x-2">
                            {b.status === 'published' && (
                              <Link
                                to={`/blog/${b.slug}`}
                                target="_blank"
                                className="inline-flex items-center gap-1 text-xs font-medium text-[#234232] underline underline-offset-4"
                              >
                                Live
                              </Link>
                            )}
                            <button
                              type="button"
                              onClick={() => openBlogForEdit(b)}
                              className="px-3 py-1.5 text-xs font-semibold border border-[#E2DDD3] rounded-lg hover:bg-[#F7F6F2]"
                            >
                              Open Studio
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : section === 'team' && teamUser.permissions.canManageTeam ? (
            <TeamMembersPanel emailConfigured={Boolean(statusInfo?.emailConfigured)} />
          ) : section === 'activity' && teamUser.permissions.canViewActivity ? (
            <TeamActivityPanel />
          ) : statusInfo ? (
            <TeamSettingsPanel status={statusInfo} onSettingsUpdated={handleSettingsUpdated} />
          ) : null}
        </div>
      </main>
    </div>
  );
}

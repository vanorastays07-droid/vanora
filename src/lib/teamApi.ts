import type {
  BlogFaqItem,
  BlogImageSuggestion,
  BlogInternalLink,
  BlogPostRecord,
  PublicBlogPost,
  TeamActivityLog,
  TeamPermissions,
  TeamPortalSettings,
  TeamPortalSettingsStatus,
  TeamRole,
  TeamUserPublic,
} from '../types/teamPortal';

export interface GeneratedBlogPackage {
  seoTitle: string;
  slug: string;
  h1: string;
  excerpt: string;
  category: string;
  primaryKeyword: string;
  secondaryKeywords: string[];
  metaDescription: string;
  headingsOutline: { h2: string[]; h3: string[] };
  articleMarkdown: string;
  faqs: BlogFaqItem[];
  imageSuggestions: BlogImageSuggestion[];
  internalLinks: BlogInternalLink[];
  structuredData: Record<string, unknown>;
  aiModel: string;
}

export class TeamApiError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'TeamApiError';
    this.status = status;
    this.code = code;
  }
}

async function requestJson<T>(url: string, options: RequestInit = {}, token?: string | null): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const resp = await fetch(url, { ...options, headers });
  const isJson = resp.headers.get('content-type')?.includes('application/json');
  const payload = isJson ? ((await resp.json()) as Record<string, unknown>) : {};
  if (!resp.ok) {
    const msg =
      typeof payload.error === 'string'
        ? payload.error
        : `Request failed (HTTP ${resp.status}).`;
    throw new TeamApiError(msg, resp.status, typeof payload.code === 'string' ? payload.code : undefined);
  }
  if (!isJson) {
    throw new TeamApiError(
      'Team Portal API requires the Node.js backend server to be running.',
      resp.status || 503,
      'BACKEND_UNAVAILABLE'
    );
  }
  return payload as T;
}

export const teamApi = {
  // Public blog reads
  listPublicBlogs: () => requestJson<{ blogs: PublicBlogPost[] }>('/api/blogs'),
  getPublicBlog: (slug: string) => requestJson<{ blog: PublicBlogPost }>(`/api/blogs/${encodeURIComponent(slug)}`),

  // Team Auth (independent from Owner Firebase Auth)
  getAuthStatus: () =>
    requestJson<{
      needsBootstrap: boolean;
      envSuperAdminConfigured: boolean;
      openAiConfigured: boolean;
      emailConfigured: boolean;
    }>('/api/team-admin/auth/status'),

  bootstrapSuperAdmin: (body: { displayName: string; username: string; email: string; password: string }) =>
    requestJson<{ token: string; user: TeamUserPublic }>('/api/team-admin/auth/bootstrap', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  login: (identifier: string, password: string) =>
    requestJson<{ token: string; user: TeamUserPublic }>('/api/team-admin/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier, password }),
    }),

  acceptInvite: (token: string, password: string) =>
    requestJson<{ token: string; user: TeamUserPublic }>('/api/team-admin/auth/accept-invite', {
      method: 'POST',
      body: JSON.stringify({ token, password }),
    }),

  completeResetPassword: (token: string, password: string) =>
    requestJson<{ token: string; user: TeamUserPublic }>('/api/team-admin/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ token, password }),
    }),

  me: (token: string) => requestJson<{ user: TeamUserPublic }>('/api/team-admin/auth/me', {}, token),

  changeOwnPassword: (token: string, currentPassword: string, newPassword: string) =>
    requestJson<{ updated: boolean; user: TeamUserPublic }>(
      '/api/team-admin/auth/change-password',
      { method: 'POST', body: JSON.stringify({ currentPassword, newPassword }) },
      token
    ),

  logout: (token: string) =>
    requestJson<{ loggedOut: boolean }>('/api/team-admin/auth/logout', { method: 'POST' }, token),

  // Team management (Super Admin)
  listUsers: (token: string) => requestJson<{ users: TeamUserPublic[] }>('/api/team-admin/users', {}, token),

  createUser: (
    token: string,
    body: {
      displayName: string;
      username: string;
      email: string;
      role: TeamRole;
      permissions?: Partial<TeamPermissions>;
      temporaryPassword?: string;
    }
  ) =>
    requestJson<{ user: TeamUserPublic; inviteUrl?: string; emailSent?: boolean }>(
      '/api/team-admin/users',
      { method: 'POST', body: JSON.stringify(body) },
      token
    ),

  updateUser: (
    token: string,
    id: string,
    body: { displayName?: string; role?: TeamRole; permissions?: Partial<TeamPermissions> }
  ) =>
    requestJson<{ user: TeamUserPublic }>(
      `/api/team-admin/users/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify(body) },
      token
    ),

  reissueInvite: (token: string, id: string) =>
    requestJson<{ user: TeamUserPublic; inviteUrl: string; emailSent: boolean }>(
      `/api/team-admin/users/${encodeURIComponent(id)}/invite`,
      { method: 'POST' },
      token
    ),

  resetUserPassword: (token: string, id: string, temporaryPassword?: string) =>
    requestJson<{ user: TeamUserPublic; mode: 'reset_link' | 'temp_password'; resetUrl?: string; emailSent?: boolean }>(
      `/api/team-admin/users/${encodeURIComponent(id)}/reset-password`,
      { method: 'POST', body: JSON.stringify(temporaryPassword ? { temporaryPassword } : {}) },
      token
    ),

  toggleUserStatus: (token: string, id: string, status: 'active' | 'deactivated') =>
    requestJson<{ user: TeamUserPublic }>(
      `/api/team-admin/users/${encodeURIComponent(id)}/toggle-status`,
      { method: 'POST', body: JSON.stringify({ status }) },
      token
    ),

  // Activity & Settings
  listActivity: (token: string, limit = 150) =>
    requestJson<{ logs: TeamActivityLog[] }>(`/api/team-admin/activity?limit=${limit}`, {}, token),

  getSettings: (token: string) => requestJson<TeamPortalSettingsStatus>('/api/team-admin/settings', {}, token),

  updateSettings: (token: string, body: Partial<TeamPortalSettings>) =>
    requestJson<{ settings: TeamPortalSettings }>(
      '/api/team-admin/settings',
      { method: 'PATCH', body: JSON.stringify(body) },
      token
    ),

  // AI Blog Studio
  generateBlog: (
    token: string,
    body: {
      topic: string;
      targetLocation: string;
      targetAudience: string;
      tone: string;
      targetWordCount: number;
      additionalNotes?: string;
    }
  ) =>
    requestJson<{ generated: GeneratedBlogPackage }>(
      '/api/team-admin/ai/generate-blog',
      { method: 'POST', body: JSON.stringify(body) },
      token
    ),

  // Blogs CRUD & Publishing Workflow
  listBlogs: (token: string, status = 'all', search = '') => {
    const qs = new URLSearchParams();
    if (status) qs.set('status', status);
    if (search) qs.set('search', search);
    return requestJson<{ blogs: BlogPostRecord[] }>(`/api/team-admin/blogs?${qs.toString()}`, {}, token);
  },

  createBlog: (token: string, body: Record<string, unknown>) =>
    requestJson<{ blog: BlogPostRecord }>(
      '/api/team-admin/blogs',
      { method: 'POST', body: JSON.stringify(body) },
      token
    ),

  updateBlog: (token: string, id: string, body: Record<string, unknown>) =>
    requestJson<{ blog: BlogPostRecord }>(
      `/api/team-admin/blogs/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify(body) },
      token
    ),

  submitBlog: (token: string, id: string) =>
    requestJson<{ blog: BlogPostRecord }>(
      `/api/team-admin/blogs/${encodeURIComponent(id)}/submit`,
      { method: 'POST' },
      token
    ),

  approveBlog: (token: string, id: string, reviewerNote = '') =>
    requestJson<{ blog: BlogPostRecord }>(
      `/api/team-admin/blogs/${encodeURIComponent(id)}/approve`,
      { method: 'POST', body: JSON.stringify({ reviewerNote }) },
      token
    ),

  requestChanges: (token: string, id: string, reviewerNote: string) =>
    requestJson<{ blog: BlogPostRecord }>(
      `/api/team-admin/blogs/${encodeURIComponent(id)}/request-changes`,
      { method: 'POST', body: JSON.stringify({ reviewerNote }) },
      token
    ),

  publishBlog: (token: string, id: string) =>
    requestJson<{ blog: BlogPostRecord }>(
      `/api/team-admin/blogs/${encodeURIComponent(id)}/publish`,
      { method: 'POST' },
      token
    ),

  scheduleBlog: (token: string, id: string, scheduledFor: string) =>
    requestJson<{ blog: BlogPostRecord }>(
      `/api/team-admin/blogs/${encodeURIComponent(id)}/schedule`,
      { method: 'POST', body: JSON.stringify({ scheduledFor }) },
      token
    ),

  unpublishBlog: (token: string, id: string) =>
    requestJson<{ blog: BlogPostRecord }>(
      `/api/team-admin/blogs/${encodeURIComponent(id)}/unpublish`,
      { method: 'POST' },
      token
    ),

  deleteBlog: (token: string, id: string) =>
    requestJson<{ deleted: boolean }>(
      `/api/team-admin/blogs/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      token
    ),
};

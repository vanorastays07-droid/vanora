import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type {
  BlogFaqItem,
  BlogImageSuggestion,
  BlogInternalLink,
  BlogPostRecord,
  BlogStatus,
  PublicBlogPost,
  TeamAccountStatus,
  TeamActivityLog,
  TeamPermissions,
  TeamPortalSettings,
  TeamRole,
  TeamUserPublic,
} from '../src/types/teamPortal.ts';
import { DEFAULT_ROLE_PERMISSIONS } from '../src/types/teamPortal.ts';

export interface TeamUserInternal extends TeamUserPublic {
  passwordHash?: string;
  passwordSalt?: string;
  inviteTokenHash?: string;
  passwordResetTokenHash?: string;
  isEnvManaged?: boolean;
}

export interface TeamSessionRecord {
  id: string;
  tokenHash: string;
  userId: string;
  createdAt: string;
  expiresAt: string;
  lastSeenAt: string;
}

interface TeamPortalDatabase {
  version: number;
  users: TeamUserInternal[];
  sessions: TeamSessionRecord[];
  blogs: BlogPostRecord[];
  activityLogs: TeamActivityLog[];
  settings: TeamPortalSettings;
}

const SESSION_TTL_MS = 8 * 60 * 60 * 1000; // 8 hours
const INVITE_TTL_MS = 72 * 60 * 60 * 1000; // 72 hours
const RESET_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours
const MAX_ACTIVITY_LOGS = 500;

const DEFAULT_SETTINGS: TeamPortalSettings = {
  portalName: 'Vanora Stays Team Studio',
  defaultAuthorByline: 'Vanora Stays Editorial Team',
  defaultBlogCategory: 'Dehradun Guide',
  editorialTone: 'Warm, refined, grounded, and natural boutique hospitality voice.',
  allowEditorAiGeneration: true,
  requireApprovalForEditors: true,
  updatedAt: new Date().toISOString(),
};

function resolveDataFilePath(): string {
  const configured = process.env.TEAM_PORTAL_DATA_PATH?.trim();
  if (configured) {
    return path.resolve(configured);
  }
  const cwd = process.cwd();
  const baseDir = path.basename(cwd) === 'dist' ? path.resolve(cwd, '..') : cwd;
  return path.resolve(baseDir, 'data', 'vanora-team-portal.json');
}

function ensureDir(filePath: string): void {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

export function hashPassword(password: string, existingSalt?: string): { hash: string; salt: string } {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
  return { hash: derived.toString('hex'), salt };
}

export function verifyPassword(password: string, hash?: string, salt?: string): boolean {
  if (!password || !hash || !salt) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
    const storedBuf = Buffer.from(hash, 'hex');
    if (derived.length !== storedBuf.length) return false;
    return crypto.timingSafeEqual(derived, storedBuf);
  } catch {
    return false;
  }
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function generateOpaqueToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

export function generateId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(8).toString('hex')}`;
}

export function sanitizeSlug(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
}

export function isSafeUrl(url: string): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function toPublicUser(user: TeamUserInternal): TeamUserPublic {
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    status: user.status,
    permissions: { ...user.permissions },
    mustChangePassword: Boolean(user.mustChangePassword),
    lastLoginAt: user.lastLoginAt,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
    createdBy: user.createdBy,
    inviteExpiresAt: user.inviteExpiresAt,
    passwordResetExpiresAt: user.passwordResetExpiresAt,
  };
}

export function toPublicBlog(blog: BlogPostRecord): PublicBlogPost {
  return {
    id: blog.id,
    slug: blog.slug,
    seoTitle: blog.seoTitle,
    h1: blog.h1,
    excerpt: blog.excerpt,
    category: blog.category,
    articleMarkdown: blog.articleMarkdown,
    primaryKeyword: blog.primaryKeyword,
    secondaryKeywords: blog.secondaryKeywords,
    metaDescription: blog.metaDescription,
    faqs: blog.faqs,
    coverImageUrl: blog.coverImageUrl && isSafeUrl(blog.coverImageUrl) ? blog.coverImageUrl : undefined,
    coverImageAlt: blog.coverImageAlt,
    internalLinks: blog.internalLinks.filter((l) => isSafeUrl(l.url)),
    structuredData: blog.structuredData,
    estimatedReadMinutes: blog.estimatedReadMinutes,
    authorName: blog.authorName,
    publishedAt: blog.publishedAt || blog.updatedAt,
    updatedAt: blog.updatedAt,
  };
}

export function normalizePermissionsForRole(
  role: TeamRole,
  override?: Partial<TeamPermissions>
): TeamPermissions {
  const base = { ...DEFAULT_ROLE_PERMISSIONS[role] };
  if (!override) return base;

  const merged: TeamPermissions = {
    canGenerateAi: typeof override.canGenerateAi === 'boolean' ? override.canGenerateAi : base.canGenerateAi,
    canCreateEditDrafts:
      typeof override.canCreateEditDrafts === 'boolean' ? override.canCreateEditDrafts : base.canCreateEditDrafts,
    canSubmitForApproval:
      typeof override.canSubmitForApproval === 'boolean' ? override.canSubmitForApproval : base.canSubmitForApproval,
    canApproveBlogs: typeof override.canApproveBlogs === 'boolean' ? override.canApproveBlogs : base.canApproveBlogs,
    canPublishImmediately:
      typeof override.canPublishImmediately === 'boolean' ? override.canPublishImmediately : base.canPublishImmediately,
    canSchedulePublish:
      typeof override.canSchedulePublish === 'boolean' ? override.canSchedulePublish : base.canSchedulePublish,
    canUnpublishDelete:
      typeof override.canUnpublishDelete === 'boolean' ? override.canUnpublishDelete : base.canUnpublishDelete,
    canManageTeam: role === 'super_admin',
    canViewActivity: typeof override.canViewActivity === 'boolean' ? override.canViewActivity : base.canViewActivity,
  };

  // Enforce strict guardrails: Content Editors cannot publish, approve, schedule, or manage team unless explicitly elevated in role
  if (role === 'content_editor') {
    merged.canApproveBlogs = false;
    merged.canPublishImmediately = false;
    merged.canSchedulePublish = false;
    merged.canUnpublishDelete = false;
    merged.canManageTeam = false;
  }
  if (role !== 'super_admin') {
    merged.canManageTeam = false;
  }
  return merged;
}

export function estimateReadMinutes(markdown: string): number {
  const words = String(markdown || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
  return Math.max(1, Math.round(words / 210));
}

export function buildArticleStructuredData(params: {
  seoTitle: string;
  h1: string;
  metaDescription: string;
  slug: string;
  authorName: string;
  publishedAt?: string;
  updatedAt: string;
  coverImageUrl?: string;
  faqs: BlogFaqItem[];
  appBaseUrl?: string;
}): Record<string, unknown> {
  const base = (params.appBaseUrl || process.env.APP_URL || 'https://stayvanora.com').replace(/\/+$/, '');
  const articleUrl = `${base}/blog/${params.slug}`;
  const article: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: params.h1 || params.seoTitle,
    description: params.metaDescription,
    mainEntityOfPage: {
      '@type': 'WebPage',
      '@id': articleUrl,
    },
    author: {
      '@type': 'Organization',
      name: params.authorName || 'Vanora Stays Editorial Team',
    },
    publisher: {
      '@type': 'Organization',
      name: 'Vanora Stays',
      url: base,
    },
    datePublished: params.publishedAt || params.updatedAt,
    dateModified: params.updatedAt,
  };

  if (params.coverImageUrl && isSafeUrl(params.coverImageUrl)) {
    article.image = params.coverImageUrl.startsWith('/')
      ? `${base}${params.coverImageUrl}`
      : params.coverImageUrl;
  }

  if (params.faqs.length > 0) {
    return {
      '@context': 'https://schema.org',
      '@graph': [
        article,
        {
          '@type': 'FAQPage',
          mainEntity: params.faqs.slice(0, 12).map((faq) => ({
            '@type': 'Question',
            name: faq.question,
            acceptedAnswer: {
              '@type': 'Answer',
              text: faq.answer,
            },
          })),
        },
      ],
    };
  }

  return article;
}

class TeamPortalStore {
  private db: TeamPortalDatabase;
  private filePath: string;
  private writeChain: Promise<void> = Promise.resolve();

  constructor() {
    this.filePath = resolveDataFilePath();
    this.db = this.loadFromDisk();
    this.pruneExpiredSessions();
    this.syncEnvSuperAdmin();
  }

  private emptyDb(): TeamPortalDatabase {
    return {
      version: 1,
      users: [],
      sessions: [],
      blogs: [],
      activityLogs: [],
      settings: { ...DEFAULT_SETTINGS },
    };
  }

  private loadFromDisk(): TeamPortalDatabase {
    try {
      if (!fs.existsSync(this.filePath)) {
        return this.emptyDb();
      }
      const raw = fs.readFileSync(this.filePath, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<TeamPortalDatabase>;
      return {
        version: typeof parsed.version === 'number' ? parsed.version : 1,
        users: Array.isArray(parsed.users) ? parsed.users : [],
        sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
        blogs: Array.isArray(parsed.blogs) ? parsed.blogs : [],
        activityLogs: Array.isArray(parsed.activityLogs) ? parsed.activityLogs : [],
        settings: parsed.settings ? { ...DEFAULT_SETTINGS, ...parsed.settings } : { ...DEFAULT_SETTINGS },
      };
    } catch (err) {
      console.error('Failed to read team portal database, initializing empty state:', err);
      return this.emptyDb();
    }
  }

  private persist(): void {
    const snapshot = JSON.stringify(this.db, null, 2);
    this.writeChain = this.writeChain
      .then(() => {
        ensureDir(this.filePath);
        const tmpPath = `${this.filePath}.${process.pid}.${Date.now()}.tmp`;
        fs.writeFileSync(tmpPath, snapshot, { encoding: 'utf-8', mode: 0o600 });
        fs.renameSync(tmpPath, this.filePath);
      })
      .catch((err) => {
        console.error('Failed to persist team portal database:', err);
      });
  }

  public isEnvSuperAdminConfigured(): boolean {
    return Boolean(process.env.TEAM_SUPER_ADMIN_PASSWORD && process.env.TEAM_SUPER_ADMIN_PASSWORD.trim().length >= 8);
  }

  // Env-configured super admin always overrides fallback claimed hash (per security policy)
  public syncEnvSuperAdmin(): void {
    const envPassword = process.env.TEAM_SUPER_ADMIN_PASSWORD?.trim();
    if (!envPassword || envPassword.length < 8) return;

    const envUsername = (process.env.TEAM_SUPER_ADMIN_USERNAME || 'team-super-admin')
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9._-]/g, '-');
    const envEmail = (process.env.TEAM_SUPER_ADMIN_EMAIL || 'team-admin@stayvanora.com').toLowerCase().trim();
    const now = new Date().toISOString();

    const existing =
      this.db.users.find((u) => u.isEnvManaged) ||
      this.db.users.find((u) => u.username === envUsername || u.email === envEmail);

    const { hash, salt } = hashPassword(envPassword);
    if (existing) {
      existing.username = envUsername;
      existing.email = envEmail;
      existing.role = 'super_admin';
      existing.status = 'active';
      existing.permissions = { ...DEFAULT_ROLE_PERMISSIONS.super_admin };
      existing.passwordHash = hash;
      existing.passwordSalt = salt;
      existing.mustChangePassword = false;
      existing.isEnvManaged = true;
      existing.updatedAt = now;
    } else {
      this.db.users.push({
        id: generateId('tm'),
        username: envUsername,
        email: envEmail,
        displayName: 'Team Super Admin',
        role: 'super_admin',
        status: 'active',
        permissions: { ...DEFAULT_ROLE_PERMISSIONS.super_admin },
        passwordHash: hash,
        passwordSalt: salt,
        mustChangePassword: false,
        isEnvManaged: true,
        createdAt: now,
        updatedAt: now,
      });
    }
    this.persist();
  }

  public needsBootstrap(): boolean {
    if (this.isEnvSuperAdminConfigured()) return false;
    return !this.db.users.some((u) => u.role === 'super_admin' && u.status === 'active' && Boolean(u.passwordHash));
  }

  public pruneExpiredSessions(): void {
    const nowMs = Date.now();
    const before = this.db.sessions.length;
    this.db.sessions = this.db.sessions.filter((s) => new Date(s.expiresAt).getTime() > nowMs);
    if (this.db.sessions.length !== before) {
      this.persist();
    }
  }

  public addActivity(entry: {
    actorId: string;
    actorName: string;
    actorUsername: string;
    actorRole: TeamRole | 'system';
    action: string;
    targetType: TeamActivityLog['targetType'];
    targetId?: string;
    summary: string;
  }): void {
    this.db.activityLogs.unshift({
      id: generateId('act'),
      ...entry,
      createdAt: new Date().toISOString(),
    });
    if (this.db.activityLogs.length > MAX_ACTIVITY_LOGS) {
      this.db.activityLogs = this.db.activityLogs.slice(0, MAX_ACTIVITY_LOGS);
    }
    this.persist();
  }

  public bootstrapSuperAdmin(input: {
    displayName: string;
    username: string;
    email: string;
    password: string;
  }): { user: TeamUserInternal; token: string } {
    if (!this.needsBootstrap()) {
      throw new Error('BOOTSTRAP_LOCKED');
    }
    const now = new Date().toISOString();
    const { hash, salt } = hashPassword(input.password);
    const user: TeamUserInternal = {
      id: generateId('tm'),
      username: input.username.toLowerCase().trim(),
      email: input.email.toLowerCase().trim(),
      displayName: input.displayName.trim(),
      role: 'super_admin',
      status: 'active',
      permissions: { ...DEFAULT_ROLE_PERMISSIONS.super_admin },
      passwordHash: hash,
      passwordSalt: salt,
      mustChangePassword: false,
      lastLoginAt: now,
      createdAt: now,
      updatedAt: now,
    };
    this.db.users.push(user);
    const token = this.createSession(user.id);
    this.addActivity({
      actorId: user.id,
      actorName: user.displayName,
      actorUsername: user.username,
      actorRole: 'super_admin',
      action: 'portal_bootstrapped',
      targetType: 'auth',
      targetId: user.id,
      summary: `Initial Team Super Admin account claimed (${user.username}).`,
    });
    return { user, token };
  }

  public findUserByIdentifier(identifier: string): TeamUserInternal | undefined {
    const clean = identifier.toLowerCase().trim();
    return this.db.users.find((u) => u.username === clean || u.email === clean);
  }

  public getUserById(id: string): TeamUserInternal | undefined {
    return this.db.users.find((u) => u.id === id);
  }

  public listUsers(): TeamUserPublic[] {
    return this.db.users
      .slice()
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .map(toPublicUser);
  }

  public createTeamUser(input: {
    displayName: string;
    username: string;
    email: string;
    role: TeamRole;
    permissions?: Partial<TeamPermissions>;
    temporaryPassword?: string;
    createdBy: TeamUserInternal;
  }): { user: TeamUserInternal; inviteToken?: string } {
    const username = input.username.toLowerCase().trim();
    const email = input.email.toLowerCase().trim();
    if (this.db.users.some((u) => u.username === username)) {
      throw new Error('USERNAME_EXISTS');
    }
    if (this.db.users.some((u) => u.email === email)) {
      throw new Error('EMAIL_EXISTS');
    }

    const now = new Date().toISOString();
    const permissions = normalizePermissionsForRole(input.role, input.permissions);

    let status: TeamAccountStatus = 'invited';
    let passwordHash: string | undefined;
    let passwordSalt: string | undefined;
    let mustChangePassword = false;
    let inviteToken: string | undefined;
    let inviteTokenHash: string | undefined;
    let inviteExpiresAt: string | undefined;

    if (input.temporaryPassword && input.temporaryPassword.length >= 8) {
      const hashed = hashPassword(input.temporaryPassword);
      passwordHash = hashed.hash;
      passwordSalt = hashed.salt;
      status = 'active';
      mustChangePassword = true;
    } else {
      inviteToken = generateOpaqueToken();
      inviteTokenHash = hashToken(inviteToken);
      inviteExpiresAt = new Date(Date.now() + INVITE_TTL_MS).toISOString();
    }

    const user: TeamUserInternal = {
      id: generateId('tm'),
      username,
      email,
      displayName: input.displayName.trim(),
      role: input.role,
      status,
      permissions,
      passwordHash,
      passwordSalt,
      mustChangePassword,
      inviteTokenHash,
      inviteExpiresAt,
      createdAt: now,
      updatedAt: now,
      createdBy: input.createdBy.username,
    };

    this.db.users.push(user);
    this.addActivity({
      actorId: input.createdBy.id,
      actorName: input.createdBy.displayName,
      actorUsername: input.createdBy.username,
      actorRole: input.createdBy.role,
      action: status === 'invited' ? 'team_member_invited' : 'team_member_created',
      targetType: 'team_user',
      targetId: user.id,
      summary: `${status === 'invited' ? 'Invited' : 'Created'} ${user.displayName} (@${user.username}) as ${user.role}.`,
    });
    return { user, inviteToken };
  }

  public updateTeamUser(
    targetId: string,
    patch: {
      displayName?: string;
      role?: TeamRole;
      permissions?: Partial<TeamPermissions>;
    },
    actor: TeamUserInternal
  ): TeamUserInternal {
    const user = this.getUserById(targetId);
    if (!user) throw new Error('USER_NOT_FOUND');

    if (user.role === 'super_admin' && patch.role && patch.role !== 'super_admin') {
      const activeSupers = this.db.users.filter((u) => u.role === 'super_admin' && u.status === 'active');
      if (activeSupers.length <= 1) {
        throw new Error('LAST_SUPER_ADMIN');
      }
    }

    if (patch.displayName && patch.displayName.trim().length >= 2) {
      user.displayName = patch.displayName.trim().slice(0, 120);
    }
    const nextRole = patch.role || user.role;
    user.role = nextRole;
    user.permissions = normalizePermissionsForRole(nextRole, patch.permissions ?? user.permissions);
    user.updatedAt = new Date().toISOString();

    this.addActivity({
      actorId: actor.id,
      actorName: actor.displayName,
      actorUsername: actor.username,
      actorRole: actor.role,
      action: 'team_member_updated',
      targetType: 'team_user',
      targetId: user.id,
      summary: `Updated role/permissions for @${user.username} (${user.role}).`,
    });
    return user;
  }

  public issueInviteToken(targetId: string, actor: TeamUserInternal): { user: TeamUserInternal; inviteToken: string } {
    const user = this.getUserById(targetId);
    if (!user) throw new Error('USER_NOT_FOUND');
    const inviteToken = generateOpaqueToken();
    user.inviteTokenHash = hashToken(inviteToken);
    user.inviteExpiresAt = new Date(Date.now() + INVITE_TTL_MS).toISOString();
    if (user.status === 'deactivated') {
      user.status = 'invited';
    }
    user.updatedAt = new Date().toISOString();
    this.revokeAllSessionsForUser(user.id);
    this.addActivity({
      actorId: actor.id,
      actorName: actor.displayName,
      actorUsername: actor.username,
      actorRole: actor.role,
      action: 'invite_link_issued',
      targetType: 'team_user',
      targetId: user.id,
      summary: `Generated fresh secure invite link for @${user.username}.`,
    });
    return { user, inviteToken };
  }

  public acceptInvite(token: string, password: string): { user: TeamUserInternal; sessionToken: string } {
    const tokenHash = hashToken(token);
    const nowMs = Date.now();
    const user = this.db.users.find(
      (u) => u.inviteTokenHash === tokenHash && u.inviteExpiresAt && new Date(u.inviteExpiresAt).getTime() > nowMs
    );
    if (!user) throw new Error('INVALID_OR_EXPIRED_TOKEN');

    const { hash, salt } = hashPassword(password);
    const now = new Date().toISOString();
    user.passwordHash = hash;
    user.passwordSalt = salt;
    user.status = 'active';
    user.mustChangePassword = false;
    user.inviteTokenHash = undefined;
    user.inviteExpiresAt = undefined;
    user.lastLoginAt = now;
    user.updatedAt = now;

    this.revokeAllSessionsForUser(user.id);
    const sessionToken = this.createSession(user.id);
    this.addActivity({
      actorId: user.id,
      actorName: user.displayName,
      actorUsername: user.username,
      actorRole: user.role,
      action: 'invite_accepted',
      targetType: 'auth',
      targetId: user.id,
      summary: `@${user.username} accepted invitation and activated account.`,
    });
    return { user, sessionToken };
  }

  public issuePasswordReset(
    targetId: string,
    actor: TeamUserInternal,
    temporaryPassword?: string
  ): { user: TeamUserInternal; resetToken?: string; mode: 'reset_link' | 'temp_password' } {
    const user = this.getUserById(targetId);
    if (!user) throw new Error('USER_NOT_FOUND');
    if (user.isEnvManaged) {
      throw new Error('ENV_MANAGED_USER');
    }

    const now = new Date().toISOString();
    this.revokeAllSessionsForUser(user.id);

    if (temporaryPassword && temporaryPassword.length >= 8) {
      const { hash, salt } = hashPassword(temporaryPassword);
      user.passwordHash = hash;
      user.passwordSalt = salt;
      user.mustChangePassword = true;
      user.passwordResetTokenHash = undefined;
      user.passwordResetExpiresAt = undefined;
      user.status = 'active';
      user.updatedAt = now;
      this.addActivity({
        actorId: actor.id,
        actorName: actor.displayName,
        actorUsername: actor.username,
        actorRole: actor.role,
        action: 'password_reset_temp',
        targetType: 'team_user',
        targetId: user.id,
        summary: `Set temporary password (change required) and revoked sessions for @${user.username}.`,
      });
      return { user, mode: 'temp_password' };
    }

    const resetToken = generateOpaqueToken();
    user.passwordResetTokenHash = hashToken(resetToken);
    user.passwordResetExpiresAt = new Date(Date.now() + RESET_TTL_MS).toISOString();
    user.updatedAt = now;
    this.addActivity({
      actorId: actor.id,
      actorName: actor.displayName,
      actorUsername: actor.username,
      actorRole: actor.role,
      action: 'password_reset_issued',
      targetType: 'team_user',
      targetId: user.id,
      summary: `Issued secure password reset link and revoked sessions for @${user.username}.`,
    });
    return { user, resetToken, mode: 'reset_link' };
  }

  public completePasswordReset(token: string, newPassword: string): { user: TeamUserInternal; sessionToken: string } {
    const tokenHash = hashToken(token);
    const nowMs = Date.now();
    const user = this.db.users.find(
      (u) =>
        u.passwordResetTokenHash === tokenHash &&
        u.passwordResetExpiresAt &&
        new Date(u.passwordResetExpiresAt).getTime() > nowMs
    );
    if (!user) throw new Error('INVALID_OR_EXPIRED_TOKEN');

    const { hash, salt } = hashPassword(newPassword);
    const now = new Date().toISOString();
    user.passwordHash = hash;
    user.passwordSalt = salt;
    user.mustChangePassword = false;
    user.passwordResetTokenHash = undefined;
    user.passwordResetExpiresAt = undefined;
    if (user.status === 'invited') user.status = 'active';
    user.lastLoginAt = now;
    user.updatedAt = now;

    this.revokeAllSessionsForUser(user.id);
    const sessionToken = this.createSession(user.id);
    this.addActivity({
      actorId: user.id,
      actorName: user.displayName,
      actorUsername: user.username,
      actorRole: user.role,
      action: 'password_reset_completed',
      targetType: 'auth',
      targetId: user.id,
      summary: `@${user.username} completed password reset.`,
    });
    return { user, sessionToken };
  }

  public changeOwnPassword(user: TeamUserInternal, currentPassword: string, newPassword: string): void {
    if (user.isEnvManaged) throw new Error('ENV_MANAGED_USER');
    if (!verifyPassword(currentPassword, user.passwordHash, user.passwordSalt)) {
      throw new Error('INVALID_CURRENT_PASSWORD');
    }
    const { hash, salt } = hashPassword(newPassword);
    user.passwordHash = hash;
    user.passwordSalt = salt;
    user.mustChangePassword = false;
    user.updatedAt = new Date().toISOString();
    this.persist();
    this.addActivity({
      actorId: user.id,
      actorName: user.displayName,
      actorUsername: user.username,
      actorRole: user.role,
      action: 'password_changed',
      targetType: 'auth',
      targetId: user.id,
      summary: `@${user.username} updated their password.`,
    });
  }

  public setUserStatus(targetId: string, status: TeamAccountStatus, actor: TeamUserInternal): TeamUserInternal {
    const user = this.getUserById(targetId);
    if (!user) throw new Error('USER_NOT_FOUND');
    if (status === 'deactivated' && user.id === actor.id) {
      throw new Error('CANNOT_DEACTIVATE_SELF');
    }
    if (status === 'deactivated' && user.role === 'super_admin') {
      const activeSupers = this.db.users.filter((u) => u.role === 'super_admin' && u.status === 'active');
      if (activeSupers.length <= 1) {
        throw new Error('LAST_SUPER_ADMIN');
      }
    }
    user.status = status;
    user.updatedAt = new Date().toISOString();
    if (status === 'deactivated') {
      this.revokeAllSessionsForUser(user.id);
    }
    this.addActivity({
      actorId: actor.id,
      actorName: actor.displayName,
      actorUsername: actor.username,
      actorRole: actor.role,
      action: status === 'deactivated' ? 'team_member_deactivated' : 'team_member_reactivated',
      targetType: 'team_user',
      targetId: user.id,
      summary: `${status === 'deactivated' ? 'Deactivated' : 'Reactivated'} account @${user.username}.`,
    });
    return user;
  }

  public createSession(userId: string): string {
    const token = generateOpaqueToken();
    const now = new Date();
    const expires = new Date(now.getTime() + SESSION_TTL_MS);
    this.db.sessions.push({
      id: generateId('ses'),
      tokenHash: hashToken(token),
      userId,
      createdAt: now.toISOString(),
      expiresAt: expires.toISOString(),
      lastSeenAt: now.toISOString(),
    });
    this.persist();
    return token;
  }

  public authenticateSession(token: string): TeamUserInternal | null {
    const tokenHash = hashToken(token);
    const nowMs = Date.now();
    const session = this.db.sessions.find((s) => s.tokenHash === tokenHash);
    if (!session) return null;
    if (new Date(session.expiresAt).getTime() <= nowMs) {
      this.db.sessions = this.db.sessions.filter((s) => s.id !== session.id);
      this.persist();
      return null;
    }
    const user = this.getUserById(session.userId);
    if (!user || user.status !== 'active') {
      this.db.sessions = this.db.sessions.filter((s) => s.id !== session.id);
      this.persist();
      return null;
    }
    session.lastSeenAt = new Date().toISOString();
    return user;
  }

  public revokeSession(token: string): void {
    const tokenHash = hashToken(token);
    this.db.sessions = this.db.sessions.filter((s) => s.tokenHash !== tokenHash);
    this.persist();
  }

  public revokeAllSessionsForUser(userId: string): void {
    this.db.sessions = this.db.sessions.filter((s) => s.userId !== userId);
    this.persist();
  }

  public markLogin(user: TeamUserInternal): void {
    user.lastLoginAt = new Date().toISOString();
    this.persist();
    this.addActivity({
      actorId: user.id,
      actorName: user.displayName,
      actorUsername: user.username,
      actorRole: user.role,
      action: 'team_login',
      targetType: 'auth',
      targetId: user.id,
      summary: `@${user.username} signed in to Team Admin Portal.`,
    });
  }

  // -------------------------------------------------------
  // Settings & Stats
  // -------------------------------------------------------
  public getSettings(): TeamPortalSettings {
    return { ...this.db.settings };
  }

  public updateSettings(patch: Partial<TeamPortalSettings>, actor: TeamUserInternal): TeamPortalSettings {
    const s = this.db.settings;
    if (typeof patch.portalName === 'string' && patch.portalName.trim()) {
      s.portalName = patch.portalName.trim().slice(0, 80);
    }
    if (typeof patch.defaultAuthorByline === 'string' && patch.defaultAuthorByline.trim()) {
      s.defaultAuthorByline = patch.defaultAuthorByline.trim().slice(0, 120);
    }
    if (typeof patch.defaultBlogCategory === 'string' && patch.defaultBlogCategory.trim()) {
      s.defaultBlogCategory = patch.defaultBlogCategory.trim().slice(0, 60);
    }
    if (typeof patch.editorialTone === 'string') {
      s.editorialTone = patch.editorialTone.trim().slice(0, 300);
    }
    if (typeof patch.allowEditorAiGeneration === 'boolean') {
      s.allowEditorAiGeneration = patch.allowEditorAiGeneration;
    }
    if (typeof patch.requireApprovalForEditors === 'boolean') {
      s.requireApprovalForEditors = patch.requireApprovalForEditors;
    }
    s.updatedAt = new Date().toISOString();
    this.persist();
    this.addActivity({
      actorId: actor.id,
      actorName: actor.displayName,
      actorUsername: actor.username,
      actorRole: actor.role,
      action: 'settings_updated',
      targetType: 'settings',
      summary: `Updated Team Studio editorial settings.`,
    });
    return { ...s };
  }

  public getStats() {
    this.promoteDueScheduledBlogs();
    return {
      totalTeamMembers: this.db.users.length,
      activeTeamMembers: this.db.users.filter((u) => u.status === 'active').length,
      totalBlogs: this.db.blogs.length,
      publishedBlogs: this.db.blogs.filter((b) => b.status === 'published').length,
      pendingApprovalBlogs: this.db.blogs.filter((b) => b.status === 'pending_approval').length,
      scheduledBlogs: this.db.blogs.filter((b) => b.status === 'scheduled').length,
      draftBlogs: this.db.blogs.filter((b) => b.status === 'draft').length,
    };
  }

  public listActivity(limit = 120): TeamActivityLog[] {
    return this.db.activityLogs.slice(0, Math.min(300, Math.max(1, limit)));
  }

  // -------------------------------------------------------
  // Blog CRUD & Scheduling
  // -------------------------------------------------------
  public promoteDueScheduledBlogs(): number {
    const nowMs = Date.now();
    const nowIso = new Date().toISOString();
    let promoted = 0;

    for (const blog of this.db.blogs) {
      if (blog.status === 'scheduled' && blog.scheduledFor) {
        const dueMs = new Date(blog.scheduledFor).getTime();
        if (!Number.isNaN(dueMs) && dueMs <= nowMs) {
          blog.status = 'published';
          blog.publishedAt = blog.scheduledFor;
          blog.updatedAt = nowIso;
          promoted += 1;
          this.db.activityLogs.unshift({
            id: generateId('act'),
            actorId: 'system',
            actorName: 'Auto Scheduler',
            actorUsername: 'scheduler',
            actorRole: 'system',
            action: 'blog_auto_published',
            targetType: 'scheduler',
            targetId: blog.id,
            summary: `Automatically published scheduled article "${blog.seoTitle}" (/blog/${blog.slug}).`,
            createdAt: nowIso,
          });
        }
      }
    }

    if (promoted > 0) {
      if (this.db.activityLogs.length > MAX_ACTIVITY_LOGS) {
        this.db.activityLogs = this.db.activityLogs.slice(0, MAX_ACTIVITY_LOGS);
      }
      this.persist();
    }
    return promoted;
  }

  public ensureUniqueSlug(desired: string, excludeBlogId?: string): string {
    const base = sanitizeSlug(desired) || `vanora-guide-${Date.now().toString().slice(-6)}`;
    let candidate = base;
    let suffix = 2;
    while (this.db.blogs.some((b) => b.slug === candidate && b.id !== excludeBlogId)) {
      candidate = `${base}-${suffix}`;
      suffix += 1;
    }
    return candidate;
  }

  public listBlogsAdmin(filter?: { status?: string; search?: string }): BlogPostRecord[] {
    this.promoteDueScheduledBlogs();
    let rows = this.db.blogs.slice();
    if (filter?.status && filter.status !== 'all') {
      rows = rows.filter((b) => b.status === filter.status);
    }
    if (filter?.search?.trim()) {
      const q = filter.search.toLowerCase().trim();
      rows = rows.filter(
        (b) =>
          b.seoTitle.toLowerCase().includes(q) ||
          b.h1.toLowerCase().includes(q) ||
          b.slug.toLowerCase().includes(q) ||
          b.primaryKeyword.toLowerCase().includes(q) ||
          b.authorName.toLowerCase().includes(q)
      );
    }
    return rows.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  }

  public getBlogById(id: string): BlogPostRecord | undefined {
    this.promoteDueScheduledBlogs();
    return this.db.blogs.find((b) => b.id === id);
  }

  public listPublishedBlogs(): PublicBlogPost[] {
    this.promoteDueScheduledBlogs();
    return this.db.blogs
      .filter((b) => b.status === 'published')
      .sort(
        (a, b) =>
          new Date(b.publishedAt || b.updatedAt).getTime() - new Date(a.publishedAt || a.updatedAt).getTime()
      )
      .map(toPublicBlog);
  }

  public getPublishedBlogBySlug(slug: string): PublicBlogPost | undefined {
    this.promoteDueScheduledBlogs();
    const clean = sanitizeSlug(slug);
    const blog = this.db.blogs.find((b) => b.slug === clean && b.status === 'published');
    return blog ? toPublicBlog(blog) : undefined;
  }

  public getPublishedSlugs(): string[] {
    this.promoteDueScheduledBlogs();
    return this.db.blogs.filter((b) => b.status === 'published').map((b) => b.slug);
  }

  public createBlog(
    input: {
      seoTitle: string;
      slug?: string;
      h1: string;
      excerpt?: string;
      category?: string;
      articleMarkdown: string;
      headingsOutline?: { h2?: string[]; h3?: string[] };
      primaryKeyword?: string;
      secondaryKeywords?: string[];
      metaDescription?: string;
      faqs?: BlogFaqItem[];
      imageSuggestions?: BlogImageSuggestion[];
      coverImageUrl?: string;
      coverImageAlt?: string;
      internalLinks?: BlogInternalLink[];
      structuredData?: Record<string, unknown>;
      aiGenerated?: boolean;
      aiModel?: string;
    },
    actor: TeamUserInternal,
    appBaseUrl?: string
  ): BlogPostRecord {
    const now = new Date().toISOString();
    const slug = this.ensureUniqueSlug(input.slug || input.seoTitle || input.h1);
    const faqs = Array.isArray(input.faqs)
      ? input.faqs
          .filter((f) => f && typeof f.question === 'string' && typeof f.answer === 'string')
          .map((f) => ({ question: f.question.trim().slice(0, 240), answer: f.answer.trim().slice(0, 1200) }))
          .slice(0, 15)
      : [];
    const safeCover = input.coverImageUrl && isSafeUrl(input.coverImageUrl) ? input.coverImageUrl.trim().slice(0, 600) : '';
    const seoTitle = input.seoTitle.trim().slice(0, 140);
    const h1 = (input.h1 || seoTitle).trim().slice(0, 160);
    const metaDescription = (input.metaDescription || input.excerpt || '').trim().slice(0, 260);
    const authorName = actor.displayName || this.db.settings.defaultAuthorByline;

    const record: BlogPostRecord = {
      id: generateId('blog'),
      slug,
      seoTitle,
      h1,
      excerpt: (input.excerpt || metaDescription).trim().slice(0, 400),
      category: (input.category || this.db.settings.defaultBlogCategory).trim().slice(0, 60),
      articleMarkdown: String(input.articleMarkdown || '').slice(0, 80000),
      headingsOutline: {
        h2: Array.isArray(input.headingsOutline?.h2) ? input.headingsOutline!.h2.map((h) => String(h).slice(0, 160)).slice(0, 20) : [],
        h3: Array.isArray(input.headingsOutline?.h3) ? input.headingsOutline!.h3.map((h) => String(h).slice(0, 160)).slice(0, 30) : [],
      },
      primaryKeyword: String(input.primaryKeyword || '').trim().slice(0, 100),
      secondaryKeywords: Array.isArray(input.secondaryKeywords)
        ? input.secondaryKeywords.map((k) => String(k).trim().slice(0, 80)).filter(Boolean).slice(0, 20)
        : [],
      metaDescription,
      faqs,
      imageSuggestions: Array.isArray(input.imageSuggestions)
        ? input.imageSuggestions
            .filter((s) => s && typeof s.concept === 'string')
            .map((s) => ({
              placement: String(s.placement || 'Inline').slice(0, 80),
              concept: String(s.concept || '').slice(0, 260),
              altText: String(s.altText || '').slice(0, 220),
              promptHint: s.promptHint ? String(s.promptHint).slice(0, 320) : undefined,
            }))
            .slice(0, 10)
        : [],
      coverImageUrl: safeCover || undefined,
      coverImageAlt: input.coverImageAlt ? String(input.coverImageAlt).trim().slice(0, 220) : undefined,
      internalLinks: Array.isArray(input.internalLinks)
        ? input.internalLinks
            .filter((l) => l && typeof l.url === 'string' && isSafeUrl(l.url))
            .map((l) => ({
              anchorText: String(l.anchorText || l.url).trim().slice(0, 140),
              url: l.url.trim().slice(0, 300),
              rationale: l.rationale ? String(l.rationale).trim().slice(0, 220) : undefined,
            }))
            .slice(0, 12)
        : [],
      structuredData: buildArticleStructuredData({
        seoTitle,
        h1,
        metaDescription,
        slug,
        authorName,
        updatedAt: now,
        coverImageUrl: safeCover || undefined,
        faqs,
        appBaseUrl,
      }),
      estimatedReadMinutes: estimateReadMinutes(input.articleMarkdown),
      status: 'draft',
      authorId: actor.id,
      authorName,
      authorRole: actor.role,
      aiGenerated: Boolean(input.aiGenerated),
      aiModel: input.aiModel ? String(input.aiModel).slice(0, 60) : undefined,
      createdAt: now,
      updatedAt: now,
    };

    this.db.blogs.unshift(record);
    this.addActivity({
      actorId: actor.id,
      actorName: actor.displayName,
      actorUsername: actor.username,
      actorRole: actor.role,
      action: 'blog_created',
      targetType: 'blog',
      targetId: record.id,
      summary: `Created draft "${record.seoTitle}" (/blog/${record.slug}).`,
    });
    return record;
  }

  public updateBlog(
    blogId: string,
    patch: Partial<{
      seoTitle: string;
      slug: string;
      h1: string;
      excerpt: string;
      category: string;
      articleMarkdown: string;
      headingsOutline: { h2?: string[]; h3?: string[] };
      primaryKeyword: string;
      secondaryKeywords: string[];
      metaDescription: string;
      faqs: BlogFaqItem[];
      imageSuggestions: BlogImageSuggestion[];
      coverImageUrl: string;
      coverImageAlt: string;
      internalLinks: BlogInternalLink[];
    }>,
    actor: TeamUserInternal,
    appBaseUrl?: string
  ): BlogPostRecord {
    const blog = this.db.blogs.find((b) => b.id === blogId);
    if (!blog) throw new Error('BLOG_NOT_FOUND');

    if (typeof patch.seoTitle === 'string' && patch.seoTitle.trim()) {
      blog.seoTitle = patch.seoTitle.trim().slice(0, 140);
    }
    if (typeof patch.h1 === 'string' && patch.h1.trim()) {
      blog.h1 = patch.h1.trim().slice(0, 160);
    }
    if (typeof patch.slug === 'string' && patch.slug.trim()) {
      blog.slug = this.ensureUniqueSlug(patch.slug, blog.id);
    }
    if (typeof patch.excerpt === 'string') {
      blog.excerpt = patch.excerpt.trim().slice(0, 400);
    }
    if (typeof patch.category === 'string' && patch.category.trim()) {
      blog.category = patch.category.trim().slice(0, 60);
    }
    if (typeof patch.articleMarkdown === 'string') {
      blog.articleMarkdown = patch.articleMarkdown.slice(0, 80000);
      blog.estimatedReadMinutes = estimateReadMinutes(blog.articleMarkdown);
    }
    if (patch.headingsOutline) {
      blog.headingsOutline = {
        h2: Array.isArray(patch.headingsOutline.h2)
          ? patch.headingsOutline.h2.map((h) => String(h).slice(0, 160)).slice(0, 20)
          : blog.headingsOutline.h2,
        h3: Array.isArray(patch.headingsOutline.h3)
          ? patch.headingsOutline.h3.map((h) => String(h).slice(0, 160)).slice(0, 30)
          : blog.headingsOutline.h3,
      };
    }
    if (typeof patch.primaryKeyword === 'string') {
      blog.primaryKeyword = patch.primaryKeyword.trim().slice(0, 100);
    }
    if (Array.isArray(patch.secondaryKeywords)) {
      blog.secondaryKeywords = patch.secondaryKeywords.map((k) => String(k).trim().slice(0, 80)).filter(Boolean).slice(0, 20);
    }
    if (typeof patch.metaDescription === 'string') {
      blog.metaDescription = patch.metaDescription.trim().slice(0, 260);
    }
    if (Array.isArray(patch.faqs)) {
      blog.faqs = patch.faqs
        .filter((f) => f && typeof f.question === 'string' && typeof f.answer === 'string')
        .map((f) => ({ question: f.question.trim().slice(0, 240), answer: f.answer.trim().slice(0, 1200) }))
        .slice(0, 15);
    }
    if (Array.isArray(patch.imageSuggestions)) {
      blog.imageSuggestions = patch.imageSuggestions
        .filter((s) => s && typeof s.concept === 'string')
        .map((s) => ({
          placement: String(s.placement || 'Inline').slice(0, 80),
          concept: String(s.concept || '').slice(0, 260),
          altText: String(s.altText || '').slice(0, 220),
          promptHint: s.promptHint ? String(s.promptHint).slice(0, 320) : undefined,
        }))
        .slice(0, 10);
    }
    if (typeof patch.coverImageUrl === 'string') {
      const cleaned = patch.coverImageUrl.trim();
      blog.coverImageUrl = cleaned && isSafeUrl(cleaned) ? cleaned.slice(0, 600) : undefined;
    }
    if (typeof patch.coverImageAlt === 'string') {
      blog.coverImageAlt = patch.coverImageAlt.trim().slice(0, 220) || undefined;
    }
    if (Array.isArray(patch.internalLinks)) {
      blog.internalLinks = patch.internalLinks
        .filter((l) => l && typeof l.url === 'string' && isSafeUrl(l.url))
        .map((l) => ({
          anchorText: String(l.anchorText || l.url).trim().slice(0, 140),
          url: l.url.trim().slice(0, 300),
          rationale: l.rationale ? String(l.rationale).trim().slice(0, 220) : undefined,
        }))
        .slice(0, 12);
    }

    const now = new Date().toISOString();
    blog.updatedAt = now;
    blog.structuredData = buildArticleStructuredData({
      seoTitle: blog.seoTitle,
      h1: blog.h1,
      metaDescription: blog.metaDescription,
      slug: blog.slug,
      authorName: blog.authorName,
      publishedAt: blog.publishedAt,
      updatedAt: now,
      coverImageUrl: blog.coverImageUrl,
      faqs: blog.faqs,
      appBaseUrl,
    });

    this.addActivity({
      actorId: actor.id,
      actorName: actor.displayName,
      actorUsername: actor.username,
      actorRole: actor.role,
      action: 'blog_updated',
      targetType: 'blog',
      targetId: blog.id,
      summary: `Updated article "${blog.seoTitle}" (${blog.status}).`,
    });
    return blog;
  }

  public transitionBlogStatus(
    blogId: string,
    targetStatus: BlogStatus,
    actor: TeamUserInternal,
    options?: { reviewerNote?: string; scheduledFor?: string; appBaseUrl?: string; actionName?: string }
  ): BlogPostRecord {
    const blog = this.db.blogs.find((b) => b.id === blogId);
    if (!blog) throw new Error('BLOG_NOT_FOUND');
    const now = new Date().toISOString();

    blog.status = targetStatus;
    blog.updatedAt = now;

    if (targetStatus === 'approved' || targetStatus === 'draft') {
      if (options?.reviewerNote !== undefined) {
        blog.reviewerNote = options.reviewerNote.trim().slice(0, 600);
      }
      if (targetStatus === 'approved') {
        blog.reviewerId = actor.id;
        blog.reviewerName = actor.displayName;
      }
    }

    if (targetStatus === 'scheduled') {
      blog.scheduledFor = options?.scheduledFor;
      blog.reviewerId = actor.id;
      blog.reviewerName = actor.displayName;
    }

    if (targetStatus === 'published') {
      blog.publishedAt = now;
      blog.scheduledFor = undefined;
      blog.unpublishedAt = undefined;
      blog.reviewerId = actor.id;
      blog.reviewerName = actor.displayName;
      blog.structuredData = buildArticleStructuredData({
        seoTitle: blog.seoTitle,
        h1: blog.h1,
        metaDescription: blog.metaDescription,
        slug: blog.slug,
        authorName: blog.authorName,
        publishedAt: now,
        updatedAt: now,
        coverImageUrl: blog.coverImageUrl,
        faqs: blog.faqs,
        appBaseUrl: options?.appBaseUrl,
      });
    }

    if (targetStatus === 'unpublished') {
      blog.unpublishedAt = now;
      blog.scheduledFor = undefined;
    }

    this.addActivity({
      actorId: actor.id,
      actorName: actor.displayName,
      actorUsername: actor.username,
      actorRole: actor.role,
      action: options?.actionName || `blog_${targetStatus}`,
      targetType: 'blog',
      targetId: blog.id,
      summary: `Moved "${blog.seoTitle}" to ${targetStatus}${options?.scheduledFor ? ` (${options.scheduledFor})` : ''}.`,
    });
    return blog;
  }

  public deleteBlog(blogId: string, actor: TeamUserInternal): void {
    const idx = this.db.blogs.findIndex((b) => b.id === blogId);
    if (idx === -1) throw new Error('BLOG_NOT_FOUND');
    const [removed] = this.db.blogs.splice(idx, 1);
    this.addActivity({
      actorId: actor.id,
      actorName: actor.displayName,
      actorUsername: actor.username,
      actorRole: actor.role,
      action: 'blog_deleted',
      targetType: 'blog',
      targetId: removed.id,
      summary: `Deleted article "${removed.seoTitle}" (/blog/${removed.slug}).`,
    });
  }
}

export const teamPortalStore = new TeamPortalStore();

import express, { type NextFunction, type Request, type Response } from 'express';
import type { TeamPermissions, TeamRole } from '../src/types/teamPortal.ts';
import {
  buildArticleStructuredData,
  sanitizeSlug,
  teamPortalStore,
  toPublicUser,
  verifyPassword,
  type TeamUserInternal,
} from './teamPortalStore.ts';

interface TeamAuthedRequest extends Request {
  teamUser?: TeamUserInternal;
  teamToken?: string;
}

const VALID_ROLES = new Set<TeamRole>(['super_admin', 'content_manager', 'content_editor']);
const VALID_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const VALID_USERNAME_RE = /^[a-z0-9][a-z0-9._-]{2,39}$/;

function isOpenAiConfigured(): boolean {
  const key = (process.env.OPENAI_API_KEY || '').trim();
  return key.length > 12;
}

function getOpenAiModel(): string {
  const raw = (process.env.OPENAI_MODEL || 'gpt-4o-mini').trim();
  return /^[a-zA-Z0-9._:-]+$/.test(raw) ? raw : 'gpt-4o-mini';
}

function isEmailConfigured(): boolean {
  return Boolean(process.env.EMAIL_API_URL && process.env.EMAIL_API_KEY);
}

function getAppBaseUrl(req: Request): string {
  return (process.env.APP_URL || `${req.protocol}://${req.get('host')}` || 'https://stayvanora.com').replace(/\/+$/, '');
}

// Strict authentication middleware for Team Portal (NEVER accepts Owner Firebase ID tokens)
function requireTeamAuth(req: TeamAuthedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Team Admin sign-in required.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  // Reject JWT-shaped tokens (Firebase Owner tokens have two dots); Team tokens are 64-char hex opaque secrets
  if (!token || !/^[a-f0-9]{64}$/.test(token)) {
    res.status(401).json({ error: 'Invalid Team Admin session token.' });
    return;
  }
  const user = teamPortalStore.authenticateSession(token);
  if (!user) {
    res.status(401).json({ error: 'Your Team Admin session has expired or was revoked. Please sign in again.' });
    return;
  }
  req.teamUser = user;
  req.teamToken = token;
  next();
}

function requirePermission(permission: keyof TeamPermissions) {
  return (req: TeamAuthedRequest, res: Response, next: NextFunction): void => {
    const user = req.teamUser;
    if (!user) {
      res.status(401).json({ error: 'Team Admin sign-in required.' });
      return;
    }
    if (permission === 'canManageTeam' && user.role !== 'super_admin') {
      res.status(403).json({ error: 'Only Team Super Admin can manage team accounts and permissions.' });
      return;
    }
    if (!user.permissions[permission]) {
      res.status(403).json({ error: 'You do not have permission to perform this action.' });
      return;
    }
    next();
  };
}

// Lightweight rate limiter dedicated to team auth and AI studio
const teamBuckets = new Map<string, { count: number; resetAt: number }>();
function rateLimit(keyPrefix: string, maxPerMin: number) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const key = `${keyPrefix}:${req.ip || 'unknown'}`;
    const now = Date.now();
    const bucket = teamBuckets.get(key);
    if (!bucket || bucket.resetAt < now) {
      teamBuckets.set(key, { count: 1, resetAt: now + 60_000 });
      next();
      return;
    }
    if (bucket.count >= maxPerMin) {
      res.status(429).json({ error: 'Too many requests. Please wait a minute and try again.' });
      return;
    }
    bucket.count += 1;
    next();
  };
}

async function sendOptionalEmail(params: { to: string; subject: string; text: string }): Promise<boolean> {
  if (!isEmailConfigured()) return false;
  try {
    const resp = await fetch(process.env.EMAIL_API_URL!, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.EMAIL_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: process.env.EMAIL_FROM || 'team@stayvanora.com',
        to: params.to,
        subject: params.subject,
        text: params.text,
      }),
    });
    return resp.ok;
  } catch {
    return false;
  }
}

export function createTeamPortalRouter(): express.Router {
  const router = express.Router();

  // Background auto-publisher for scheduled blog posts (every 30 seconds)
  const schedulerTimer = setInterval(() => {
    try {
      teamPortalStore.promoteDueScheduledBlogs();
      teamPortalStore.pruneExpiredSessions();
    } catch (err) {
      console.error('Team portal scheduler tick failed:', err);
    }
  }, 30_000);
  if (typeof schedulerTimer.unref === 'function') {
    schedulerTimer.unref();
  }

  // -------------------------------------------------------
  // Public Read-Only Blog Endpoints (Published Articles Only)
  // -------------------------------------------------------
  router.get('/api/blogs', (_req: Request, res: Response) => {
    const blogs = teamPortalStore.listPublishedBlogs();
    res.json({ blogs });
  });

  router.get('/api/blogs/:slug', (req: Request, res: Response) => {
    const slug = sanitizeSlug(req.params.slug || '');
    if (!slug) {
      res.status(400).json({ error: 'Invalid article slug.' });
      return;
    }
    const blog = teamPortalStore.getPublishedBlogBySlug(slug);
    if (!blog) {
      res.status(404).json({ error: 'Published article not found.' });
      return;
    }
    res.json({ blog });
  });

  // -------------------------------------------------------
  // Separate Team Admin Auth Endpoints
  // -------------------------------------------------------
  router.get('/api/team-admin/auth/status', (_req: Request, res: Response) => {
    res.json({
      needsBootstrap: teamPortalStore.needsBootstrap(),
      envSuperAdminConfigured: teamPortalStore.isEnvSuperAdminConfigured(),
      openAiConfigured: isOpenAiConfigured(),
      emailConfigured: isEmailConfigured(),
    });
  });

  // One-time first-run Team Super Admin setup (locks itself permanently once claimed or if env password is set)
  router.post('/api/team-admin/auth/bootstrap', rateLimit('team-bootstrap', 10), (req: Request, res: Response) => {
    if (!teamPortalStore.needsBootstrap()) {
      res.status(409).json({
        error: 'Team Super Admin is already configured. Please sign in with your Team Admin credentials.',
      });
      return;
    }

    const { displayName, username, email, password } = req.body as {
      displayName?: string;
      username?: string;
      email?: string;
      password?: string;
    };

    const cleanName = String(displayName || '').trim();
    const cleanUser = String(username || '').toLowerCase().trim();
    const cleanEmail = String(email || '').toLowerCase().trim();
    const cleanPass = String(password || '');

    if (cleanName.length < 2 || cleanName.length > 120) {
      res.status(400).json({ error: 'Please enter a display name (2–120 characters).' });
      return;
    }
    if (!VALID_USERNAME_RE.test(cleanUser)) {
      res.status(400).json({ error: 'Username must be 3–40 characters (letters, numbers, dot, underscore, or hyphen).' });
      return;
    }
    if (!VALID_EMAIL_RE.test(cleanEmail)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (cleanPass.length < 10) {
      res.status(400).json({ error: 'Password must be at least 10 characters long.' });
      return;
    }

    try {
      const { user, token } = teamPortalStore.bootstrapSuperAdmin({
        displayName: cleanName,
        username: cleanUser,
        email: cleanEmail,
        password: cleanPass,
      });
      res.status(201).json({
        token,
        user: toPublicUser(user),
      });
    } catch {
      res.status(409).json({ error: 'Team Super Admin setup is already locked.' });
    }
  });

  router.post('/api/team-admin/auth/login', rateLimit('team-login', 15), (req: Request, res: Response) => {
    const { identifier, password } = req.body as { identifier?: string; password?: string };
    const cleanId = String(identifier || '').trim();
    const cleanPass = String(password || '');

    if (!cleanId || !cleanPass) {
      res.status(400).json({ error: 'Username or email and password are required.' });
      return;
    }

    const user = teamPortalStore.findUserByIdentifier(cleanId);
    if (!user || !verifyPassword(cleanPass, user.passwordHash, user.passwordSalt)) {
      res.status(401).json({ error: 'Invalid username/email or password.' });
      return;
    }

    if (user.status === 'deactivated') {
      res.status(403).json({ error: 'This team account has been deactivated. Contact your Team Super Admin.' });
      return;
    }
    if (user.status === 'invited') {
      res.status(403).json({ error: 'This account is pending invitation acceptance. Use your invite link to set a password.' });
      return;
    }

    const token = teamPortalStore.createSession(user.id);
    teamPortalStore.markLogin(user);
    res.json({
      token,
      user: toPublicUser(user),
    });
  });

  router.post('/api/team-admin/auth/accept-invite', rateLimit('team-invite', 12), (req: Request, res: Response) => {
    const { token, password } = req.body as { token?: string; password?: string };
    const cleanToken = String(token || '').trim();
    const cleanPass = String(password || '');

    if (!/^[a-f0-9]{64}$/.test(cleanToken)) {
      res.status(400).json({ error: 'Invalid invite token format.' });
      return;
    }
    if (cleanPass.length < 10) {
      res.status(400).json({ error: 'Please choose a strong password (at least 10 characters).' });
      return;
    }

    try {
      const { user, sessionToken } = teamPortalStore.acceptInvite(cleanToken, cleanPass);
      res.json({ token: sessionToken, user: toPublicUser(user) });
    } catch {
      res.status(400).json({ error: 'This invitation link is invalid or has expired. Ask your Super Admin for a new invite.' });
    }
  });

  router.post('/api/team-admin/auth/reset-password', rateLimit('team-reset', 12), (req: Request, res: Response) => {
    const { token, password } = req.body as { token?: string; password?: string };
    const cleanToken = String(token || '').trim();
    const cleanPass = String(password || '');

    if (!/^[a-f0-9]{64}$/.test(cleanToken)) {
      res.status(400).json({ error: 'Invalid password reset token format.' });
      return;
    }
    if (cleanPass.length < 10) {
      res.status(400).json({ error: 'Please choose a strong password (at least 10 characters).' });
      return;
    }

    try {
      const { user, sessionToken } = teamPortalStore.completePasswordReset(cleanToken, cleanPass);
      res.json({ token: sessionToken, user: toPublicUser(user) });
    } catch {
      res.status(400).json({ error: 'This reset link is invalid or has expired. Ask your Super Admin for a fresh link.' });
    }
  });

  router.get('/api/team-admin/auth/me', requireTeamAuth, (req: TeamAuthedRequest, res: Response) => {
    res.json({ user: toPublicUser(req.teamUser!) });
  });

  router.post('/api/team-admin/auth/change-password', requireTeamAuth, (req: TeamAuthedRequest, res: Response) => {
    const { currentPassword, newPassword } = req.body as { currentPassword?: string; newPassword?: string };
    if (!currentPassword || !newPassword || String(newPassword).length < 10) {
      res.status(400).json({ error: 'Current password and a new password (10+ characters) are required.' });
      return;
    }
    try {
      teamPortalStore.changeOwnPassword(req.teamUser!, String(currentPassword), String(newPassword));
      res.json({ updated: true, user: toPublicUser(req.teamUser!) });
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      if (code === 'ENV_MANAGED_USER') {
        res.status(400).json({ error: 'This Super Admin password is managed via server environment variables.' });
        return;
      }
      res.status(400).json({ error: 'Current password is incorrect.' });
    }
  });

  router.post('/api/team-admin/auth/logout', requireTeamAuth, (req: TeamAuthedRequest, res: Response) => {
    const user = req.teamUser!;
    if (req.teamToken) {
      teamPortalStore.revokeSession(req.teamToken);
    }
    teamPortalStore.addActivity({
      actorId: user.id,
      actorName: user.displayName,
      actorUsername: user.username,
      actorRole: user.role,
      action: 'team_logout',
      targetType: 'auth',
      targetId: user.id,
      summary: `@${user.username} signed out of Team Admin Portal.`,
    });
    res.json({ loggedOut: true });
  });

  // -------------------------------------------------------
  // Team Account Management (Super Admin Only)
  // -------------------------------------------------------
  router.get('/api/team-admin/users', requireTeamAuth, requirePermission('canManageTeam'), (_req, res) => {
    res.json({ users: teamPortalStore.listUsers() });
  });

  router.post('/api/team-admin/users', requireTeamAuth, requirePermission('canManageTeam'), async (req: TeamAuthedRequest, res: Response) => {
    const { displayName, username, email, role, permissions, temporaryPassword } = req.body as {
      displayName?: string;
      username?: string;
      email?: string;
      role?: TeamRole;
      permissions?: Partial<TeamPermissions>;
      temporaryPassword?: string;
    };

    const cleanName = String(displayName || '').trim();
    const cleanUser = String(username || '').toLowerCase().trim();
    const cleanEmail = String(email || '').toLowerCase().trim();

    if (cleanName.length < 2 || cleanName.length > 120) {
      res.status(400).json({ error: 'Display name must be 2–120 characters.' });
      return;
    }
    if (!VALID_USERNAME_RE.test(cleanUser)) {
      res.status(400).json({ error: 'Username must be 3–40 characters (letters, numbers, dot, underscore, or hyphen).' });
      return;
    }
    if (!VALID_EMAIL_RE.test(cleanEmail)) {
      res.status(400).json({ error: 'Valid email address is required.' });
      return;
    }
    if (!role || !VALID_ROLES.has(role)) {
      res.status(400).json({ error: 'Invalid team role selected.' });
      return;
    }
    if (temporaryPassword && String(temporaryPassword).length < 10) {
      res.status(400).json({ error: 'Temporary password must be at least 10 characters, or leave empty to send an invite link.' });
      return;
    }

    try {
      const { user, inviteToken } = teamPortalStore.createTeamUser({
        displayName: cleanName,
        username: cleanUser,
        email: cleanEmail,
        role,
        permissions,
        temporaryPassword: temporaryPassword ? String(temporaryPassword) : undefined,
        createdBy: req.teamUser!,
      });

      const baseUrl = getAppBaseUrl(req);
      const inviteUrl = inviteToken ? `${baseUrl}/team-admin/accept-invite?token=${inviteToken}` : undefined;
      let emailSent = false;
      if (inviteUrl) {
        emailSent = await sendOptionalEmail({
          to: user.email,
          subject: 'Invitation to Vanora Stays Team Admin Portal',
          text: `Hello ${user.displayName},\n\nYou have been invited to the Vanora Stays Team Admin Portal as ${user.role.replace('_', ' ')}.\nUsername: ${user.username}\n\nAccept your invitation and set your password (valid for 72 hours):\n${inviteUrl}\n`,
        });
      }

      res.status(201).json({
        user: toPublicUser(user),
        inviteUrl,
        emailSent,
      });
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      if (code === 'USERNAME_EXISTS') {
        res.status(409).json({ error: 'A team account with this username already exists.' });
        return;
      }
      if (code === 'EMAIL_EXISTS') {
        res.status(409).json({ error: 'A team account with this email already exists.' });
        return;
      }
      res.status(500).json({ error: 'Unable to create team account.' });
    }
  });

  router.patch('/api/team-admin/users/:id', requireTeamAuth, requirePermission('canManageTeam'), (req: TeamAuthedRequest, res: Response) => {
    const { displayName, role, permissions } = req.body as {
      displayName?: string;
      role?: TeamRole;
      permissions?: Partial<TeamPermissions>;
    };
    if (role && !VALID_ROLES.has(role)) {
      res.status(400).json({ error: 'Invalid team role.' });
      return;
    }
    try {
      const updated = teamPortalStore.updateTeamUser(req.params.id, { displayName, role, permissions }, req.teamUser!);
      res.json({ user: toPublicUser(updated) });
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      if (code === 'USER_NOT_FOUND') {
        res.status(404).json({ error: 'Team member not found.' });
        return;
      }
      if (code === 'LAST_SUPER_ADMIN') {
        res.status(400).json({ error: 'Cannot downgrade the last active Super Admin account.' });
        return;
      }
      res.status(500).json({ error: 'Unable to update team member.' });
    }
  });

  router.post('/api/team-admin/users/:id/invite', requireTeamAuth, requirePermission('canManageTeam'), async (req: TeamAuthedRequest, res: Response) => {
    try {
      const { user, inviteToken } = teamPortalStore.issueInviteToken(req.params.id, req.teamUser!);
      const inviteUrl = `${getAppBaseUrl(req)}/team-admin/accept-invite?token=${inviteToken}`;
      const emailSent = await sendOptionalEmail({
        to: user.email,
        subject: 'Your Vanora Stays Team Portal Invitation Link',
        text: `Hello ${user.displayName},\n\nUse this secure link (valid 72 hours) to activate your account (@${user.username}):\n${inviteUrl}\n`,
      });
      res.json({ user: toPublicUser(user), inviteUrl, emailSent });
    } catch {
      res.status(404).json({ error: 'Team member not found.' });
    }
  });

  router.post('/api/team-admin/users/:id/reset-password', requireTeamAuth, requirePermission('canManageTeam'), async (req: TeamAuthedRequest, res: Response) => {
    const { temporaryPassword } = req.body as { temporaryPassword?: string };
    if (temporaryPassword && String(temporaryPassword).length < 10) {
      res.status(400).json({ error: 'Temporary password must be at least 10 characters.' });
      return;
    }
    try {
      const result = teamPortalStore.issuePasswordReset(
        req.params.id,
        req.teamUser!,
        temporaryPassword ? String(temporaryPassword) : undefined
      );
      const resetUrl = result.resetToken
        ? `${getAppBaseUrl(req)}/team-admin/reset-password?token=${result.resetToken}`
        : undefined;
      let emailSent = false;
      if (resetUrl) {
        emailSent = await sendOptionalEmail({
          to: result.user.email,
          subject: 'Reset your Vanora Stays Team Admin password',
          text: `Hello ${result.user.displayName},\n\nUse this secure link (valid 2 hours) to reset your password:\n${resetUrl}\n`,
        });
      }
      res.json({
        user: toPublicUser(result.user),
        mode: result.mode,
        resetUrl,
        emailSent,
      });
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      if (code === 'ENV_MANAGED_USER') {
        res.status(400).json({ error: 'Password for an environment-managed Super Admin must be updated in server secrets.' });
        return;
      }
      res.status(404).json({ error: 'Team member not found.' });
    }
  });

  router.post('/api/team-admin/users/:id/toggle-status', requireTeamAuth, requirePermission('canManageTeam'), (req: TeamAuthedRequest, res: Response) => {
    const { status } = req.body as { status?: 'active' | 'deactivated' };
    if (status !== 'active' && status !== 'deactivated') {
      res.status(400).json({ error: 'Status must be active or deactivated.' });
      return;
    }
    try {
      const updated = teamPortalStore.setUserStatus(req.params.id, status, req.teamUser!);
      res.json({ user: toPublicUser(updated) });
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      if (code === 'CANNOT_DEACTIVATE_SELF') {
        res.status(400).json({ error: 'You cannot deactivate your own active session account.' });
        return;
      }
      if (code === 'LAST_SUPER_ADMIN') {
        res.status(400).json({ error: 'At least one active Super Admin account is required.' });
        return;
      }
      res.status(404).json({ error: 'Team member not found.' });
    }
  });

  // -------------------------------------------------------
  // Activity Logs & Settings
  // -------------------------------------------------------
  router.get('/api/team-admin/activity', requireTeamAuth, requirePermission('canViewActivity'), (req: TeamAuthedRequest, res: Response) => {
    const limit = Number(req.query.limit || 150);
    res.json({ logs: teamPortalStore.listActivity(limit) });
  });

  router.get('/api/team-admin/settings', requireTeamAuth, (_req: TeamAuthedRequest, res: Response) => {
    res.json({
      settings: teamPortalStore.getSettings(),
      openAiConfigured: isOpenAiConfigured(),
      openAiModel: getOpenAiModel(),
      emailConfigured: isEmailConfigured(),
      envSuperAdminConfigured: teamPortalStore.isEnvSuperAdminConfigured(),
      stats: teamPortalStore.getStats(),
    });
  });

  router.patch('/api/team-admin/settings', requireTeamAuth, requirePermission('canManageTeam'), (req: TeamAuthedRequest, res: Response) => {
    const updated = teamPortalStore.updateSettings(req.body || {}, req.teamUser!);
    res.json({ settings: updated });
  });

  // -------------------------------------------------------
  // AI Blog Studio (Server-Side OpenAI API Only)
  // -------------------------------------------------------
  router.post(
    '/api/team-admin/ai/generate-blog',
    requireTeamAuth,
    rateLimit('team-ai-blog', 10),
    async (req: TeamAuthedRequest, res: Response) => {
      const user = req.teamUser!;
      const settings = teamPortalStore.getSettings();
      if (!user.permissions.canGenerateAi || (user.role === 'content_editor' && !settings.allowEditorAiGeneration)) {
        res.status(403).json({ error: 'AI Blog Studio generation is disabled for your account.' });
        return;
      }

      if (!isOpenAiConfigured()) {
        res.status(503).json({
          code: 'OPENAI_NOT_CONFIGURED',
          error:
            'OpenAI API is not configured yet. Add OPENAI_API_KEY (and optional OPENAI_MODEL) to server environment variables, then try again. You can still write and publish blogs manually right now.',
        });
        return;
      }

      const { topic, targetLocation, targetAudience, tone, targetWordCount, additionalNotes } = req.body as {
        topic?: string;
        targetLocation?: string;
        targetAudience?: string;
        tone?: string;
        targetWordCount?: number;
        additionalNotes?: string;
      };

      const cleanTopic = String(topic || '').trim().slice(0, 300);
      if (cleanTopic.length < 4) {
        res.status(400).json({ error: 'Please enter a clear blog topic (at least 4 characters).' });
        return;
      }

      const wordCount = Math.max(500, Math.min(2200, Number(targetWordCount || 1100)));
      const model = getOpenAiModel();
      const baseUrl = getAppBaseUrl(req);

      const systemPrompt = `You are a senior hospitality SEO strategist and editorial writer for Vanora Stays (https://stayvanora.com), an independent boutique hospitality brand with private stays in Sahastradhara, Dehradun (Uttarakhand) and Gurgaon (Haryana).
Brand voice: ${tone || settings.editorialTone}
IMPORTANT RULES:
- Never mention Airbnb or any third-party booking marketplace.
- Never fabricate street addresses, exact distances, fake phone numbers, fake prices, or unverified hotel awards.
- Write naturally and practically for Indian and international travelers planning boutique retreats, family getaways, or quiet workations.
- Internal links MUST ONLY use these real Vanora Stays URLs:
  - /properties/dehradun
  - /properties/gurgaon
  - /properties
  - /experiences
  - /offers
  - /book
  - /about
  - /contact
  - /blog
- Return STRICT JSON matching this exact schema (no markdown code fences around JSON):
{
  "seoTitle": "string (50-65 chars)",
  "slug": "lowercase-hyphenated-url-slug",
  "h1": "compelling H1 headline",
  "excerpt": "2-sentence editorial summary",
  "category": "Dehradun Guide | Gurgaon Escapes | Travel Tips | Boutique Stays | Seasonal",
  "primaryKeyword": "single focus keyword phrase",
  "secondaryKeywords": ["4 to 8 related keyword phrases"],
  "metaDescription": "140-160 character meta description",
  "headingsOutline": {
    "h2": ["list of H2 headings"],
    "h3": ["list of H3 headings"]
  },
  "articleMarkdown": "Full well-structured article (~${wordCount} words) using ## for H2, ### for H3, clean paragraphs, bullet lists, and natural markdown links to the allowed internal URLs above. Do not include the H1 inside articleMarkdown.",
  "faqs": [
    { "question": "string", "answer": "string" }
  ],
  "imageSuggestions": [
    { "placement": "Hero / Section name", "concept": "What photo to shoot or choose", "altText": "SEO-friendly descriptive alt text", "promptHint": "Short photography art direction" }
  ],
  "internalLinks": [
    { "anchorText": "natural anchor text", "url": "/properties/dehradun", "rationale": "why it fits" }
  ]
}`;

      const userPrompt = `Generate a complete SEO blog article package for:
Topic: ${cleanTopic}
Location Focus: ${targetLocation || 'Dehradun & Gurgaon'}
Target Audience: ${targetAudience || 'Couples, families, and remote-working travelers'}
Target Length: ~${wordCount} words
Extra Notes: ${String(additionalNotes || 'None').slice(0, 600)}`;

      try {
        const resp = await fetch('https://api.openai.com/v1/chat/completions', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${process.env.OPENAI_API_KEY!.trim()}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model,
            temperature: 0.65,
            response_format: { type: 'json_object' },
            messages: [
              { role: 'system', content: systemPrompt },
              { role: 'user', content: userPrompt },
            ],
          }),
        });

        const raw = (await resp.json()) as {
          choices?: { message?: { content?: string } }[];
          error?: { message?: string };
        };

        if (!resp.ok) {
          res.status(502).json({
            error: raw.error?.message || `OpenAI API returned HTTP ${resp.status}.`,
          });
          return;
        }

        const content = raw.choices?.[0]?.message?.content;
        if (!content) {
          res.status(502).json({ error: 'OpenAI returned an empty response.' });
          return;
        }

        const parsed = JSON.parse(content) as Record<string, unknown>;
        const allowedUrls = new Set([
          '/properties/dehradun',
          '/properties/gurgaon',
          '/properties',
          '/experiences',
          '/offers',
          '/book',
          '/about',
          '/contact',
          '/blog',
        ]);

        const seoTitle = String(parsed.seoTitle || cleanTopic).trim().slice(0, 140);
        const h1 = String(parsed.h1 || seoTitle).trim().slice(0, 160);
        const slug = sanitizeSlug(String(parsed.slug || seoTitle));
        const metaDescription = String(parsed.metaDescription || parsed.excerpt || '').trim().slice(0, 260);
        const faqs = Array.isArray(parsed.faqs)
          ? parsed.faqs
              .filter((f): f is { question: string; answer: string } => Boolean(f && typeof f === 'object'))
              .map((f) => ({
                question: String(f.question || '').trim().slice(0, 240),
                answer: String(f.answer || '').trim().slice(0, 1200),
              }))
              .filter((f) => f.question && f.answer)
          : [];
        const internalLinks = Array.isArray(parsed.internalLinks)
          ? parsed.internalLinks
              .filter((l): l is { anchorText: string; url: string; rationale?: string } => Boolean(l && typeof l === 'object'))
              .map((l) => ({
                anchorText: String(l.anchorText || '').trim().slice(0, 140),
                url: String(l.url || '').trim(),
                rationale: l.rationale ? String(l.rationale).trim().slice(0, 220) : undefined,
              }))
              .filter((l) => l.anchorText && allowedUrls.has(l.url))
          : [];
        const outlineObj =
          parsed.headingsOutline && typeof parsed.headingsOutline === 'object'
            ? (parsed.headingsOutline as { h2?: unknown[]; h3?: unknown[] })
            : {};

        const structuredData = buildArticleStructuredData({
          seoTitle,
          h1,
          metaDescription,
          slug,
          authorName: user.displayName || settings.defaultAuthorByline,
          updatedAt: new Date().toISOString(),
          faqs,
          appBaseUrl: baseUrl,
        });

        teamPortalStore.addActivity({
          actorId: user.id,
          actorName: user.displayName,
          actorUsername: user.username,
          actorRole: user.role,
          action: 'ai_blog_generated',
          targetType: 'ai_studio',
          summary: `Generated AI SEO blog package for "${cleanTopic}" using ${model}.`,
        });

        res.json({
          generated: {
            seoTitle,
            slug,
            h1,
            excerpt: String(parsed.excerpt || metaDescription).trim().slice(0, 400),
            category: String(parsed.category || settings.defaultBlogCategory).trim().slice(0, 60),
            primaryKeyword: String(parsed.primaryKeyword || '').trim().slice(0, 100),
            secondaryKeywords: Array.isArray(parsed.secondaryKeywords)
              ? parsed.secondaryKeywords.map((k) => String(k).trim()).filter(Boolean).slice(0, 15)
              : [],
            metaDescription,
            headingsOutline: {
              h2: Array.isArray(outlineObj.h2) ? outlineObj.h2.map((h) => String(h).trim()).filter(Boolean) : [],
              h3: Array.isArray(outlineObj.h3) ? outlineObj.h3.map((h) => String(h).trim()).filter(Boolean) : [],
            },
            articleMarkdown: String(parsed.articleMarkdown || '').trim(),
            faqs,
            imageSuggestions: Array.isArray(parsed.imageSuggestions)
              ? parsed.imageSuggestions
                  .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
                  .map((s) => ({
                    placement: String(s.placement || 'Inline').slice(0, 80),
                    concept: String(s.concept || '').slice(0, 260),
                    altText: String(s.altText || '').slice(0, 220),
                    promptHint: s.promptHint ? String(s.promptHint).slice(0, 320) : undefined,
                  }))
              : [],
            internalLinks,
            structuredData,
            aiModel: model,
          },
        });
      } catch (err) {
        res.status(502).json({
          error: err instanceof Error ? err.message : 'Unable to generate blog article with OpenAI.',
        });
      }
    }
  );

  // -------------------------------------------------------
  // Blog Management & Publishing Workflow Endpoints
  // -------------------------------------------------------
  router.get('/api/team-admin/blogs', requireTeamAuth, (req: TeamAuthedRequest, res: Response) => {
    const status = typeof req.query.status === 'string' ? req.query.status : 'all';
    const search = typeof req.query.search === 'string' ? req.query.search : '';
    const blogs = teamPortalStore.listBlogsAdmin({ status, search });
    res.json({ blogs });
  });

  router.get('/api/team-admin/blogs/:id', requireTeamAuth, (req: TeamAuthedRequest, res: Response) => {
    const blog = teamPortalStore.getBlogById(req.params.id);
    if (!blog) {
      res.status(404).json({ error: 'Blog post not found.' });
      return;
    }
    res.json({ blog });
  });

  router.post(
    '/api/team-admin/blogs',
    requireTeamAuth,
    requirePermission('canCreateEditDrafts'),
    (req: TeamAuthedRequest, res: Response) => {
      const body = req.body as Record<string, unknown>;
      const seoTitle = String(body.seoTitle || '').trim();
      const h1 = String(body.h1 || seoTitle).trim();
      const articleMarkdown = String(body.articleMarkdown || '');

      if (seoTitle.length < 3) {
        res.status(400).json({ error: 'SEO title must be at least 3 characters.' });
        return;
      }

      const record = teamPortalStore.createBlog(
        {
          seoTitle,
          slug: typeof body.slug === 'string' ? body.slug : undefined,
          h1,
          excerpt: typeof body.excerpt === 'string' ? body.excerpt : undefined,
          category: typeof body.category === 'string' ? body.category : undefined,
          articleMarkdown,
          headingsOutline:
            body.headingsOutline && typeof body.headingsOutline === 'object'
              ? (body.headingsOutline as { h2?: string[]; h3?: string[] })
              : undefined,
          primaryKeyword: typeof body.primaryKeyword === 'string' ? body.primaryKeyword : undefined,
          secondaryKeywords: Array.isArray(body.secondaryKeywords) ? (body.secondaryKeywords as string[]) : undefined,
          metaDescription: typeof body.metaDescription === 'string' ? body.metaDescription : undefined,
          faqs: Array.isArray(body.faqs) ? (body.faqs as { question: string; answer: string }[]) : undefined,
          imageSuggestions: Array.isArray(body.imageSuggestions)
            ? (body.imageSuggestions as { placement: string; concept: string; altText: string; promptHint?: string }[])
            : undefined,
          coverImageUrl: typeof body.coverImageUrl === 'string' ? body.coverImageUrl : undefined,
          coverImageAlt: typeof body.coverImageAlt === 'string' ? body.coverImageAlt : undefined,
          internalLinks: Array.isArray(body.internalLinks)
            ? (body.internalLinks as { anchorText: string; url: string; rationale?: string }[])
            : undefined,
          aiGenerated: Boolean(body.aiGenerated),
          aiModel: typeof body.aiModel === 'string' ? body.aiModel : undefined,
        },
        req.teamUser!,
        getAppBaseUrl(req)
      );

      res.status(201).json({ blog: record });
    }
  );

  router.patch(
    '/api/team-admin/blogs/:id',
    requireTeamAuth,
    requirePermission('canCreateEditDrafts'),
    (req: TeamAuthedRequest, res: Response) => {
      const user = req.teamUser!;
      const existing = teamPortalStore.getBlogById(req.params.id);
      if (!existing) {
        res.status(404).json({ error: 'Blog post not found.' });
        return;
      }

      // Editors can only edit draft / pending_approval articles (and cannot modify live published posts directly)
      if (user.role === 'content_editor' && ['published', 'scheduled'].includes(existing.status)) {
        res.status(403).json({
          error: 'Content Editors cannot edit live or scheduled articles. Ask a Content Manager or Super Admin to update or unpublish it first.',
        });
        return;
      }

      const updated = teamPortalStore.updateBlog(req.params.id, req.body || {}, user, getAppBaseUrl(req));
      res.json({ blog: updated });
    }
  );

  router.post(
    '/api/team-admin/blogs/:id/submit',
    requireTeamAuth,
    requirePermission('canSubmitForApproval'),
    (req: TeamAuthedRequest, res: Response) => {
      const existing = teamPortalStore.getBlogById(req.params.id);
      if (!existing) {
        res.status(404).json({ error: 'Blog post not found.' });
        return;
      }
      if (!existing.articleMarkdown.trim() || !existing.seoTitle.trim()) {
        res.status(400).json({ error: 'Add a title and article body before submitting for approval.' });
        return;
      }
      const updated = teamPortalStore.transitionBlogStatus(existing.id, 'pending_approval', req.teamUser!, {
        actionName: 'blog_submitted_for_approval',
        appBaseUrl: getAppBaseUrl(req),
      });
      res.json({ blog: updated });
    }
  );

  router.post(
    '/api/team-admin/blogs/:id/approve',
    requireTeamAuth,
    requirePermission('canApproveBlogs'),
    (req: TeamAuthedRequest, res: Response) => {
      const existing = teamPortalStore.getBlogById(req.params.id);
      if (!existing) {
        res.status(404).json({ error: 'Blog post not found.' });
        return;
      }
      const note = typeof req.body?.reviewerNote === 'string' ? req.body.reviewerNote : '';
      const updated = teamPortalStore.transitionBlogStatus(existing.id, 'approved', req.teamUser!, {
        reviewerNote: note,
        actionName: 'blog_approved',
        appBaseUrl: getAppBaseUrl(req),
      });
      res.json({ blog: updated });
    }
  );

  router.post(
    '/api/team-admin/blogs/:id/request-changes',
    requireTeamAuth,
    requirePermission('canApproveBlogs'),
    (req: TeamAuthedRequest, res: Response) => {
      const existing = teamPortalStore.getBlogById(req.params.id);
      if (!existing) {
        res.status(404).json({ error: 'Blog post not found.' });
        return;
      }
      const note = String(req.body?.reviewerNote || '').trim();
      if (!note) {
        res.status(400).json({ error: 'Please include brief feedback explaining what needs updating.' });
        return;
      }
      const updated = teamPortalStore.transitionBlogStatus(existing.id, 'draft', req.teamUser!, {
        reviewerNote: note,
        actionName: 'blog_changes_requested',
        appBaseUrl: getAppBaseUrl(req),
      });
      res.json({ blog: updated });
    }
  );

  router.post(
    '/api/team-admin/blogs/:id/publish',
    requireTeamAuth,
    requirePermission('canPublishImmediately'),
    (req: TeamAuthedRequest, res: Response) => {
      const existing = teamPortalStore.getBlogById(req.params.id);
      if (!existing) {
        res.status(404).json({ error: 'Blog post not found.' });
        return;
      }
      if (!existing.articleMarkdown.trim() || !existing.seoTitle.trim()) {
        res.status(400).json({ error: 'Cannot publish an empty article.' });
        return;
      }
      const updated = teamPortalStore.transitionBlogStatus(existing.id, 'published', req.teamUser!, {
        actionName: 'blog_published',
        appBaseUrl: getAppBaseUrl(req),
      });
      res.json({ blog: updated });
    }
  );

  router.post(
    '/api/team-admin/blogs/:id/schedule',
    requireTeamAuth,
    requirePermission('canSchedulePublish'),
    (req: TeamAuthedRequest, res: Response) => {
      const existing = teamPortalStore.getBlogById(req.params.id);
      if (!existing) {
        res.status(404).json({ error: 'Blog post not found.' });
        return;
      }
      const scheduledFor = String(req.body?.scheduledFor || '').trim();
      const dt = new Date(scheduledFor);
      if (!scheduledFor || Number.isNaN(dt.getTime())) {
        res.status(400).json({ error: 'Please select a valid future date and time.' });
        return;
      }
      if (dt.getTime() <= Date.now()) {
        res.status(400).json({ error: 'Scheduled time must be in the future. Use Publish Immediately for live release.' });
        return;
      }
      const updated = teamPortalStore.transitionBlogStatus(existing.id, 'scheduled', req.teamUser!, {
        scheduledFor: dt.toISOString(),
        actionName: 'blog_scheduled',
        appBaseUrl: getAppBaseUrl(req),
      });
      res.json({ blog: updated });
    }
  );

  router.post(
    '/api/team-admin/blogs/:id/unpublish',
    requireTeamAuth,
    requirePermission('canUnpublishDelete'),
    (req: TeamAuthedRequest, res: Response) => {
      const existing = teamPortalStore.getBlogById(req.params.id);
      if (!existing) {
        res.status(404).json({ error: 'Blog post not found.' });
        return;
      }
      const updated = teamPortalStore.transitionBlogStatus(existing.id, 'unpublished', req.teamUser!, {
        actionName: 'blog_unpublished',
        appBaseUrl: getAppBaseUrl(req),
      });
      res.json({ blog: updated });
    }
  );

  router.delete('/api/team-admin/blogs/:id', requireTeamAuth, (req: TeamAuthedRequest, res: Response) => {
    const user = req.teamUser!;
    const existing = teamPortalStore.getBlogById(req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Blog post not found.' });
      return;
    }
    const canDeleteOwnDraft = existing.status === 'draft' && existing.authorId === user.id;
    if (!user.permissions.canUnpublishDelete && !canDeleteOwnDraft) {
      res.status(403).json({ error: 'You do not have permission to delete this article.' });
      return;
    }
    teamPortalStore.deleteBlog(existing.id, user);
    res.json({ deleted: true });
  });

  return router;
}

export type TeamRole = 'super_admin' | 'content_manager' | 'content_editor';

export type TeamAccountStatus = 'active' | 'invited' | 'deactivated';

export interface TeamPermissions {
  canGenerateAi: boolean;
  canCreateEditDrafts: boolean;
  canSubmitForApproval: boolean;
  canApproveBlogs: boolean;
  canPublishImmediately: boolean;
  canSchedulePublish: boolean;
  canUnpublishDelete: boolean;
  canManageTeam: boolean;
  canViewActivity: boolean;
}

export interface TeamUserPublic {
  id: string;
  username: string;
  email: string;
  displayName: string;
  role: TeamRole;
  status: TeamAccountStatus;
  permissions: TeamPermissions;
  mustChangePassword: boolean;
  lastLoginAt?: string;
  createdAt: string;
  updatedAt: string;
  createdBy?: string;
  inviteExpiresAt?: string;
  passwordResetExpiresAt?: string;
}

export type BlogStatus =
  | 'draft'
  | 'pending_approval'
  | 'approved'
  | 'scheduled'
  | 'published'
  | 'unpublished';

export interface BlogFaqItem {
  question: string;
  answer: string;
}

export interface BlogImageSuggestion {
  placement: string;
  concept: string;
  altText: string;
  promptHint?: string;
}

export interface BlogInternalLink {
  anchorText: string;
  url: string;
  rationale?: string;
}

export interface BlogHeadingsOutline {
  h2: string[];
  h3: string[];
}

export interface BlogPostRecord {
  id: string;
  slug: string;
  seoTitle: string;
  h1: string;
  excerpt: string;
  category: string;
  articleMarkdown: string;
  headingsOutline: BlogHeadingsOutline;
  primaryKeyword: string;
  secondaryKeywords: string[];
  metaDescription: string;
  faqs: BlogFaqItem[];
  imageSuggestions: BlogImageSuggestion[];
  coverImageUrl?: string;
  coverImageAlt?: string;
  internalLinks: BlogInternalLink[];
  structuredData: Record<string, unknown>;
  estimatedReadMinutes: number;
  status: BlogStatus;
  authorId: string;
  authorName: string;
  authorRole: TeamRole;
  reviewerId?: string;
  reviewerName?: string;
  reviewerNote?: string;
  aiGenerated?: boolean;
  aiModel?: string;
  scheduledFor?: string;
  publishedAt?: string;
  unpublishedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PublicBlogPost {
  id: string;
  slug: string;
  seoTitle: string;
  h1: string;
  excerpt: string;
  category: string;
  articleMarkdown: string;
  primaryKeyword: string;
  secondaryKeywords: string[];
  metaDescription: string;
  faqs: BlogFaqItem[];
  coverImageUrl?: string;
  coverImageAlt?: string;
  internalLinks: BlogInternalLink[];
  structuredData: Record<string, unknown>;
  estimatedReadMinutes: number;
  authorName: string;
  publishedAt: string;
  updatedAt: string;
}

export interface TeamActivityLog {
  id: string;
  actorId: string;
  actorName: string;
  actorUsername: string;
  actorRole: TeamRole | 'system';
  action: string;
  targetType: 'team_user' | 'blog' | 'auth' | 'ai_studio' | 'settings' | 'scheduler';
  targetId?: string;
  summary: string;
  createdAt: string;
}

export interface TeamPortalSettings {
  portalName: string;
  defaultAuthorByline: string;
  defaultBlogCategory: string;
  editorialTone: string;
  allowEditorAiGeneration: boolean;
  requireApprovalForEditors: boolean;
  updatedAt: string;
}

export interface TeamPortalSettingsStatus {
  settings: TeamPortalSettings;
  openAiConfigured: boolean;
  openAiModel: string;
  emailConfigured: boolean;
  envSuperAdminConfigured: boolean;
  stats: {
    totalTeamMembers: number;
    activeTeamMembers: number;
    totalBlogs: number;
    publishedBlogs: number;
    pendingApprovalBlogs: number;
    scheduledBlogs: number;
    draftBlogs: number;
  };
}

export const DEFAULT_ROLE_PERMISSIONS: Record<TeamRole, TeamPermissions> = {
  super_admin: {
    canGenerateAi: true,
    canCreateEditDrafts: true,
    canSubmitForApproval: true,
    canApproveBlogs: true,
    canPublishImmediately: true,
    canSchedulePublish: true,
    canUnpublishDelete: true,
    canManageTeam: true,
    canViewActivity: true,
  },
  content_manager: {
    canGenerateAi: true,
    canCreateEditDrafts: true,
    canSubmitForApproval: true,
    canApproveBlogs: true,
    canPublishImmediately: true,
    canSchedulePublish: true,
    canUnpublishDelete: true,
    canManageTeam: false,
    canViewActivity: true,
  },
  content_editor: {
    canGenerateAi: true,
    canCreateEditDrafts: true,
    canSubmitForApproval: true,
    canApproveBlogs: false,
    canPublishImmediately: false,
    canSchedulePublish: false,
    canUnpublishDelete: false,
    canManageTeam: false,
    canViewActivity: false,
  },
};

export function roleLabel(role: TeamRole): string {
  if (role === 'super_admin') return 'Super Admin';
  if (role === 'content_manager') return 'Content Manager';
  return 'Content Editor';
}

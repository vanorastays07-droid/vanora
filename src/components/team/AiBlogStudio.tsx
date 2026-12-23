import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Code2,
  Copy,
  ExternalLink,
  Eye,
  FileCheck2,
  Image as ImageIcon,
  Link2,
  Plus,
  Save,
  Send,
  Sparkles,
  Trash2,
  Undo2,
  Wand2,
} from 'lucide-react';
import { MarkdownRenderer } from '../MarkdownRenderer';
import { useTeamAuth } from '../../context/TeamAuthContext';
import { teamApi, TeamApiError } from '../../lib/teamApi';
import type {
  BlogFaqItem,
  BlogImageSuggestion,
  BlogInternalLink,
  BlogPostRecord,
} from '../../types/teamPortal';

interface AiBlogStudioProps {
  initialBlog: BlogPostRecord | null;
  openAiConfigured: boolean;
  openAiModel: string;
  onSaved: (blog: BlogPostRecord) => void;
  onDeleted: (blogId: string) => void;
  onStartFresh: () => void;
}

const CATEGORIES = [
  'Dehradun Guide',
  'Gurgaon Escapes',
  'Travel Tips',
  'Boutique Stays',
  'Seasonal',
  'Experiences',
];

const INTERNAL_LINK_PRESETS = [
  { label: 'Vanora Stays Dehradun', url: '/properties/dehradun' },
  { label: 'Vanora Stays Gurgaon', url: '/properties/gurgaon' },
  { label: 'Explore All Stays', url: '/properties' },
  { label: 'Add-on Experiences', url: '/experiences' },
  { label: 'Special Offers', url: '/offers' },
  { label: 'Book a Stay', url: '/book' },
  { label: 'Contact Us', url: '/contact' },
];

type StudioTab = 'content' | 'seo' | 'extras' | 'schema';

function slugifyClient(val: string): string {
  return val
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
}

function statusBadgeClasses(status: BlogPostRecord['status']): string {
  switch (status) {
    case 'published':
      return 'bg-[#234232] text-white';
    case 'scheduled':
      return 'bg-[#8C6D46] text-white';
    case 'approved':
      return 'bg-emerald-100 text-emerald-900 border border-emerald-200';
    case 'pending_approval':
      return 'bg-amber-100 text-amber-900 border border-amber-200';
    case 'unpublished':
      return 'bg-stone-200 text-stone-800';
    default:
      return 'bg-[#EFECE6] text-[#525B54] border border-[#E2DDD3]';
  }
}

function statusLabel(status: BlogPostRecord['status']): string {
  return status.replace('_', ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export function AiBlogStudio({
  initialBlog,
  openAiConfigured,
  openAiModel,
  onSaved,
  onDeleted,
  onStartFresh,
}: AiBlogStudioProps) {
  const { token, teamUser } = useTeamAuth();

  // AI prompt fields
  const [topic, setTopic] = useState('');
  const [targetLocation, setTargetLocation] = useState('Sahastradhara, Dehradun');
  const [targetAudience, setTargetAudience] = useState('Couples, families, and remote-working travelers');
  const [tone, setTone] = useState('Warm, refined boutique hospitality editorial');
  const [targetWordCount, setTargetWordCount] = useState(1100);
  const [additionalNotes, setAdditionalNotes] = useState('');
  const [generating, setGenerating] = useState(false);

  // Article editor state
  const [blogId, setBlogId] = useState<string | null>(initialBlog?.id || null);
  const [blogStatus, setBlogStatus] = useState<BlogPostRecord['status']>(initialBlog?.status || 'draft');
  const [seoTitle, setSeoTitle] = useState(initialBlog?.seoTitle || '');
  const [slug, setSlug] = useState(initialBlog?.slug || '');
  const [h1, setH1] = useState(initialBlog?.h1 || '');
  const [excerpt, setExcerpt] = useState(initialBlog?.excerpt || '');
  const [category, setCategory] = useState(initialBlog?.category || 'Dehradun Guide');
  const [articleMarkdown, setArticleMarkdown] = useState(initialBlog?.articleMarkdown || '');
  const [primaryKeyword, setPrimaryKeyword] = useState(initialBlog?.primaryKeyword || '');
  const [secondaryKeywordsText, setSecondaryKeywordsText] = useState(
    (initialBlog?.secondaryKeywords || []).join(', ')
  );
  const [metaDescription, setMetaDescription] = useState(initialBlog?.metaDescription || '');
  const [headingsH2, setHeadingsH2] = useState<string[]>(initialBlog?.headingsOutline?.h2 || []);
  const [headingsH3, setHeadingsH3] = useState<string[]>(initialBlog?.headingsOutline?.h3 || []);
  const [faqs, setFaqs] = useState<BlogFaqItem[]>(initialBlog?.faqs || []);
  const [imageSuggestions, setImageSuggestions] = useState<BlogImageSuggestion[]>(
    initialBlog?.imageSuggestions || []
  );
  const [coverImageUrl, setCoverImageUrl] = useState(initialBlog?.coverImageUrl || '');
  const [coverImageAlt, setCoverImageAlt] = useState(initialBlog?.coverImageAlt || '');
  const [internalLinks, setInternalLinks] = useState<BlogInternalLink[]>(initialBlog?.internalLinks || []);
  const [structuredData, setStructuredData] = useState<Record<string, unknown>>(initialBlog?.structuredData || {});
  const [aiGenerated, setAiGenerated] = useState(Boolean(initialBlog?.aiGenerated));
  const [aiModelUsed, setAiModelUsed] = useState(initialBlog?.aiModel || '');
  const [reviewerNote, setReviewerNote] = useState(initialBlog?.reviewerNote || '');
  const [scheduledForInput, setScheduledForInput] = useState('');
  const [showScheduleBox, setShowScheduleBox] = useState(false);
  const [showChangesBox, setShowChangesBox] = useState(false);
  const [changesText, setChangesText] = useState('');

  const [tab, setTab] = useState<StudioTab>('content');
  const [showSplitPreview, setShowSplitPreview] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    setBlogId(initialBlog?.id || null);
    setBlogStatus(initialBlog?.status || 'draft');
    setSeoTitle(initialBlog?.seoTitle || '');
    setSlug(initialBlog?.slug || '');
    setH1(initialBlog?.h1 || '');
    setExcerpt(initialBlog?.excerpt || '');
    setCategory(initialBlog?.category || 'Dehradun Guide');
    setArticleMarkdown(initialBlog?.articleMarkdown || '');
    setPrimaryKeyword(initialBlog?.primaryKeyword || '');
    setSecondaryKeywordsText((initialBlog?.secondaryKeywords || []).join(', '));
    setMetaDescription(initialBlog?.metaDescription || '');
    setHeadingsH2(initialBlog?.headingsOutline?.h2 || []);
    setHeadingsH3(initialBlog?.headingsOutline?.h3 || []);
    setFaqs(initialBlog?.faqs || []);
    setImageSuggestions(initialBlog?.imageSuggestions || []);
    setCoverImageUrl(initialBlog?.coverImageUrl || '');
    setCoverImageAlt(initialBlog?.coverImageAlt || '');
    setInternalLinks(initialBlog?.internalLinks || []);
    setStructuredData(initialBlog?.structuredData || {});
    setAiGenerated(Boolean(initialBlog?.aiGenerated));
    setAiModelUsed(initialBlog?.aiModel || '');
    setReviewerNote(initialBlog?.reviewerNote || '');
    setScheduledForInput(
      initialBlog?.scheduledFor ? new Date(initialBlog.scheduledFor).toISOString().slice(0, 16) : ''
    );
    setShowScheduleBox(false);
    setShowChangesBox(false);
    setChangesText('');
    setMessage('');
    setError('');
  }, [initialBlog]);

  const perms = teamUser?.permissions;
  const isEditorLocked =
    teamUser?.role === 'content_editor' && (blogStatus === 'published' || blogStatus === 'scheduled');

  function buildPayload() {
    return {
      seoTitle: seoTitle.trim(),
      slug: slug.trim() || slugifyClient(seoTitle || h1),
      h1: h1.trim() || seoTitle.trim(),
      excerpt: excerpt.trim() || metaDescription.trim(),
      category,
      articleMarkdown,
      headingsOutline: { h2: headingsH2.filter(Boolean), h3: headingsH3.filter(Boolean) },
      primaryKeyword: primaryKeyword.trim(),
      secondaryKeywords: secondaryKeywordsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      metaDescription: metaDescription.trim(),
      faqs: faqs.filter((f) => f.question.trim() && f.answer.trim()),
      imageSuggestions,
      coverImageUrl: coverImageUrl.trim(),
      coverImageAlt: coverImageAlt.trim(),
      internalLinks: internalLinks.filter((l) => l.anchorText.trim() && l.url.trim()),
      aiGenerated,
      aiModel: aiModelUsed,
    };
  }

  async function handleGenerate(e: FormEvent) {
    e.preventDefault();
    if (!token) return;
    setError('');
    setMessage('');
    setGenerating(true);
    try {
      const res = await teamApi.generateBlog(token, {
        topic: topic.trim(),
        targetLocation,
        targetAudience,
        tone,
        targetWordCount,
        additionalNotes: additionalNotes.trim(),
      });
      const g = res.generated;
      setSeoTitle(g.seoTitle);
      setSlug(g.slug);
      setH1(g.h1);
      setExcerpt(g.excerpt);
      setCategory(g.category || category);
      setArticleMarkdown(g.articleMarkdown);
      setPrimaryKeyword(g.primaryKeyword);
      setSecondaryKeywordsText((g.secondaryKeywords || []).join(', '));
      setMetaDescription(g.metaDescription);
      setHeadingsH2(g.headingsOutline?.h2 || []);
      setHeadingsH3(g.headingsOutline?.h3 || []);
      setFaqs(g.faqs || []);
      setImageSuggestions(g.imageSuggestions || []);
      setInternalLinks(g.internalLinks || []);
      setStructuredData(g.structuredData || {});
      setAiGenerated(true);
      setAiModelUsed(g.aiModel || openAiModel);
      setMessage('SEO blog package generated. Review all sections, add a cover photo, then save as draft or submit.');
      setTab('content');
    } catch (err) {
      if (err instanceof TeamApiError && err.code === 'OPENAI_NOT_CONFIGURED') {
        setError(err.message);
      } else {
        setError(err instanceof Error ? err.message : 'Unable to generate blog article.');
      }
    } finally {
      setGenerating(false);
    }
  }

  async function saveCurrent(): Promise<BlogPostRecord | null> {
    if (!token) return null;
    if (!seoTitle.trim() || seoTitle.trim().length < 3) {
      setError('Enter an SEO title (at least 3 characters) before saving.');
      return null;
    }
    const payload = buildPayload();
    const res = blogId
      ? await teamApi.updateBlog(token, blogId, payload)
      : await teamApi.createBlog(token, payload);
    const saved = res.blog;
    setBlogId(saved.id);
    setBlogStatus(saved.status);
    setSlug(saved.slug);
    setStructuredData(saved.structuredData || {});
    onSaved(saved);
    return saved;
  }

  async function handleSave() {
    setError('');
    setMessage('');
    setBusy(true);
    try {
      const saved = await saveCurrent();
      if (saved) setMessage(`Saved "${saved.seoTitle}" (${statusLabel(saved.status)}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save article.');
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmitForApproval() {
    if (!token) return;
    setError('');
    setMessage('');
    setBusy(true);
    try {
      const saved = await saveCurrent();
      if (!saved) return;
      const res = await teamApi.submitBlog(token, saved.id);
      setBlogStatus(res.blog.status);
      onSaved(res.blog);
      setMessage('Submitted for review. A Content Manager or Super Admin can now approve and publish it.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit article for approval.');
    } finally {
      setBusy(false);
    }
  }

  async function handleApprove() {
    if (!token) return;
    setError('');
    setMessage('');
    setBusy(true);
    try {
      const saved = await saveCurrent();
      if (!saved) return;
      const res = await teamApi.approveBlog(token, saved.id, 'Approved in Team Admin Studio.');
      setBlogStatus(res.blog.status);
      onSaved(res.blog);
      setMessage('Article approved and ready to publish or schedule.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to approve article.');
    } finally {
      setBusy(false);
    }
  }

  async function handleRequestChanges() {
    if (!token || !blogId || !changesText.trim()) return;
    setError('');
    setMessage('');
    setBusy(true);
    try {
      const res = await teamApi.requestChanges(token, blogId, changesText.trim());
      setBlogStatus(res.blog.status);
      setReviewerNote(res.blog.reviewerNote || '');
      setShowChangesBox(false);
      setChangesText('');
      onSaved(res.blog);
      setMessage('Returned to draft with your editorial feedback.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to request changes.');
    } finally {
      setBusy(false);
    }
  }

  async function handlePublishNow() {
    if (!token) return;
    setError('');
    setMessage('');
    setBusy(true);
    try {
      const saved = await saveCurrent();
      if (!saved) return;
      const res = await teamApi.publishBlog(token, saved.id);
      setBlogStatus(res.blog.status);
      setStructuredData(res.blog.structuredData || {});
      onSaved(res.blog);
      setMessage(`Published live at /blog/${res.blog.slug}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to publish article.');
    } finally {
      setBusy(false);
    }
  }

  async function handleSchedule() {
    if (!token || !scheduledForInput) return;
    setError('');
    setMessage('');
    setBusy(true);
    try {
      const saved = await saveCurrent();
      if (!saved) return;
      const iso = new Date(scheduledForInput).toISOString();
      const res = await teamApi.scheduleBlog(token, saved.id, iso);
      setBlogStatus(res.blog.status);
      setShowScheduleBox(false);
      onSaved(res.blog);
      setMessage(`Scheduled to publish on ${new Date(iso).toLocaleString()}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to schedule article.');
    } finally {
      setBusy(false);
    }
  }

  async function handleUnpublish() {
    if (!token || !blogId) return;
    setError('');
    setMessage('');
    setBusy(true);
    try {
      const res = await teamApi.unpublishBlog(token, blogId);
      setBlogStatus(res.blog.status);
      onSaved(res.blog);
      setMessage('Article unpublished and removed from the public blog.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to unpublish article.');
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    if (!token || !blogId) return;
    setError('');
    setBusy(true);
    try {
      await teamApi.deleteBlog(token, blogId);
      onDeleted(blogId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete article.');
    } finally {
      setBusy(false);
    }
  }

  function copyJsonLd() {
    navigator.clipboard?.writeText(JSON.stringify(structuredData, null, 2));
    setMessage('Copied Article JSON-LD structured data.');
  }

  return (
    <div className="space-y-6">
      {/* Header & Status Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white border border-[#E2DDD3] rounded-2xl p-5">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="font-serif-display text-2xl sm:text-3xl font-semibold text-[#1D231F]">
              AI Blog Studio
            </h2>
            <span className={`text-[11px] font-semibold px-2.5 py-1 rounded-md ${statusBadgeClasses(blogStatus)}`}>
              {statusLabel(blogStatus)}
            </span>
            {aiGenerated && (
              <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-[#F7F6F2] border border-[#E2DDD3] text-[#8C6D46]">
                AI-assisted ({aiModelUsed || openAiModel})
              </span>
            )}
          </div>
          <p className="text-xs text-[#525B54] mt-1">
            {blogId
              ? `Editing article URL: /blog/${slug || 'untitled'}`
              : 'Generate a full SEO article package with OpenAI or write manually from scratch.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onStartFresh}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-[#E2DDD3] rounded-lg text-[#1D231F] hover:bg-[#F7F6F2]"
          >
            <Plus className="w-3.5 h-3.5" />
            New Blank
          </button>
          {blogStatus === 'published' && slug && (
            <Link
              to={`/blog/${slug}`}
              target="_blank"
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-[#234232]/30 text-[#234232] rounded-lg hover:bg-[#234232]/5"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              View Live
            </Link>
          )}
          {!isEditorLocked && (
            <button
              type="button"
              disabled={busy}
              onClick={handleSave}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold border border-[#E2DDD3] bg-[#F7F6F2] hover:bg-[#EFECE6] rounded-lg text-[#1D231F] disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              {blogId ? 'Save Changes' : 'Save Draft'}
            </button>
          )}
          {perms?.canSubmitForApproval && !isEditorLocked && blogStatus !== 'published' && blogStatus !== 'pending_approval' && (
            <button
              type="button"
              disabled={busy}
              onClick={handleSubmitForApproval}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#8C6D46] hover:bg-[#735938] text-white rounded-lg disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              Submit for Approval
            </button>
          )}
          {perms?.canApproveBlogs && blogId && blogStatus === 'pending_approval' && (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => setShowChangesBox((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-amber-300 text-amber-900 bg-amber-50 hover:bg-amber-100 rounded-lg"
              >
                <Undo2 className="w-3.5 h-3.5" />
                Request Changes
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleApprove}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg disabled:opacity-50"
              >
                <FileCheck2 className="w-3.5 h-3.5" />
                Approve
              </button>
            </>
          )}
          {perms?.canSchedulePublish && blogStatus !== 'published' && (
            <button
              type="button"
              disabled={busy}
              onClick={() => setShowScheduleBox((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-[#234232] text-[#234232] hover:bg-[#234232]/5 rounded-lg"
            >
              <CalendarClock className="w-3.5 h-3.5" />
              Schedule
            </button>
          )}
          {perms?.canPublishImmediately && (
            <button
              type="button"
              disabled={busy}
              onClick={handlePublishNow}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#234232] hover:bg-[#1A3326] text-white rounded-lg disabled:opacity-50"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              {blogStatus === 'published' ? 'Update Live' : 'Publish Now'}
            </button>
          )}
          {perms?.canUnpublishDelete && blogId && (blogStatus === 'published' || blogStatus === 'scheduled') && (
            <button
              type="button"
              disabled={busy}
              onClick={handleUnpublish}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-stone-300 text-stone-700 hover:bg-stone-100 rounded-lg"
            >
              Unpublish
            </button>
          )}
        </div>
      </div>

      {/* Reviewer feedback or contextual action drawers */}
      {reviewerNote && blogStatus === 'draft' && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-sm text-amber-900">
          <span className="font-semibold">Editorial Review Note: </span>
          {reviewerNote}
        </div>
      )}

      {showChangesBox && (
        <div className="p-4 rounded-xl bg-white border border-amber-300 flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            value={changesText}
            onChange={(e) => setChangesText(e.target.value)}
            placeholder="Describe what the editor should revise before approval…"
            className="flex-1 px-3.5 py-2 text-sm border border-[#E2DDD3] rounded-lg focus:outline-none focus:border-[#234232]"
          />
          <button
            type="button"
            disabled={!changesText.trim() || busy}
            onClick={handleRequestChanges}
            className="px-4 py-2 text-xs font-semibold bg-amber-700 text-white rounded-lg disabled:opacity-50"
          >
            Send Feedback
          </button>
        </div>
      )}

      {showScheduleBox && (
        <div className="p-4 rounded-xl bg-white border border-[#234232]/30 flex flex-col sm:flex-row sm:items-center gap-3">
          <label className="text-xs font-semibold text-[#1D231F]" htmlFor="schedule-dt">
            Publish Date &amp; Time:
          </label>
          <input
            id="schedule-dt"
            type="datetime-local"
            value={scheduledForInput}
            onChange={(e) => setScheduledForInput(e.target.value)}
            className="px-3.5 py-2 text-sm border border-[#E2DDD3] rounded-lg focus:outline-none focus:border-[#234232]"
          />
          <button
            type="button"
            disabled={!scheduledForInput || busy}
            onClick={handleSchedule}
            className="px-4 py-2 text-xs font-semibold bg-[#234232] text-white rounded-lg disabled:opacity-50"
          >
            Confirm Schedule
          </button>
        </div>
      )}

      {message && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{message}</span>
        </div>
      )}
      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}
      {isEditorLocked && (
        <div className="p-3.5 rounded-xl bg-stone-100 border border-stone-200 text-sm text-stone-700">
          This article is currently <strong>{statusLabel(blogStatus)}</strong>. Content Editors cannot modify live or scheduled posts directly. Ask a Content Manager or Super Admin to update or unpublish it.
        </div>
      )}

      {/* OpenAI Generator Card */}
      <form
        onSubmit={handleGenerate}
        className="bg-white border border-[#E2DDD3] rounded-2xl p-5 sm:p-6 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#8C6D46]" />
            <h3 className="font-serif-display text-xl font-semibold text-[#1D231F]">
              Generate with OpenAI SEO Studio
            </h3>
          </div>
          <span
            className={`text-[11px] font-semibold px-2.5 py-1 rounded-md w-fit ${
              openAiConfigured
                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                : 'bg-amber-50 text-amber-900 border border-amber-200'
            }`}
          >
            {openAiConfigured ? `Connected · ${openAiModel}` : 'OPENAI_API_KEY required on server'}
          </span>
        </div>

        {!openAiConfigured && (
          <p className="text-xs text-[#525B54] bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg px-3.5 py-2.5 leading-relaxed">
            Add <code className="font-mono text-[#1D231F]">OPENAI_API_KEY</code> (and optional{' '}
            <code className="font-mono text-[#1D231F]">OPENAI_MODEL</code>) to your server environment variables to activate one-click AI generation. All API calls stay strictly server-side. Manual writing and publishing work immediately.
          </p>
        )}

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5">
          <div className="md:col-span-6">
            <label className="block text-xs font-semibold text-[#1D231F] mb-1" htmlFor="ai-topic">
              Blog Topic / Target Search Query
            </label>
            <input
              id="ai-topic"
              type="text"
              required
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="e.g. Best weekend getaways near Sahastradhara, Dehradun for families"
              className="w-full px-3.5 py-2.5 text-sm bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg focus:outline-none focus:border-[#234232]"
            />
          </div>
          <div className="md:col-span-3">
            <label className="block text-xs font-semibold text-[#1D231F] mb-1" htmlFor="ai-loc">
              Destination Focus
            </label>
            <select
              id="ai-loc"
              value={targetLocation}
              onChange={(e) => setTargetLocation(e.target.value)}
              className="w-full px-3 py-2.5 text-sm bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg focus:outline-none focus:border-[#234232]"
            >
              <option>Sahastradhara, Dehradun</option>
              <option>Gurgaon, Haryana</option>
              <option>Dehradun &amp; Gurgaon</option>
            </select>
          </div>
          <div className="md:col-span-3">
            <label className="block text-xs font-semibold text-[#1D231F] mb-1" htmlFor="ai-words">
              Target Word Count
            </label>
            <select
              id="ai-words"
              value={targetWordCount}
              onChange={(e) => setTargetWordCount(Number(e.target.value))}
              className="w-full px-3 py-2.5 text-sm bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg focus:outline-none focus:border-[#234232]"
            >
              <option value={750}>Concise (~750 words)</option>
              <option value={1100}>Standard (~1,100 words)</option>
              <option value={1600}>In-depth (~1,600 words)</option>
            </select>
          </div>
          <div className="md:col-span-4">
            <label className="block text-xs font-semibold text-[#1D231F] mb-1" htmlFor="ai-aud">
              Audience
            </label>
            <input
              id="ai-aud"
              type="text"
              value={targetAudience}
              onChange={(e) => setTargetAudience(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg focus:outline-none focus:border-[#234232]"
            />
          </div>
          <div className="md:col-span-4">
            <label className="block text-xs font-semibold text-[#1D231F] mb-1" htmlFor="ai-tone">
              Editorial Tone
            </label>
            <input
              id="ai-tone"
              type="text"
              value={tone}
              onChange={(e) => setTone(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg focus:outline-none focus:border-[#234232]"
            />
          </div>
          <div className="md:col-span-4 flex items-end">
            <button
              type="submit"
              disabled={generating || !perms?.canGenerateAi || isEditorLocked}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold rounded-lg bg-[#234232] hover:bg-[#1A3326] text-white disabled:opacity-50"
            >
              <Wand2 className="w-4 h-4" />
              {generating ? 'Generating SEO Package…' : 'Generate Complete Article'}
            </button>
          </div>
        </div>
        <div>
          <input
            type="text"
            value={additionalNotes}
            onChange={(e) => setAdditionalNotes(e.target.value)}
            placeholder="Optional editorial notes (e.g., highlight quiet workation mornings, seasonal travel tips, nearby day trips)…"
            className="w-full px-3.5 py-2 text-xs bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg focus:outline-none focus:border-[#234232]"
          />
        </div>
      </form>

      {/* Editor Tabs */}
      <div className="bg-white border border-[#E2DDD3] rounded-2xl overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 pt-4 border-b border-[#E2DDD3] bg-[#F7F6F2]/60">
          <div className="flex flex-wrap gap-1">
            {[
              { id: 'content' as StudioTab, label: 'Article & Preview' },
              { id: 'seo' as StudioTab, label: 'SEO & Headings' },
              { id: 'extras' as StudioTab, label: `FAQs, Images & Links (${faqs.length + internalLinks.length})` },
              { id: 'schema' as StudioTab, label: 'Structured Data (JSON-LD)' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`px-4 py-2.5 text-xs font-semibold border-b-2 transition-colors ${
                  tab === item.id
                    ? 'border-[#234232] text-[#234232] bg-white rounded-t-lg'
                    : 'border-transparent text-[#525B54] hover:text-[#1D231F]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {tab === 'content' && (
            <button
              type="button"
              onClick={() => setShowSplitPreview((p) => !p)}
              className="mb-2 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#E2DDD3] rounded-lg bg-white text-[#525B54] hover:text-[#1D231F]"
            >
              <Eye className="w-3.5 h-3.5" />
              {showSplitPreview ? 'Hide Preview' : 'Show Preview'}
            </button>
          )}
        </div>

        <div className="p-5 sm:p-6">
          {tab === 'content' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                <div className="md:col-span-6">
                  <label className="block text-xs font-semibold text-[#1D231F] mb-1">H1 Headline</label>
                  <input
                    type="text"
                    disabled={isEditorLocked}
                    value={h1}
                    onChange={(e) => {
                      setH1(e.target.value);
                      if (!seoTitle) setSeoTitle(e.target.value.slice(0, 65));
                      if (!blogId && !slug) setSlug(slugifyClient(e.target.value));
                    }}
                    placeholder="Main article headline shown to readers"
                    className="w-full px-3.5 py-2.5 text-sm bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg focus:outline-none focus:border-[#234232] disabled:opacity-60"
                  />
                </div>
                <div className="md:col-span-3">
                  <label className="block text-xs font-semibold text-[#1D231F] mb-1">Category</label>
                  <select
                    disabled={isEditorLocked}
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-3 py-2.5 text-sm bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg focus:outline-none focus:border-[#234232] disabled:opacity-60"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="md:col-span-3">
                  <label className="block text-xs font-semibold text-[#1D231F] mb-1">Cover Image Alt Text</label>
                  <input
                    type="text"
                    disabled={isEditorLocked}
                    value={coverImageAlt}
                    onChange={(e) => setCoverImageAlt(e.target.value)}
                    placeholder="Descriptive alt text"
                    className="w-full px-3 py-2.5 text-sm bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg focus:outline-none focus:border-[#234232] disabled:opacity-60"
                  />
                </div>
                <div className="md:col-span-6">
                  <label className="block text-xs font-semibold text-[#1D231F] mb-1">Cover Image URL (https or /assets/...)</label>
                  <input
                    type="text"
                    disabled={isEditorLocked}
                    value={coverImageUrl}
                    onChange={(e) => setCoverImageUrl(e.target.value)}
                    placeholder="/assets/aistudio/... or https://..."
                    className="w-full px-3.5 py-2 text-sm bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg focus:outline-none focus:border-[#234232] disabled:opacity-60"
                  />
                </div>
                <div className="md:col-span-6">
                  <label className="block text-xs font-semibold text-[#1D231F] mb-1">Short Excerpt</label>
                  <input
                    type="text"
                    disabled={isEditorLocked}
                    value={excerpt}
                    onChange={(e) => setExcerpt(e.target.value)}
                    placeholder="Brief 1–2 sentence summary for the Journal listing card"
                    className="w-full px-3.5 py-2 text-sm bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg focus:outline-none focus:border-[#234232] disabled:opacity-60"
                  />
                </div>
              </div>

              <div className={`grid grid-cols-1 ${showSplitPreview ? 'xl:grid-cols-2' : ''} gap-5 pt-2`}>
                <div>
                  <label className="block text-xs font-semibold text-[#1D231F] mb-1.5">
                    Article Body (Markdown: ## H2, ### H3, **bold**, lists, [anchor](/properties/dehradun))
                  </label>
                  <textarea
                    rows={18}
                    disabled={isEditorLocked}
                    value={articleMarkdown}
                    onChange={(e) => setArticleMarkdown(e.target.value)}
                    placeholder="## Morning Light in Sahastradhara&#10;&#10;Write or generate your article here…"
                    className="w-full p-4 font-mono text-xs leading-relaxed bg-[#F7F6F2] border border-[#E2DDD3] rounded-xl focus:outline-none focus:border-[#234232] disabled:opacity-60"
                  />
                </div>

                {showSplitPreview && (
                  <div className="border border-[#E2DDD3] rounded-xl p-5 bg-[#F7F6F2]/50 max-h-[480px] overflow-y-auto">
                    <p className="text-[10px] font-semibold uppercase tracking-widest text-[#8C6D46] mb-3">
                      Live Public Article Preview
                    </p>
                    <h1 className="font-serif-display text-3xl font-semibold text-[#1D231F] leading-tight">
                      {h1 || seoTitle || 'Article Headline Preview'}
                    </h1>
                    {excerpt && <p className="text-sm text-[#525B54] mt-2 leading-relaxed">{excerpt}</p>}
                    <div className="mt-4 pt-4 border-t border-[#E2DDD3]">
                      <MarkdownRenderer markdown={articleMarkdown || '*Start writing or generate with AI to preview.*'} />
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'seo' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div className="space-y-4">
                <div>
                  <div className="flex justify-between items-center mb-1">
                    <label className="text-xs font-semibold text-[#1D231F]">SEO Title</label>
                    <span className="text-[11px] text-[#525B54] tabular-nums">{seoTitle.length}/65 recommended</span>
                  </div>
                  <input
                    type="text"
                    disabled={isEditorLocked}
                    value={seoTitle}
                    onChange={(e) => setSeoTitle(e.target.value)}
                    placeholder="SEO title for search results"
                    className="w-full px-3.5 py-2.5 text-sm bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg focus:outline-none focus:border-[#234232] disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#1D231F] mb-1">URL Slug</label>
                  <div className="flex items-center bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg overflow-hidden">
                    <span className="px-3 py-2.5 text-xs text-[#525B54] bg-[#EFECE6] border-r border-[#E2DDD3]">
                      /blog/
                    </span>
                    <input
                      type="text"
                      disabled={isEditorLocked}
                      value={slug}
                      onChange={(e) => setSlug(slugifyClient(e.target.value))}
                      placeholder="dehradun-family-weekend-guide"
                      className="flex-1 px-3 py-2.5 text-sm bg-transparent focus:outline-none disabled:opacity-60"
                    />
                  </div>
                </div>
                <div>
                  <div className="flex justify-between items-center mb-1">
                    <label className="text-xs font-semibold text-[#1D231F]">Meta Description</label>
                    <span className="text-[11px] text-[#525B54] tabular-nums">{metaDescription.length}/160</span>
                  </div>
                  <textarea
                    rows={3}
                    disabled={isEditorLocked}
                    value={metaDescription}
                    onChange={(e) => setMetaDescription(e.target.value)}
                    placeholder="Concise summary shown in Google search snippets"
                    className="w-full px-3.5 py-2.5 text-sm bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg focus:outline-none focus:border-[#234232] disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#1D231F] mb-1">Primary Keyword</label>
                  <input
                    type="text"
                    disabled={isEditorLocked}
                    value={primaryKeyword}
                    onChange={(e) => setPrimaryKeyword(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg focus:outline-none focus:border-[#234232] disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#1D231F] mb-1">
                    Secondary Keywords (comma-separated)
                  </label>
                  <textarea
                    rows={2}
                    disabled={isEditorLocked}
                    value={secondaryKeywordsText}
                    onChange={(e) => setSecondaryKeywordsText(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg focus:outline-none focus:border-[#234232] disabled:opacity-60"
                  />
                </div>
              </div>

              <div className="space-y-4">
                <div className="p-4 rounded-xl border border-[#E2DDD3] bg-[#F7F6F2]">
                  <p className="text-[10px] font-semibold uppercase tracking-widest text-[#8C6D46] mb-2">
                    Search Snippet Preview
                  </p>
                  <p className="text-xs text-[#234232]">stayvanora.com/blog/{slug || 'article-slug'}</p>
                  <p className="text-base font-semibold text-blue-900 mt-0.5 leading-snug">
                    {seoTitle || 'SEO Title Preview | Vanora Stays'}
                  </p>
                  <p className="text-xs text-[#525B54] mt-1 leading-relaxed">
                    {metaDescription || 'Meta description will appear here once generated or entered.'}
                  </p>
                </div>

                <div className="p-4 rounded-xl border border-[#E2DDD3] bg-white space-y-3">
                  <p className="text-xs font-semibold text-[#1D231F]">H1 / H2 / H3 Heading Outline</p>
                  <p className="text-xs text-[#525B54]">
                    <span className="font-semibold text-[#1D231F]">H1:</span> {h1 || '—'}
                  </p>
                  <div>
                    <p className="text-[11px] font-semibold text-[#234232] mb-1">H2 Sections ({headingsH2.length})</p>
                    {headingsH2.length === 0 ? (
                      <p className="text-xs text-[#525B54]">No H2 outline generated yet.</p>
                    ) : (
                      <ul className="list-disc pl-5 text-xs text-[#1D231F] space-y-1">
                        {headingsH2.map((item, idx) => (
                          <li key={`h2-${idx}`}>{item}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold text-[#8C6D46] mb-1">H3 Subsections ({headingsH3.length})</p>
                    {headingsH3.length === 0 ? (
                      <p className="text-xs text-[#525B54]">No H3 outline generated yet.</p>
                    ) : (
                      <ul className="list-disc pl-5 text-xs text-[#525B54] space-y-1">
                        {headingsH3.map((item, idx) => (
                          <li key={`h3-${idx}`}>{item}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === 'extras' && (
            <div className="space-y-6">
              {/* FAQs */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="font-serif-display text-xl font-semibold text-[#1D231F]">FAQs</h4>
                  {!isEditorLocked && (
                    <button
                      type="button"
                      onClick={() => setFaqs((prev) => [...prev, { question: '', answer: '' }])}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium border border-[#E2DDD3] rounded-lg hover:bg-[#F7F6F2]"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add FAQ
                    </button>
                  )}
                </div>
                {faqs.length === 0 && <p className="text-xs text-[#525B54]">No FAQs added yet.</p>}
                {faqs.map((faq, idx) => (
                  <div key={`faq-${idx}`} className="p-3.5 rounded-xl bg-[#F7F6F2] border border-[#E2DDD3] space-y-2">
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        disabled={isEditorLocked}
                        value={faq.question}
                        onChange={(e) =>
                          setFaqs((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, question: e.target.value } : item))
                          )
                        }
                        placeholder="Question"
                        className="flex-1 px-3 py-2 text-sm bg-white border border-[#E2DDD3] rounded-lg"
                      />
                      {!isEditorLocked && (
                        <button
                          type="button"
                          onClick={() => setFaqs((prev) => prev.filter((_, i) => i !== idx))}
                          className="p-2 text-red-700 hover:bg-red-50 rounded-lg"
                          aria-label="Remove FAQ"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                    <textarea
                      rows={2}
                      disabled={isEditorLocked}
                      value={faq.answer}
                      onChange={(e) =>
                        setFaqs((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, answer: e.target.value } : item))
                        )
                      }
                      placeholder="Clear, concise answer"
                      className="w-full px-3 py-2 text-sm bg-white border border-[#E2DDD3] rounded-lg"
                    />
                  </div>
                ))}
              </div>

              {/* Image suggestions */}
              <div className="space-y-3 pt-4 border-t border-[#E2DDD3]">
                <h4 className="font-serif-display text-xl font-semibold text-[#1D231F] inline-flex items-center gap-2">
                  <ImageIcon className="w-4 h-4 text-[#8C6D46]" />
                  Image Suggestions &amp; Alt Text
                </h4>
                {imageSuggestions.length === 0 ? (
                  <p className="text-xs text-[#525B54]">Generate an article with OpenAI to receive art-direction and alt text suggestions.</p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {imageSuggestions.map((img, idx) => (
                      <div key={`img-${idx}`} className="p-3.5 rounded-xl bg-[#F7F6F2] border border-[#E2DDD3] space-y-1.5 text-xs">
                        <p className="font-semibold text-[#234232]">{img.placement}</p>
                        <p className="text-[#1D231F]">{img.concept}</p>
                        <p className="text-[#525B54]">
                          <span className="font-semibold text-[#1D231F]">Alt text:</span> {img.altText}
                        </p>
                        {!isEditorLocked && (
                          <button
                            type="button"
                            onClick={() => setCoverImageAlt(img.altText)}
                            className="text-[11px] font-medium text-[#234232] underline underline-offset-4 pt-1"
                          >
                            Use as Cover Alt Text
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Internal links */}
              <div className="space-y-3 pt-4 border-t border-[#E2DDD3]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="font-serif-display text-xl font-semibold text-[#1D231F] inline-flex items-center gap-2">
                    <Link2 className="w-4 h-4 text-[#8C6D46]" />
                    Internal Vanora Stays Links
                  </h4>
                  {!isEditorLocked && (
                    <select
                      defaultValue=""
                      onChange={(e) => {
                        const preset = INTERNAL_LINK_PRESETS.find((p) => p.url === e.target.value);
                        if (preset) {
                          setInternalLinks((prev) => [...prev, { anchorText: preset.label, url: preset.url }]);
                        }
                        e.target.value = '';
                      }}
                      className="px-3 py-1.5 text-xs bg-white border border-[#E2DDD3] rounded-lg"
                    >
                      <option value="">+ Add Preset Link</option>
                      {INTERNAL_LINK_PRESETS.map((p) => (
                        <option key={p.url} value={p.url}>
                          {p.label} ({p.url})
                        </option>
                      ))}
                    </select>
                  )}
                </div>
                {internalLinks.length === 0 && <p className="text-xs text-[#525B54]">No internal links attached yet.</p>}
                {internalLinks.map((lnk, idx) => (
                  <div key={`lnk-${idx}`} className="flex flex-col sm:flex-row gap-2 items-start sm:items-center">
                    <input
                      type="text"
                      disabled={isEditorLocked}
                      value={lnk.anchorText}
                      onChange={(e) =>
                        setInternalLinks((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, anchorText: e.target.value } : item))
                        )
                      }
                      placeholder="Anchor text"
                      className="flex-1 w-full px-3 py-2 text-xs bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg"
                    />
                    <input
                      type="text"
                      disabled={isEditorLocked}
                      value={lnk.url}
                      onChange={(e) =>
                        setInternalLinks((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, url: e.target.value } : item))
                        )
                      }
                      placeholder="/properties/dehradun"
                      className="flex-1 w-full px-3 py-2 text-xs font-mono bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg"
                    />
                    {!isEditorLocked && (
                      <button
                        type="button"
                        onClick={() => setInternalLinks((prev) => prev.filter((_, i) => i !== idx))}
                        className="p-2 text-red-700 hover:bg-red-50 rounded-lg"
                        aria-label="Remove link"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'schema' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Code2 className="w-4 h-4 text-[#8C6D46]" />
                  <h4 className="font-serif-display text-xl font-semibold text-[#1D231F]">
                    Article &amp; FAQ Structured Data (JSON-LD)
                  </h4>
                </div>
                <button
                  type="button"
                  onClick={copyJsonLd}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#E2DDD3] rounded-lg hover:bg-[#F7F6F2]"
                >
                  <Copy className="w-3.5 h-3.5" />
                  Copy JSON-LD
                </button>
              </div>
              <p className="text-xs text-[#525B54]">
                Automatically refreshed whenever you save or publish. Injected safely on the public article page at{' '}
                <code className="font-mono text-[#1D231F]">/blog/{slug || 'slug'}</code>.
              </p>
              <pre className="p-4 rounded-xl bg-[#1D231F] text-[#F7F6F2] text-xs font-mono overflow-x-auto max-h-[380px]">
                {JSON.stringify(structuredData, null, 2)}
              </pre>
            </div>
          )}
        </div>

        {/* Bottom delete bar when authorized */}
        {blogId && (perms?.canUnpublishDelete || (blogStatus === 'draft' && initialBlog?.authorId === teamUser?.id)) && (
          <div className="px-5 py-3 bg-[#F7F6F2] border-t border-[#E2DDD3] flex items-center justify-between">
            <span className="text-[11px] text-[#525B54]">
              ID: <code className="font-mono">{blogId}</code>
            </span>
            <button
              type="button"
              disabled={busy}
              onClick={handleDelete}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 rounded-lg"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete Article
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

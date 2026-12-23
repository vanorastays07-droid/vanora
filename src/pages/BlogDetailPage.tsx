import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Calendar, ChevronDown, Clock } from 'lucide-react';
import { MarkdownRenderer } from '../components/MarkdownRenderer';
import { SafeImage } from '../components/SafeImage';
import { teamApi } from '../lib/teamApi';
import type { PublicBlogPost } from '../types/teamPortal';

export function BlogDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const [post, setPost] = useState<PublicBlogPost | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  useEffect(() => {
    if (!slug) {
      setNotFound(true);
      setLoading(false);
      return;
    }
    setLoading(true);
    setNotFound(false);
    teamApi
      .getPublicBlog(slug)
      .then((res) => {
        setPost(res.blog);
      })
      .catch(() => setNotFound(true))
      .finally(() => setLoading(false));
  }, [slug]);

  useEffect(() => {
    if (!post) return;
    document.title = `${post.seoTitle} · Vanora Stays`;

    const metaDesc = document.querySelector('meta[name="description"]') as HTMLMetaElement | null;
    if (metaDesc && post.metaDescription) {
      metaDesc.content = post.metaDescription;
    }

    // Safely attach JSON-LD structured data script via textContent
    const scriptId = 'vanora-blog-jsonld';
    const existing = document.getElementById(scriptId);
    if (existing) existing.remove();
    if (post.structuredData && Object.keys(post.structuredData).length > 0) {
      const script = document.createElement('script');
      script.id = scriptId;
      script.type = 'application/ld+json';
      script.textContent = JSON.stringify(post.structuredData);
      document.head.appendChild(script);
    }

    return () => {
      document.getElementById(scriptId)?.remove();
    };
  }, [post]);

  if (loading) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-20 space-y-5">
        <div className="h-8 w-40 bg-[#EFECE6] rounded animate-pulse" />
        <div className="h-14 bg-[#EFECE6] rounded animate-pulse" />
        <div className="h-80 bg-[#EFECE6] rounded-2xl animate-pulse" />
      </div>
    );
  }

  if (notFound || !post) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-24 text-center space-y-4">
        <h1 className="font-serif-display text-4xl font-semibold text-[#1D231F]">Article Not Found</h1>
        <p className="text-sm text-[#525B54]">
          This guide may have been unpublished or the URL may have changed.
        </p>
        <Link
          to="/blog"
          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium bg-[#234232] text-white rounded-lg"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Journal
        </Link>
      </div>
    );
  }

  return (
    <article className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16">
      <Link
        to="/blog"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#525B54] hover:text-[#1D231F] mb-8"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        All Journal Guides
      </Link>

      <header className="space-y-4">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#8C6D46]">{post.category}</p>
        <h1 className="font-serif-display text-4xl sm:text-5xl font-semibold text-[#1D231F] leading-[1.12]">
          {post.h1}
        </h1>
        {post.excerpt && (
          <p className="text-base sm:text-lg text-[#525B54] leading-relaxed">{post.excerpt}</p>
        )}
        <div className="flex flex-wrap items-center gap-5 pt-2 text-xs text-[#525B54]">
          <span>By {post.authorName}</span>
          <span className="inline-flex items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5" />
            {new Date(post.publishedAt).toLocaleDateString('en-IN', {
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            })}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5" />
            {post.estimatedReadMinutes} min read
          </span>
        </div>
      </header>

      {post.coverImageUrl && (
        <div className="mt-8 rounded-2xl overflow-hidden border border-[#E2DDD3] aspect-[16/9] bg-[#EFECE6]">
          <SafeImage
            src={post.coverImageUrl}
            alt={post.coverImageAlt || post.h1}
            className="w-full h-full object-cover"
          />
        </div>
      )}

      <div className="mt-10 bg-white border border-[#E2DDD3] rounded-2xl p-6 sm:p-10">
        <MarkdownRenderer markdown={post.articleMarkdown} />
      </div>

      {/* FAQs */}
      {post.faqs && post.faqs.length > 0 && (
        <section className="mt-12 space-y-4">
          <h2 className="font-serif-display text-3xl font-semibold text-[#1D231F]">Frequently Asked Questions</h2>
          <div className="divide-y divide-[#E2DDD3] border border-[#E2DDD3] rounded-2xl bg-white overflow-hidden">
            {post.faqs.map((faq, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={idx}>
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="w-full px-6 py-4 flex items-center justify-between gap-4 text-left hover:bg-[#F7F6F2]/60"
                  >
                    <span className="font-medium text-sm sm:text-base text-[#1D231F]">{faq.question}</span>
                    <ChevronDown
                      className={`w-4 h-4 text-[#8C6D46] shrink-0 transition-transform ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <div className="px-6 pb-5 text-sm text-[#525B54] leading-relaxed">{faq.answer}</div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Related internal links */}
      {post.internalLinks && post.internalLinks.length > 0 && (
        <section className="mt-10 p-6 rounded-2xl bg-[#EFECE6] border border-[#E2DDD3] space-y-3">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#8C6D46]">Explore Vanora Stays</h2>
          <div className="flex flex-wrap gap-2.5">
            {post.internalLinks.map((lnk, idx) =>
              lnk.url.startsWith('/') ? (
                <Link
                  key={idx}
                  to={lnk.url}
                  className="px-4 py-2 text-xs font-semibold bg-white border border-[#E2DDD3] rounded-lg text-[#234232] hover:border-[#234232]"
                >
                  {lnk.anchorText}
                </Link>
              ) : (
                <a
                  key={idx}
                  href={lnk.url}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="px-4 py-2 text-xs font-semibold bg-white border border-[#E2DDD3] rounded-lg text-[#234232] hover:border-[#234232]"
                >
                  {lnk.anchorText}
                </a>
              )
            )}
          </div>
        </section>
      )}

      {/* Calm Booking CTA */}
      <section className="mt-12 p-8 rounded-2xl bg-[#234232] text-[#F7F6F2] flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div>
          <h2 className="font-serif-display text-3xl font-semibold text-white">Plan Your Stay Close to Nature</h2>
          <p className="text-sm text-[#E2DDD3]/90 mt-1.5 max-w-lg">
            Direct bookings for our private stays in Sahastradhara, Dehradun and Gurgaon.
          </p>
        </div>
        <Link
          to="/book"
          className="inline-flex items-center justify-center px-6 py-3 rounded-lg bg-[#F7F6F2] text-[#1D231F] text-sm font-semibold hover:bg-white whitespace-nowrap"
        >
          Book a Stay
        </Link>
      </section>
    </article>
  );
}

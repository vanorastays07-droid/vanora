import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Clock, Search } from 'lucide-react';
import { SafeImage } from '../components/SafeImage';
import { teamApi } from '../lib/teamApi';
import type { PublicBlogPost } from '../types/teamPortal';

export function BlogListPage() {
  const [blogs, setBlogs] = useState<PublicBlogPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState('All');
  const [search, setSearch] = useState('');

  useEffect(() => {
    document.title = 'Journal & Travel Guides · Vanora Stays';
    const metaDesc = document.querySelector('meta[name="description"]') as HTMLMetaElement | null;
    if (metaDesc) {
      metaDesc.content =
        'Curated travel guides, stay tips, and seasonal stories from Vanora Stays in Sahastradhara, Dehradun and Gurgaon.';
    }
    teamApi
      .listPublicBlogs()
      .then((res) => setBlogs(res.blogs || []))
      .catch(() => setBlogs([]))
      .finally(() => setLoading(false));
  }, []);

  const categories = ['All', ...Array.from(new Set(blogs.map((b) => b.category).filter(Boolean)))];

  const filtered = blogs.filter((b) => {
    if (category !== 'All' && b.category !== category) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        b.h1.toLowerCase().includes(q) ||
        b.excerpt.toLowerCase().includes(q) ||
        b.primaryKeyword.toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20 space-y-12">
      <div className="max-w-3xl space-y-4">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#8C6D46]">
          Vanora Journal
        </p>
        <h1 className="font-serif-display text-4xl sm:text-5xl lg:text-6xl font-semibold text-[#1D231F] leading-[1.08]">
          Stories &amp; Travel Guides
        </h1>
        <p className="text-base text-[#525B54] leading-relaxed">
          Thoughtful guides for slow weekends in Sahastradhara, Dehradun, quiet stays in Gurgaon, and making the most of every season close to nature.
        </p>
      </div>

      {blogs.length > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#E2DDD3]">
          <div className="flex flex-wrap gap-2">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                  category === cat
                    ? 'bg-[#234232] text-white border-[#234232]'
                    : 'bg-white text-[#525B54] border-[#E2DDD3] hover:text-[#1D231F]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-[#525B54] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search guides…"
              className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-[#E2DDD3] rounded-lg focus:outline-none focus:border-[#234232]"
            />
          </div>
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-80 rounded-2xl bg-[#EFECE6] animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white border border-[#E2DDD3] rounded-2xl p-12 text-center space-y-4">
          <h2 className="font-serif-display text-3xl font-semibold text-[#1D231F]">
            New Guides Coming Soon
          </h2>
          <p className="text-sm text-[#525B54] max-w-md mx-auto leading-relaxed">
            Our editorial team is preparing travel guides for Dehradun and Gurgaon. Meanwhile, explore our private stays directly.
          </p>
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            <Link
              to="/properties/dehradun"
              className="px-5 py-2.5 text-sm font-medium text-white bg-[#234232] rounded-lg hover:bg-[#1A3326]"
            >
              Explore Dehradun Stay
            </Link>
            <Link
              to="/properties/gurgaon"
              className="px-5 py-2.5 text-sm font-medium text-[#1D231F] border border-[#E2DDD3] rounded-lg hover:bg-[#EFECE6]"
            >
              Explore Gurgaon Stay
            </Link>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
          {filtered.map((post) => (
            <article
              key={post.id}
              className="group bg-white border border-[#E2DDD3] rounded-2xl overflow-hidden flex flex-col hover:border-[#8C6D46]/60 transition-colors"
            >
              <Link to={`/blog/${post.slug}`} className="block aspect-[16/10] overflow-hidden bg-[#EFECE6]">
                <SafeImage
                  src={post.coverImageUrl}
                  alt={post.coverImageAlt || post.h1}
                  className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-500"
                />
              </Link>
              <div className="p-6 flex flex-col flex-1">
                <div className="flex items-center justify-between text-[11px] font-medium text-[#8C6D46] mb-2">
                  <span>{post.category}</span>
                  <span className="inline-flex items-center gap-1 text-[#525B54]">
                    <Clock className="w-3 h-3" />
                    {post.estimatedReadMinutes} min read
                  </span>
                </div>
                <Link to={`/blog/${post.slug}`}>
                  <h2 className="font-serif-display text-2xl font-semibold text-[#1D231F] leading-snug group-hover:text-[#234232] transition-colors">
                    {post.h1}
                  </h2>
                </Link>
                <p className="text-sm text-[#525B54] mt-2.5 leading-relaxed line-clamp-3 flex-1">
                  {post.excerpt || post.metaDescription}
                </p>
                <div className="mt-5 pt-4 border-t border-[#E2DDD3]/70 flex items-center justify-between">
                  <span className="text-xs text-[#525B54]">
                    {new Date(post.publishedAt).toLocaleDateString('en-IN', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </span>
                  <Link
                    to={`/blog/${post.slug}`}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#234232] group-hover:gap-2 transition-all"
                  >
                    Read guide <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

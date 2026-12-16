import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Check, Copy, ExternalLink } from 'lucide-react';
import { VanoraBanner728x90, VanoraBannerResponsivePreview } from '../components/VanoraBanner728x90';

export function BannerPage() {
  const [searchParams] = useSearchParams();
  const standalone = searchParams.get('standalone') === '1';
  const initialDest = searchParams.get('destination');
  const [destination, setDestination] = useState<'all' | 'Dehradun' | 'Gurgaon'>(
    initialDest === 'Dehradun' || initialDest === 'Gurgaon' ? initialDest : 'all'
  );
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    document.title = '728×90 Leaderboard Banner – Vanora Stays';
  }, []);

  if (standalone) {
    return (
      <div className="min-h-screen bg-[#F7F6F2] flex items-center justify-center p-2 overflow-x-auto">
        <VanoraBanner728x90 destination={destination} standalone />
      </div>
    );
  }

  const standaloneUrl = `${window.location.origin}/banner?standalone=1${
    destination !== 'all' ? `&destination=${encodeURIComponent(destination)}` : ''
  }`;
  const embedSnippet = `<iframe src="${standaloneUrl}" width="728" height="90" style="border:0;overflow:hidden;" title="Vanora Stays 728x90 Banner" loading="lazy"></iframe>`;

  async function handleCopyEmbed() {
    try {
      await navigator.clipboard.writeText(embedSnippet);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Clipboard fallback ignored if blocked
    }
  }

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-16 space-y-10">
      <div className="max-w-2xl">
        <p className="text-xs font-medium text-[#8C6D46] mb-2">Brand Display Format</p>
        <h1 className="font-serif-display text-4xl sm:text-5xl text-[#1D231F] mb-3">
          Vanora Stays 728 × 90 Banner
        </h1>
        <p className="text-sm text-[#525B54] leading-relaxed">
          Standard horizontal leaderboard banner crafted in the official Vanora Stays palette, serif wordmark, and direct booking call to action.
        </p>
      </div>

      <div className="bg-white border border-[#E2DDD3] rounded-xl p-6 sm:p-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="inline-flex p-1 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg">
            {(['all', 'Dehradun', 'Gurgaon'] as const).map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => setDestination(opt)}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  destination === opt ? 'bg-[#234232] text-white' : 'text-[#525B54] hover:text-[#1D231F]'
                }`}
              >
                {opt === 'all' ? 'Dehradun & Gurgaon' : opt}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-3 text-xs text-[#525B54] tabular-nums">
            <span>Dimensions: 728 × 90 px</span>
            <a
              href={`/banner?standalone=1${destination !== 'all' ? `&destination=${destination}` : ''}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[#234232] font-medium hover:underline"
            >
              Open 1:1 Standalone
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            </a>
          </div>
        </div>

        <div className="bg-[#EFECE6]/70 border border-[#E2DDD3] rounded-xl p-4 sm:p-8">
          <VanoraBannerResponsivePreview destination={destination} />
          <p className="text-[11px] text-[#525B54] text-center mt-3">
            Scaled automatically on narrow viewports · Exact 728 × 90 px on desktop and standalone view
          </p>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs font-medium text-[#1D231F]">Embed Iframe Snippet (728 × 90)</p>
            <button
              type="button"
              onClick={handleCopyEmbed}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[#E2DDD3] rounded-lg text-xs font-medium text-[#1D231F] hover:bg-[#EFECE6]"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-[#234232]" aria-hidden="true" /> : <Copy className="w-3.5 h-3.5" aria-hidden="true" />}
              {copied ? 'Copied' : 'Copy Embed Code'}
            </button>
          </div>
          <pre className="p-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg text-[11px] font-mono text-[#1D231F] overflow-x-auto">
            {embedSnippet}
          </pre>
        </div>
      </div>

      <div>
        <Link to="/offers" className="text-xs font-medium text-[#234232] hover:underline">
          ← Back to Special Offers
        </Link>
      </div>
    </div>
  );
}

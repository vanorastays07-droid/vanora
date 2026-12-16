import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, MapPin } from 'lucide-react';

export interface VanoraBanner728x90Props {
  destination?: 'all' | 'Dehradun' | 'Gurgaon';
  standalone?: boolean;
}

export function VanoraBanner728x90({ destination = 'all', standalone = false }: VanoraBanner728x90Props) {
  const locationLine =
    destination === 'Dehradun'
      ? 'Sahastradhara, Dehradun · Private Hillside Residence'
      : destination === 'Gurgaon'
      ? 'Gurgaon, Haryana · Private Garden Estate'
      : 'Sahastradhara, Dehradun & Gurgaon, Haryana';

  const ctaHref =
    destination === 'Dehradun'
      ? '/book?propertyId=vanora-dehradun&destination=Dehradun'
      : destination === 'Gurgaon'
      ? '/book?propertyId=vanora-gurgaon&destination=Gurgaon'
      : '/book';

  return (
    <div
      className="relative w-[728px] h-[90px] shrink-0 overflow-hidden bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg flex items-center justify-between px-5 text-[#1D231F] select-none"
      role="region"
      aria-label="Vanora Stays 728 by 90 promotional banner"
    >
      {/* Signature Forest Accent Bar */}
      <span className="absolute left-0 top-0 bottom-0 w-1.5 bg-[#234232]" aria-hidden="true" />

      {/* Left: Brand Mark & Tagline */}
      <div className="flex items-center gap-3 pl-1 shrink-0">
        <svg
          width="32"
          height="32"
          viewBox="0 0 32 32"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
          className="shrink-0"
        >
          <rect x="2" y="2" width="28" height="28" rx="6" stroke="#234232" strokeWidth="1.5" />
          <path d="M9 10L16 23L23 10" stroke="#234232" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M16 7C17.5 9.5 17.5 12 16 14C14.5 12 14.5 9.5 16 7Z" fill="#8C6D46" />
        </svg>
        <div>
          <p className="font-serif-display text-2xl font-semibold tracking-tight text-[#1D231F] leading-none">
            Vanora Stays
          </p>
          <p className="text-[11px] font-medium text-[#8C6D46] mt-1 leading-none">
            Stay Close to Nature.
          </p>
        </div>
      </div>

      {/* Center: Locations & Direct Hospitality Message */}
      <div className="border-l border-[#E2DDD3] pl-4 pr-3 min-w-0">
        <p className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1D231F] truncate">
          <MapPin className="w-3.5 h-3.5 text-[#234232] shrink-0" aria-hidden="true" />
          <span className="truncate">{locationLine}</span>
        </p>
        <p className="text-[11px] text-[#525B54] mt-1 truncate">
          Boutique Private Villas · Direct Owner Reservations · Instant Confirmation
        </p>
      </div>

      {/* Right: Clear Booking CTA */}
      <div className="shrink-0">
        {standalone ? (
          <a
            href={ctaHref}
            target="_top"
            className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-[#234232] text-white text-xs font-medium rounded-md hover:bg-[#1A3326] transition-colors whitespace-nowrap"
          >
            Book Direct
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </a>
        ) : (
          <Link
            to={ctaHref}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-[#234232] text-white text-xs font-medium rounded-md hover:bg-[#1A3326] transition-colors whitespace-nowrap"
          >
            Book Direct
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </Link>
        )}
      </div>
    </div>
  );
}

/**
 * Renders the exact 728x90 banner at 1:1 on desktop and scales it proportionally
 * on narrow mobile screens so zero horizontal page overflow occurs.
 */
export function VanoraBannerResponsivePreview({
  destination = 'all',
  standalone = false,
}: VanoraBanner728x90Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const update = () => {
      const availableWidth = el.clientWidth;
      if (availableWidth > 0 && availableWidth < 728) {
        setScale(availableWidth / 728);
      } else {
        setScale(1);
      }
    };

    update();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const scaledHeight = Math.round(90 * scale);

  return (
    <div ref={containerRef} className="w-full overflow-hidden flex justify-center">
      <div
        style={{
          width: scale < 1 ? `${Math.round(728 * scale)}px` : '728px',
          height: `${scaledHeight}px`,
        }}
        className="relative shrink-0"
      >
        <div
          style={{
            transform: scale < 1 ? `scale(${scale})` : undefined,
            transformOrigin: 'top left',
          }}
          className="w-[728px] h-[90px]"
        >
          <VanoraBanner728x90 destination={destination} standalone={standalone} />
        </div>
      </div>
    </div>
  );
}

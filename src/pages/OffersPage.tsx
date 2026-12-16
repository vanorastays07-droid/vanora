import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { VanoraBannerResponsivePreview } from '../components/VanoraBanner728x90';
import { useCatalog } from '../context/CatalogContext';

export function OffersPage() {
  const { settings } = useCatalog();

  useEffect(() => {
    document.title = 'Special Offers & Direct Booking Privileges – Vanora Stays';
  }, []);

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-16 space-y-12">
      <div className="max-w-2xl">
        <p className="text-xs font-medium text-[#525B54] mb-2">Direct Booking Benefits</p>
        <h1 className="font-serif-display text-4xl sm:text-5xl text-[#1D231F] mb-4">
          Special Offers
        </h1>
        <p className="text-base text-[#525B54] leading-relaxed">
          Reserve Dehradun or Gurgaon residences directly on stayvanora.com for transparent tariffs, pre-booking token flexibility, and full-payment savings without third-party platform fees.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
        <div className="bg-white border border-[#234232]/30 rounded-xl p-8 flex flex-col justify-between">
          <div>
            <p className="text-xs font-medium text-[#234232] mb-2">Full Payment Offer</p>
            <h2 className="font-serif-display text-3xl text-[#1D231F] mb-3">
              Flat ₹{settings.fullPaymentDiscount.toLocaleString('en-IN')} Off Per Reservation
            </h2>
            <p className="text-sm text-[#525B54] leading-relaxed mb-6">
              Guests completing full accommodation payment upfront automatically receive a flat ₹{settings.fullPaymentDiscount.toLocaleString('en-IN')} reduction on their reservation total.
            </p>
            <div className="bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg p-4 text-xs text-[#1D231F] space-y-1.5 tabular-nums mb-6">
              <p>Direct Discount Applied: -₹{settings.fullPaymentDiscount.toLocaleString('en-IN')}</p>
              <p>Applicable across both Dehradun and Gurgaon properties</p>
              <p className="font-semibold pt-1 border-t border-[#E2DDD3]">
                Eligible for scheduled cancellation refunds per Vanora Stays policy
              </p>
            </div>
          </div>
          <Link
            to="/book"
            className="block text-center py-3 bg-[#234232] text-white text-sm font-medium rounded-lg hover:bg-[#1A3326]"
          >
            Claim Full-Payment Discount
          </Link>
        </div>

        <div className="bg-white border border-[#E2DDD3] rounded-xl p-8 flex flex-col justify-between">
          <div>
            <p className="text-xs font-medium text-[#8C6D46] mb-2">Flexible Date Lock</p>
            <h2 className="font-serif-display text-3xl text-[#1D231F] mb-3">
              Pre-Book for ₹{settings.preBookingTokenAmount.toLocaleString('en-IN')}
            </h2>
            <p className="text-sm text-[#525B54] leading-relaxed mb-6">
              Hold your preferred stay dates online with a ₹{settings.preBookingTokenAmount.toLocaleString('en-IN')} token adjusted against your final stay cost. Settle the remaining balance directly at check-in.
            </p>
            <div className="bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg p-4 text-xs text-[#1D231F] space-y-1.5 tabular-nums mb-6">
              <p>Pre-Booking Token: ₹{settings.preBookingTokenAmount.toLocaleString('en-IN')}</p>
              <p>Adjusted 100% toward final accommodation total</p>
              <p className="font-semibold pt-1 border-t border-[#E2DDD3]">
                Remaining balance payable prior to or at check-in
              </p>
            </div>
          </div>
          <Link
            to="/book"
            className="block text-center py-3 border border-[#E2DDD3] text-[#1D231F] text-sm font-medium rounded-lg hover:bg-[#EFECE6]"
          >
            Reserve with ₹{settings.preBookingTokenAmount.toLocaleString('en-IN')} Token
          </Link>
        </div>
      </div>

      {/* 728x90 Brand Banner Version */}
      <div className="bg-white border border-[#E2DDD3] rounded-xl p-6 sm:p-8 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-[#8C6D46] mb-1">Promotional Leaderboard</p>
            <h2 className="font-serif-display text-2xl text-[#1D231F]">728 × 90 Vanora Stays Banner</h2>
          </div>
          <Link
            to="/banner"
            className="px-4 py-2 border border-[#E2DDD3] rounded-lg text-xs font-medium text-[#1D231F] hover:bg-[#EFECE6] whitespace-nowrap"
          >
            Open Banner & Embed Options
          </Link>
        </div>
        <div className="bg-[#EFECE6]/60 border border-[#E2DDD3] rounded-lg p-3 sm:p-5">
          <VanoraBannerResponsivePreview />
        </div>
      </div>
    </div>
  );
}

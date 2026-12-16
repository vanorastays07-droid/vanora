import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { SafeImage } from '../components/SafeImage';
import { useCatalog } from '../context/CatalogContext';
import { GENERATED_IMAGES } from '../lib/catalog';

export function ExperiencesPage() {
  const { addons } = useCatalog();
  const availableAddons = addons.filter((a) => a.isAvailable);

  useEffect(() => {
    document.title = 'Add-on Experiences – Vanora Stays';
  }, []);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-16">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center mb-14">
        <div className="lg:col-span-6">
          <p className="text-xs font-medium text-[#525B54] mb-2">Guest Concierge & Celebrations</p>
          <h1 className="font-serif-display text-4xl sm:text-5xl text-[#1D231F] mb-4">
            Curated Add-on Experiences
          </h1>
          <p className="text-base text-[#525B54] leading-relaxed mb-6">
            Personalize your stay in Dehradun or Gurgaon with acoustic live music, milestone decorations, private chef meals, courtyard bonfires, cabs, airport and ISBT transfers, or custom arrangements.
          </p>
          <Link
            to="/book"
            className="inline-flex px-6 py-3 bg-[#234232] text-white text-sm font-medium rounded-lg hover:bg-[#1A3326]"
          >
            Select Add-ons During Booking
          </Link>
        </div>
        <div className="lg:col-span-6">
          <div className="aspect-[4/3] rounded-xl overflow-hidden border border-[#E2DDD3] bg-[#EFECE6]">
            <SafeImage
              src={GENERATED_IMAGES.dehradunBonfire}
              alt="Vanora Stays courtyard evening bonfire gathering"
              className="w-full h-full object-cover"
            />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {availableAddons.map((addon) => (
          <article key={addon.id} className="bg-white border border-[#E2DDD3] rounded-xl overflow-hidden flex flex-col justify-between">
            <div>
              {addon.imageUrl && (
                <div className="aspect-[16/9] bg-[#EFECE6] border-b border-[#E2DDD3]">
                  <SafeImage
                    src={addon.imageUrl}
                    alt={addon.name}
                    className="w-full h-full object-cover"
                  />
                </div>
              )}
              <div className="p-6">
                <div className="flex items-center justify-between gap-2 text-xs text-[#525B54] mb-2">
                  <span>{addon.category}</span>
                  <span>{addon.requiresApproval ? 'Owner Confirmation' : 'Instant Selection'}</span>
                </div>
                <h2 className="font-serif-display text-2xl text-[#1D231F] mb-2">{addon.name}</h2>
                <p className="text-sm text-[#525B54] leading-relaxed mb-4">{addon.description}</p>
                {addon.bookingRequirements && (
                  <p className="text-xs text-[#525B54] bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg p-3 mb-3">
                    <strong className="text-[#1D231F]">Requirements: </strong>
                    {addon.bookingRequirements}
                  </p>
                )}
                {addon.guestInstructions && (
                  <p className="text-xs text-[#525B54]">{addon.guestInstructions}</p>
                )}
              </div>
            </div>
            <div className="px-6 py-4 border-t border-[#E2DDD3] flex items-center justify-between">
              <div className="tabular-nums">
                {addon.price > 0 ? (
                  <>
                    <span className="text-lg font-semibold text-[#1D231F]">₹{addon.price.toLocaleString('en-IN')}</span>
                    <span className="text-xs text-[#525B54]">
                      {' '}
                      / {addon.pricingUnit.replace('per_', '')}
                    </span>
                  </>
                ) : (
                  <span className="text-xs font-medium text-[#8C6D46]">Rate confirmed by owner</span>
                )}
              </div>
              <Link to="/book" className="text-xs font-medium text-[#234232] hover:underline">
                Include in Stay
              </Link>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}

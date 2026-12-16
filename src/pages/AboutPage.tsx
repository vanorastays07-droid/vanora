import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { SafeImage } from '../components/SafeImage';
import { GENERATED_IMAGES } from '../lib/catalog';

export function AboutPage() {
  useEffect(() => {
    document.title = 'About Us – Vanora Stays | Dehradun & Gurgaon';
  }, []);

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-16 space-y-14">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
        <div className="lg:col-span-6">
          <p className="text-xs font-medium text-[#525B54] mb-2">Our Philosophy</p>
          <h1 className="font-serif-display text-4xl sm:text-5xl text-[#1D231F] mb-5">
            Stay Close to Nature.
          </h1>
          <p className="text-base text-[#525B54] leading-relaxed mb-4">
            Vanora Stays is an independent boutique hospitality collection offering private villas and serene retreats across Sahastradhara, Dehradun and Gurgaon, Haryana.
          </p>
          <p className="text-base text-[#525B54] leading-relaxed">
            Every stay is managed directly by our owner team—ensuring personal attention from availability enquiry to arrival, transparent direct tariffs, and thoughtful celebration and dining coordination.
          </p>
        </div>
        <div className="lg:col-span-6">
          <div className="aspect-[4/3] rounded-xl overflow-hidden border border-[#E2DDD3]">
            <SafeImage
              src={GENERATED_IMAGES.dehradunSuite}
              alt="Minimalist sunlit villa lounge at Vanora Stays"
              className="w-full h-full object-cover"
            />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-8 border-t border-[#E2DDD3]">
        <div className="bg-white border border-[#E2DDD3] rounded-xl p-6">
          <h2 className="font-serif-display text-2xl text-[#1D231F] mb-2">Direct Host Care</h2>
          <p className="text-sm text-[#525B54] leading-relaxed">
            Every booking is overseen directly by the Vanora Stays owner—from pre-arrival reminders to private chef, decor, and transport coordination.
          </p>
        </div>
        <div className="bg-white border border-[#E2DDD3] rounded-xl p-6">
          <h2 className="font-serif-display text-2xl text-[#1D231F] mb-2">Two Distinct Settings</h2>
          <p className="text-sm text-[#525B54] leading-relaxed">
            Choose hillside tranquility in Sahastradhara, Dehradun or private garden living in Gurgaon—both designed for families and intimate groups.
          </p>
        </div>
        <div className="bg-white border border-[#E2DDD3] rounded-xl p-6">
          <h2 className="font-serif-display text-2xl text-[#1D231F] mb-2">Independent & Transparent</h2>
          <p className="text-sm text-[#525B54] leading-relaxed">
            Zero marketplace markups. Reserve with a flexible pre-booking token or save flat ₹1,000 when completing full payment directly.
          </p>
        </div>
      </div>

      <div className="text-center pt-4 flex flex-wrap justify-center gap-4">
        <Link
          to="/properties/dehradun"
          className="inline-flex px-6 py-3 bg-[#234232] text-white text-sm font-medium rounded-lg hover:bg-[#1A3326]"
        >
          Explore Dehradun
        </Link>
        <Link
          to="/properties/gurgaon"
          className="inline-flex px-6 py-3 border border-[#E2DDD3] bg-white text-[#1D231F] text-sm font-medium rounded-lg hover:bg-[#EFECE6]"
        >
          Explore Gurgaon
        </Link>
      </div>
    </div>
  );
}

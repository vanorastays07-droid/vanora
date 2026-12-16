import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { MapPin, Users } from 'lucide-react';
import { SafeImage } from '../components/SafeImage';
import { useCatalog } from '../context/CatalogContext';

export function PropertiesPage() {
  const { properties, images, amenities } = useCatalog();
  const [cityFilter, setCityFilter] = useState<'all' | 'Dehradun' | 'Gurgaon'>('all');
  const [minGuests, setMinGuests] = useState<number>(1);
  const [activePhotoByProp, setActivePhotoByProp] = useState<Record<string, string>>({});

  useEffect(() => {
    document.title = 'Explore Properties – Vanora Stays | Dehradun & Gurgaon';
  }, []);

  const filtered = properties
    .filter((p) => p.isActive)
    .filter((p) => {
      if (cityFilter === 'all') return true;
      const city = (p.city || p.location || '').toLowerCase();
      return city.includes(cityFilter.toLowerCase());
    })
    .filter((p) => p.maxGuests >= minGuests);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-16">
      <div className="max-w-2xl mb-10">
        <p className="text-xs font-medium text-[#525B54] mb-2">Vanora Stays Collection</p>
        <h1 className="font-serif-display text-4xl sm:text-5xl text-[#1D231F] mb-4">
          Explore Our Properties
        </h1>
        <p className="text-base text-[#525B54] leading-relaxed">
          Independent private residences in Sahastradhara, Dehradun and Gurgaon. Each stay maintains dedicated availability calendars, house guidelines, and direct booking options.
        </p>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 mb-10 border-b border-[#E2DDD3]">
        <div className="inline-flex items-center gap-1 p-1 bg-[#EFECE6] rounded-lg w-fit">
          {[
            { id: 'all', label: 'All Destinations' },
            { id: 'Dehradun', label: 'Dehradun' },
            { id: 'Gurgaon', label: 'Gurgaon' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setCityFilter(tab.id as 'all' | 'Dehradun' | 'Gurgaon')}
              className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                cityFilter === tab.id
                  ? 'bg-white text-[#1D231F] shadow-sm'
                  : 'text-[#525B54] hover:text-[#1D231F]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3">
          <label htmlFor="guest-filter" className="text-xs font-medium text-[#525B54]">
            Minimum Guests
          </label>
          <select
            id="guest-filter"
            value={minGuests}
            onChange={(e) => setMinGuests(Number(e.target.value))}
            className="h-9 px-3 bg-white border border-[#E2DDD3] rounded-lg text-xs text-[#1D231F] tabular-nums"
          >
            {[1, 2, 4, 6, 8].map((n) => (
              <option key={n} value={n}>
                {n}+ Guests
              </option>
            ))}
          </select>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white border border-[#E2DDD3] rounded-xl p-10 text-center">
          <p className="text-base font-medium text-[#1D231F] mb-2">No properties match your selected filters</p>
          <button
            type="button"
            onClick={() => {
              setCityFilter('all');
              setMinGuests(1);
            }}
            className="mt-2 px-4 py-2 bg-[#234232] text-white text-xs font-medium rounded-lg"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="space-y-8">
          {filtered.map((property) => {
            const propAmenities = amenities.filter((a) => a.propertyId === property.id).slice(0, 4);
            const propImages = images
              .filter((img) => img.propertyId === property.id)
              .sort((a, b) => a.sortOrder - b.sortOrder);
            const activePhotoUrl = activePhotoByProp[property.id] || property.heroImageUrl || propImages[0]?.url;
            const activePhotoAlt =
              propImages.find((img) => img.url === activePhotoUrl)?.caption || property.name;
            return (
              <article
                key={property.id}
                className="bg-white border border-[#E2DDD3] rounded-xl overflow-hidden grid grid-cols-1 lg:grid-cols-12"
              >
                <div className="lg:col-span-5 bg-[#EFECE6]/50 flex flex-col">
                  <div className="aspect-[4/3] w-full bg-[#EFECE6] overflow-hidden">
                    <SafeImage
                      src={activePhotoUrl}
                      alt={activePhotoAlt}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  {propImages.length > 1 && (
                    <div className="p-2.5 bg-[#F7F6F2] border-t border-[#E2DDD3] grid grid-cols-6 gap-1.5">
                      {propImages.slice(0, 6).map((img) => {
                        const selected = activePhotoUrl === img.url;
                        return (
                          <button
                            key={img.id}
                            type="button"
                            onClick={() =>
                              setActivePhotoByProp((prev) => ({ ...prev, [property.id]: img.url }))
                            }
                            aria-label={img.caption || `View ${property.name} photo`}
                            className={`aspect-[4/3] rounded overflow-hidden border transition-opacity ${
                              selected
                                ? 'border-[#234232] ring-1 ring-[#234232]'
                                : 'border-[#E2DDD3] opacity-80 hover:opacity-100'
                            }`}
                          >
                            <SafeImage
                              src={img.url}
                              alt={img.caption || property.name}
                              className="w-full h-full object-cover"
                            />
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
                <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#525B54] mb-2">
                      <span>{property.city || (property.ownershipType === 'owned' ? 'Vanora Residence' : 'Partner Stay')}</span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                        {property.location}
                      </span>
                      {property.configurationPending && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#8C6D46]">Specs confirmed by owner</span>
                        </>
                      )}
                    </div>

                    <h2 className="font-serif-display text-3xl text-[#1D231F] mb-3">
                      <Link to={`/properties/${property.slug}`} className="hover:text-[#234232]">
                        {property.name}
                      </Link>
                    </h2>

                    <p className="text-sm text-[#525B54] leading-relaxed mb-5">
                      {property.description || property.tagline}
                    </p>

                    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[#1D231F] tabular-nums mb-5">
                      <span className="inline-flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5 text-[#525B54]" aria-hidden="true" />
                        Up to {property.maxGuests} Guests
                      </span>
                      {property.bedrooms && property.bedrooms > 0 ? (
                        <span>{property.bedrooms} Bedrooms</span>
                      ) : (
                        <span className="text-[#525B54]">Bedroom config pending owner update</span>
                      )}
                      {property.bathrooms && property.bathrooms > 0 ? (
                        <span>{property.bathrooms} Bathrooms</span>
                      ) : null}
                      <span>Check-in {property.checkInTime || '14:00'}</span>
                    </div>

                    {propAmenities.length > 0 && (
                      <p className="text-xs text-[#525B54]">
                        Highlights: {propAmenities.map((a) => a.name).join(' · ')}
                      </p>
                    )}
                  </div>

                  <div className="mt-6 pt-5 border-t border-[#E2DDD3] flex flex-wrap items-center justify-between gap-4">
                    <div>
                      {property.baseNightlyRate > 0 ? (
                        <>
                          <span className="text-2xl font-semibold text-[#1D231F] tabular-nums">
                            ₹{property.baseNightlyRate.toLocaleString('en-IN')}
                          </span>
                          <span className="text-xs text-[#525B54]"> / night</span>
                        </>
                      ) : (
                        <span className="text-sm font-medium text-[#8C6D46]">
                          Tariff confirmed upon availability enquiry
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      <Link
                        to={`/properties/${property.slug}`}
                        className="px-4 py-2 border border-[#E2DDD3] rounded-lg text-xs font-medium text-[#1D231F] hover:bg-[#EFECE6]"
                      >
                        View Residence
                      </Link>
                      <Link
                        to={`/book?propertyId=${property.id}`}
                        className="px-5 py-2 bg-[#234232] text-white rounded-lg text-xs font-medium hover:bg-[#1A3326]"
                      >
                        Check Availability
                      </Link>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

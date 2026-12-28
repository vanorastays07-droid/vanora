import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Calendar, Check, CheckCircle2, ChevronLeft, ChevronRight, Lock, MapPin, ShieldCheck, Star, Users, X } from 'lucide-react';
import { SafeImage } from '../components/SafeImage';
import { useAuth } from '../context/AuthContext';
import { useCatalog } from '../context/CatalogContext';
import { fetchPropertyAvailability, fetchUserBookings, submitVerifiedGuestReview } from '../lib/firestoreService';
import { calculateAverageRating, isBookingEligibleForReview } from '../lib/reviews';
import type { AvailabilitySlot, BlockedDate, Booking } from '../types/vanora';

interface PropertyDetailPageProps {
  forcedSlug?: string;
}

export function PropertyDetailPage({ forcedSlug }: PropertyDetailPageProps) {
  const { slug: routeSlug } = useParams<{ slug: string }>();
  const slug = forcedSlug || routeSlug;
  const { user, authReady, signInWithGoogle } = useAuth();
  const { properties, images, amenities, addons, pricingRules, settings, reviews, refreshCatalog } = useCatalog();

  const property = properties.find((p) => p.isActive && (p.slug === slug || p.id === slug));
  const [slots, setSlots] = useState<AvailabilitySlot[]>([]);
  const [blockedDates, setBlockedDates] = useState<BlockedDate[]>([]);
  const [monthOffset, setMonthOffset] = useState(0);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);

  const [userBookings, setUserBookings] = useState<Booking[]>([]);
  const [selectedBookingId, setSelectedBookingId] = useState('');
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewError, setReviewError] = useState('');
  const [reviewSuccess, setReviewSuccess] = useState('');

  useEffect(() => {
    if (property) {
      document.title = `${property.name} – Vanora Stays`;
      fetchPropertyAvailability(property.id)
        .then((res) => {
          setSlots(res.slots);
          setBlockedDates(res.blockedDates);
        })
        .catch(() => {});
    }
  }, [property]);

  useEffect(() => {
    if (!authReady || !user) {
      setUserBookings([]);
      return;
    }
    fetchUserBookings()
      .then((res) => setUserBookings(res.bookings))
      .catch(() => {});
  }, [authReady, user]);

  const viewDate = useMemo(() => {
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() + monthOffset);
    return d;
  }, [monthOffset]);

  const monthCells = useMemo(() => {
    const year = viewDate.getFullYear();
    const month = viewDate.getMonth();
    const firstWeekday = new Date(Date.UTC(year, month, 1)).getUTCDay();
    const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    const cells: ({ iso: string; day: number } | null)[] = [];
    for (let i = 0; i < firstWeekday; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({ iso, day: d });
    }
    return cells;
  }, [viewDate]);

  if (!property) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-20 text-center">
        <h1 className="font-serif-display text-3xl text-[#1D231F] mb-3">Property Not Found</h1>
        <p className="text-sm text-[#525B54] mb-6">
          The requested residence could not be located in our current portfolio.
        </p>
        <Link to="/properties" className="px-5 py-2.5 bg-[#234232] text-white text-sm rounded-lg">
          Explore Properties
        </Link>
      </div>
    );
  }

  const propImages = images
    .filter((img) => img.propertyId === property.id)
    .sort((a, b) => a.sortOrder - b.sortOrder);
  const propAmenities = amenities.filter((a) => a.propertyId === property.id);
  const propAddons = addons.filter(
    (a) => a.isAvailable && (!a.propertyIds || a.propertyIds.length === 0 || a.propertyIds.includes(property.id))
  );
  const propRules = pricingRules.filter((r) => r.propertyId === property.id && r.isActive);
  const propReviews = reviews.filter((r) => r.propertyId === property.id && r.isPublished);
  const ratingSummary = calculateAverageRating(reviews, property.id);

  const eligibleBookings = userBookings.filter(
    (b) =>
      b.propertyId === property.id &&
      isBookingEligibleForReview(b) &&
      !reviews.some((r) => r.bookingId === b.id || r.id === `rev-${b.id}`)
  );

  const activeEligibleBooking =
    eligibleBookings.find((b) => b.id === selectedBookingId) || eligibleBookings[0] || null;

  async function handleReviewSubmit(e: FormEvent) {
    e.preventDefault();
    setReviewError('');
    setReviewSuccess('');
    if (!activeEligibleBooking) {
      setReviewError('An eligible confirmed and paid stay is required to submit a review.');
      return;
    }
    setReviewBusy(true);
    try {
      await submitVerifiedGuestReview({
        booking: activeEligibleBooking,
        rating: reviewRating,
        comment: reviewComment,
      });
      setReviewComment('');
      setReviewRating(5);
      setReviewSuccess('Thank you! Your verified stay review has been published.');
      await refreshCatalog();
    } catch (err) {
      setReviewError(err instanceof Error ? err.message : 'Unable to submit verified review.');
    } finally {
      setReviewBusy(false);
    }
  }

  function getDateStatus(iso: string): string {
    const todayIso = new Date().toISOString().slice(0, 10);
    if (iso < todayIso) return 'past';
    const slot = slots.find((s) => s.date === iso);
    if (slot && slot.status !== 'available') {
      if (slot.status === 'pending' && slot.holdExpiresAt && slot.holdExpiresAt < Date.now()) {
        return 'available';
      }
      return slot.status;
    }
    if (blockedDates.some((b) => iso >= b.startDate && iso < b.endDate)) {
      return 'blocked';
    }
    return 'available';
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 lg:py-14">
      <Link
        to="/properties"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-[#525B54] hover:text-[#1D231F] mb-6"
      >
        <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
        Back to Properties
      </Link>

      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-8">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#525B54] mb-2">
            <span>{property.city || 'Vanora Stays'}</span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
              {property.location}
            </span>
            {property.configurationPending && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-[#8C6D46]">Details editable by owner</span>
              </>
            )}
          </div>
          <h1 className="font-serif-display text-4xl sm:text-5xl text-[#1D231F]">{property.name}</h1>
          {ratingSummary.average !== null && (
            <div className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-[#1D231F] tabular-nums">
              <Star className="w-3.5 h-3.5 fill-[#8C6D46] text-[#8C6D46]" aria-hidden="true" />
              <span>{ratingSummary.average.toFixed(1)}</span>
              <span className="text-[#525B54]">
                ({ratingSummary.count} verified {ratingSummary.count === 1 ? 'review' : 'reviews'})
              </span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <Link
            to={`/book?propertyId=${property.id}`}
            className="px-6 py-2.5 bg-[#234232] text-white rounded-lg text-sm font-medium hover:bg-[#1A3326] transition-colors whitespace-nowrap"
          >
            Check Availability & Book
          </Link>
        </div>
      </div>

      {/* Gallery */}
      <div className="space-y-4 mb-12">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
          <button
            type="button"
            onClick={() => propImages.length > 0 && setLightboxIdx(0)}
            className="md:col-span-8 aspect-[16/10] rounded-xl overflow-hidden border border-[#E2DDD3] bg-[#EFECE6] text-left cursor-pointer group"
          >
            <SafeImage
              src={propImages[0]?.url || property.heroImageUrl}
              alt={propImages[0]?.caption || property.name}
              className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
            />
          </button>
          <div className="md:col-span-4 grid grid-cols-2 md:grid-cols-1 gap-4">
            {[propImages[1], propImages[2]].map((img, i) => (
              <button
                type="button"
                key={img?.id || i}
                onClick={() => img && setLightboxIdx(i + 1)}
                className="aspect-[4/3] md:aspect-auto md:h-full rounded-xl overflow-hidden border border-[#E2DDD3] bg-[#EFECE6] text-left cursor-pointer group"
              >
                <SafeImage
                  src={img?.url || property.heroImageUrl}
                  alt={img?.caption || `${property.name} view ${i + 2}`}
                  className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                />
              </button>
            ))}
          </div>
        </div>

        {propImages.length > 3 && (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
            {propImages.slice(3).map((img, idx) => (
              <button
                type="button"
                key={img.id}
                onClick={() => setLightboxIdx(idx + 3)}
                className="group bg-white border border-[#E2DDD3] rounded-xl overflow-hidden text-left cursor-pointer"
              >
                <div className="aspect-[4/3] bg-[#EFECE6] overflow-hidden">
                  <SafeImage
                    src={img.url}
                    alt={img.caption || `${property.name} photo ${idx + 4}`}
                    className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                  />
                </div>
                {img.caption && (
                  <p className="px-3 py-2 text-[11px] text-[#525B54] truncate">{img.caption}</p>
                )}
              </button>
            ))}
          </div>
        )}
      </div>

      {lightboxIdx !== null && propImages[lightboxIdx] && (
        <div
          className="fixed inset-0 z-50 bg-[#1D231F]/90 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Property gallery viewer"
        >
          <button
            type="button"
            onClick={() => setLightboxIdx(null)}
            aria-label="Close gallery"
            className="absolute top-4 right-4 p-2 rounded-lg bg-white/10 text-white hover:bg-white/20"
          >
            <X className="w-5 h-5" />
          </button>

          {propImages.length > 1 && (
            <button
              type="button"
              onClick={() => setLightboxIdx((lightboxIdx - 1 + propImages.length) % propImages.length)}
              aria-label="Previous photo"
              className="p-2.5 rounded-lg bg-white/10 text-white hover:bg-white/20 mr-3 shrink-0"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
          )}

          <div className="max-w-4xl w-full bg-[#1D231F] rounded-xl overflow-hidden border border-white/15">
            <div className="aspect-[16/10] bg-black flex items-center justify-center">
              <img
                src={propImages[lightboxIdx].url}
                alt={propImages[lightboxIdx].caption || property.name}
                className="max-h-[75vh] w-full object-contain"
              />
            </div>
            <div className="px-4 py-3 flex items-center justify-between gap-4 text-xs text-white/85">
              <span>{propImages[lightboxIdx].caption || property.name}</span>
              <span className="tabular-nums shrink-0">
                {lightboxIdx + 1} / {propImages.length}
              </span>
            </div>
          </div>

          {propImages.length > 1 && (
            <button
              type="button"
              onClick={() => setLightboxIdx((lightboxIdx + 1) % propImages.length)}
              aria-label="Next photo"
              className="p-2.5 rounded-lg bg-white/10 text-white hover:bg-white/20 ml-3 shrink-0"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          )}
        </div>
      )}

      {/* Details & Booking Sidebar */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
        <div className="lg:col-span-8 space-y-10">
          <section className="pb-8 border-b border-[#E2DDD3]">
            <div className="flex flex-wrap items-center gap-6 text-sm text-[#1D231F] tabular-nums mb-5">
              <span className="inline-flex items-center gap-1.5">
                <Users className="w-4 h-4 text-[#525B54]" aria-hidden="true" />
                Up to {property.maxGuests} Guests
              </span>
              {property.bedrooms && property.bedrooms > 0 ? (
                <span>{property.bedrooms} Bedrooms</span>
              ) : (
                <span className="text-[#8C6D46]">Bedrooms: Pending Owner Update</span>
              )}
              {property.bathrooms && property.bathrooms > 0 ? (
                <span>{property.bathrooms} Bathrooms</span>
              ) : (
                <span className="text-[#8C6D46]">Bathrooms: Pending Owner Update</span>
              )}
              <span>Check-in {property.checkInTime || '14:00'}</span>
              <span>Check-out {property.checkOutTime || '11:00'}</span>
            </div>
            <p className="text-base text-[#525B54] leading-relaxed mb-4">{property.description}</p>
            {property.roomDetails && (
              <p className="text-sm text-[#1D231F] leading-relaxed bg-[#EFECE6]/70 border border-[#E2DDD3] rounded-lg p-4">
                <span className="font-medium">Room & Layout Details: </span>
                {property.roomDetails}
              </p>
            )}
            {property.facilities && property.facilities.length > 0 && (
              <div className="mt-4">
                <p className="text-xs font-medium text-[#525B54] mb-2">Facilities</p>
                <p className="text-sm text-[#1D231F]">{property.facilities.join(' · ')}</p>
              </div>
            )}
            <div className="mt-4 p-4 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg flex items-start gap-3 text-xs text-[#525B54]">
              <Lock className="w-4 h-4 text-[#234232] mt-0.5 shrink-0" aria-hidden="true" />
              <div>
                <p className="font-medium text-[#1D231F]">
                  Location Privacy · General Area: {property.location}
                </p>
                <p className="mt-0.5 leading-relaxed">
                  Exact street address, gate access PIN, and arrival directions stay private and unlock only after 100% full payment verification.
                </p>
              </div>
            </div>
          </section>

          {/* Amenities */}
          <section className="pb-8 border-b border-[#E2DDD3]">
            <h2 className="font-serif-display text-2xl text-[#1D231F] mb-5">Amenities</h2>
            {propAmenities.length === 0 ? (
              <p className="text-sm text-[#525B54]">Amenities list can be configured by the owner in Admin Panel.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {propAmenities.map((a) => (
                  <div key={a.id} className="flex items-start gap-3 p-4 bg-white border border-[#E2DDD3] rounded-lg">
                    <Check className="w-4 h-4 text-[#234232] mt-0.5 shrink-0" aria-hidden="true" />
                    <div>
                      <p className="text-sm font-medium text-[#1D231F]">{a.name}</p>
                      <p className="text-xs text-[#525B54]">{a.category}</p>
                      {a.description && <p className="text-xs text-[#525B54] mt-1">{a.description}</p>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Full Month Availability Calendar */}
          <section className="pb-8 border-b border-[#E2DDD3]">
            <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
              <div>
                <h2 className="font-serif-display text-2xl text-[#1D231F]">Availability Calendar</h2>
                <p className="text-xs text-[#525B54] inline-flex items-center gap-1 mt-1">
                  <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                  Live synchronization with Vanora Stays owner calendar
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setMonthOffset((m) => Math.max(0, m - 1))}
                  disabled={monthOffset === 0}
                  className="p-2 border border-[#E2DDD3] rounded-lg hover:bg-[#EFECE6] disabled:opacity-40"
                  aria-label="Previous month"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="text-sm font-medium text-[#1D231F] min-w-[130px] text-center">
                  {viewDate.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}
                </span>
                <button
                  type="button"
                  onClick={() => setMonthOffset((m) => Math.min(11, m + 1))}
                  className="p-2 border border-[#E2DDD3] rounded-lg hover:bg-[#EFECE6]"
                  aria-label="Next month"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-medium text-[#525B54] mb-1.5">
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                <div key={d} className="py-1">{d}</div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1.5">
              {monthCells.map((cell, idx) => {
                if (!cell) return <div key={`empty-${idx}`} className="h-14" />;
                const st = getDateStatus(cell.iso);
                const cls =
                  st === 'available'
                    ? 'bg-white border-[#E2DDD3] text-[#1D231F]'
                    : st === 'past'
                    ? 'bg-[#F7F6F2] border-[#E2DDD3]/60 text-[#525B54]/60'
                    : st === 'pending'
                    ? 'bg-[#EFECE6] border-[#8C6D46]/40 text-[#8C6D46]'
                    : 'bg-[#1D231F]/10 border-[#E2DDD3] text-[#525B54]';
                const label =
                  st === 'available'
                    ? 'Open'
                    : st === 'past'
                    ? 'Past'
                    : st === 'pending'
                    ? 'Hold'
                    : st === 'maintenance'
                    ? 'Maint.'
                    : 'Booked';
                return (
                  <div
                    key={cell.iso}
                    className={`h-14 p-1.5 rounded-lg border flex flex-col justify-between text-left tabular-nums ${cls}`}
                  >
                    <span className="text-xs font-medium">{cell.day}</span>
                    <span className="text-[10px]">{label}</span>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Add-on Experiences for Property */}
          <section className="pb-8 border-b border-[#E2DDD3]">
            <h2 className="font-serif-display text-2xl text-[#1D231F] mb-4">Available Add-on Services</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {propAddons.map((addon) => (
                <div key={addon.id} className="p-4 bg-white border border-[#E2DDD3] rounded-lg flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-[#1D231F]">{addon.name}</p>
                    <p className="text-xs text-[#525B54] mt-0.5">{addon.description}</p>
                    <p className="text-[11px] text-[#8C6D46] mt-1.5">
                      {addon.requiresApproval ? 'Subject to owner confirmation' : 'Instant selection'}
                    </p>
                  </div>
                  <span className="text-xs font-semibold text-[#1D231F] tabular-nums whitespace-nowrap">
                    {addon.price > 0 ? `₹${addon.price.toLocaleString('en-IN')}` : 'Owner confirms rate'}
                  </span>
                </div>
              ))}
            </div>
          </section>

          {/* House Rules */}
          <section className="pb-8 border-b border-[#E2DDD3]">
            <h2 className="font-serif-display text-2xl text-[#1D231F] mb-4">House Rules</h2>
            <ul className="space-y-2.5 text-sm text-[#525B54]">
              {(property.houseRules || []).map((rule, idx) => (
                <li key={idx} className="flex items-start gap-2.5">
                  <ShieldCheck className="w-4 h-4 text-[#234232] mt-0.5 shrink-0" aria-hidden="true" />
                  <span>{rule}</span>
                </li>
              ))}
            </ul>
          </section>

          {/* Verified Guest Reviews */}
          <section className="space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h2 className="font-serif-display text-2xl text-[#1D231F]">Verified Guest Reviews</h2>
                <p className="text-xs text-[#525B54] mt-1">
                  Only verified guests with a confirmed and paid stay can submit a review.
                </p>
              </div>
              {ratingSummary.average !== null ? (
                <div className="px-4 py-2 bg-white border border-[#E2DDD3] rounded-lg flex items-center gap-2 text-sm tabular-nums">
                  <Star className="w-4 h-4 fill-[#8C6D46] text-[#8C6D46]" aria-hidden="true" />
                  <strong className="text-[#1D231F]">{ratingSummary.average.toFixed(1)} / 5</strong>
                  <span className="text-xs text-[#525B54]">
                    ({ratingSummary.count} {ratingSummary.count === 1 ? 'review' : 'reviews'})
                  </span>
                </div>
              ) : (
                <span className="text-xs text-[#525B54]">No verified reviews yet</span>
              )}
            </div>

            {user && activeEligibleBooking ? (
              <form
                onSubmit={handleReviewSubmit}
                className="bg-white border border-[#234232]/30 rounded-xl p-5 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-medium text-[#234232]">
                    Verified Stay Detected · {activeEligibleBooking.bookingCode} ({activeEligibleBooking.checkIn} to{' '}
                    {activeEligibleBooking.checkOut})
                  </p>
                  {eligibleBookings.length > 1 && (
                    <select
                      value={activeEligibleBooking.id}
                      onChange={(e) => setSelectedBookingId(e.target.value)}
                      className="h-8 px-2 text-xs bg-[#F7F6F2] border border-[#E2DDD3] rounded-md"
                    >
                      {eligibleBookings.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.bookingCode} ({b.checkIn})
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <div>
                  <p className="text-xs font-medium text-[#525B54] mb-1.5">Your Rating *</p>
                  <div className="flex items-center gap-1.5">
                    {[1, 2, 3, 4, 5].map((starValue) => (
                      <button
                        key={starValue}
                        type="button"
                        onClick={() => setReviewRating(starValue)}
                        aria-label={`Rate ${starValue} out of 5 stars`}
                        className="p-1.5 rounded-md border border-[#E2DDD3] bg-[#F7F6F2] hover:bg-[#EFECE6]"
                      >
                        <Star
                          className={`w-4 h-4 ${
                            starValue <= reviewRating ? 'fill-[#8C6D46] text-[#8C6D46]' : 'text-[#525B54]/40'
                          }`}
                          aria-hidden="true"
                        />
                      </button>
                    ))}
                    <span className="ml-2 text-xs font-medium text-[#1D231F] tabular-nums">
                      {reviewRating} / 5
                    </span>
                  </div>
                </div>

                <div>
                  <label htmlFor="prop-review-comment" className="block text-xs font-medium text-[#525B54] mb-1.5">
                    Share Your Experience *
                  </label>
                  <textarea
                    id="prop-review-comment"
                    rows={3}
                    value={reviewComment}
                    onChange={(e) => setReviewComment(e.target.value)}
                    placeholder="How was your stay, cleanliness, hospitality, and surroundings?"
                    className="w-full p-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg text-sm"
                  />
                </div>

                {reviewError && <p className="text-xs text-red-700 font-medium">{reviewError}</p>}
                {reviewSuccess && (
                  <div className="p-3 bg-[#EFECE6] border border-[#234232]/30 rounded-lg text-xs text-[#234232] flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{reviewSuccess}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={reviewBusy}
                  className="px-5 py-2.5 bg-[#234232] text-white text-xs font-medium rounded-lg hover:bg-[#1A3326] disabled:opacity-50"
                >
                  {reviewBusy ? 'Publishing Review...' : 'Post Verified Review'}
                </button>
              </form>
            ) : (
              <div className="p-4 bg-[#EFECE6]/70 border border-[#E2DDD3] rounded-xl flex flex-wrap items-center justify-between gap-3 text-xs text-[#525B54]">
                <span>
                  {user
                    ? 'Reviews are enabled automatically once you have a confirmed paid booking for this residence.'
                    : 'Sign in with the Google account used for your confirmed paid stay to leave a verified review.'}
                </span>
                {!user && (
                  <button
                    type="button"
                    onClick={() => signInWithGoogle()}
                    className="px-3.5 py-1.5 bg-white border border-[#E2DDD3] text-[#1D231F] font-medium rounded-lg hover:bg-[#F7F6F2]"
                  >
                    Sign In
                  </button>
                )}
              </div>
            )}

            {propReviews.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {propReviews.map((rev) => (
                  <div key={rev.id} className="bg-white border border-[#E2DDD3] rounded-xl p-5 space-y-2.5">
                    <div className="flex items-center justify-between text-xs tabular-nums">
                      <div className="inline-flex items-center gap-1 text-[#8C6D46] font-semibold">
                        <Star className="w-3.5 h-3.5 fill-[#8C6D46] text-[#8C6D46]" aria-hidden="true" />
                        <span>{rev.rating} / 5</span>
                      </div>
                      <span className="text-[11px] text-[#234232] font-medium">
                        Verified Guest{rev.stayDate ? ` · ${rev.stayDate}` : ''}
                      </span>
                    </div>
                    <p className="text-sm text-[#1D231F] leading-relaxed">“{rev.comment}”</p>
                    <p className="text-xs font-medium text-[#525B54]">— {rev.guestName}</p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Sticky Reservation Box */}
        <aside className="lg:col-span-4">
          <div className="sticky top-24 bg-white border border-[#E2DDD3] rounded-xl p-6 space-y-5">
            <div>
              <p className="text-xs text-[#525B54] mb-1">Standard Nightly Tariff</p>
              {property.baseNightlyRate > 0 ? (
                <div className="flex items-baseline gap-2">
                  <span className="text-3xl font-semibold text-[#1D231F] tabular-nums">
                    ₹{property.baseNightlyRate.toLocaleString('en-IN')}
                  </span>
                  <span className="text-sm text-[#525B54]">/ night</span>
                </div>
              ) : (
                <p className="text-base font-medium text-[#8C6D46]">
                  Tariff confirmed by owner upon enquiry
                </p>
              )}
              {property.weekendNightlyRate && property.weekendNightlyRate > 0 && property.weekendNightlyRate !== property.baseNightlyRate ? (
                <p className="text-xs text-[#525B54] tabular-nums mt-1">
                  Weekend Rate: ₹{property.weekendNightlyRate.toLocaleString('en-IN')} / night
                </p>
              ) : null}
            </div>

            {propRules.length > 0 && (
              <div className="pt-4 border-t border-[#E2DDD3] space-y-1.5">
                <p className="text-xs font-medium text-[#1D231F]">Seasonal Pricing Rules</p>
                {propRules.map((rule) => (
                  <div key={rule.id} className="flex justify-between text-xs text-[#525B54] tabular-nums">
                    <span>{rule.label} ({rule.startDate} to {rule.endDate})</span>
                    <span>₹{rule.nightlyRate.toLocaleString('en-IN')}</span>
                  </div>
                ))}
              </div>
            )}

            <div className="pt-4 border-t border-[#E2DDD3] space-y-2 text-xs text-[#525B54] tabular-nums">
              <p>
                <strong className="text-[#1D231F]">Pre-Booking:</strong> Reserve dates with ₹{settings.preBookingTokenAmount.toLocaleString('en-IN')} token.
              </p>
              <p>
                <strong className="text-[#1D231F]">Full Payment:</strong> Flat ₹{settings.fullPaymentDiscount.toLocaleString('en-IN')} instant discount per booking.
              </p>
              <p className="pt-1 text-[11px]">
                Exact villa address & arrival directions unlock automatically after full payment approval.
              </p>
            </div>

            <Link
              to={`/book?propertyId=${property.id}`}
              className="block w-full text-center py-3 bg-[#234232] text-white text-sm font-medium rounded-lg hover:bg-[#1A3326] transition-colors"
            >
              Check Dates & Request Stay
            </Link>
          </div>
        </aside>
      </div>
    </div>
  );
}

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Calendar, Check, CheckCircle2, MapPin, MessageCircle, Sparkles, Star, Users } from 'lucide-react';
import { SafeImage } from '../components/SafeImage';
import { useAuth } from '../context/AuthContext';
import { useCatalog } from '../context/CatalogContext';
import { GENERATED_IMAGES } from '../lib/catalog';
import { submitEnquiry } from '../lib/firestoreService';
import { calculateAverageRating } from '../lib/reviews';

export function HomePage() {
  const navigate = useNavigate();
  const { user, signInWithGoogle } = useAuth();
  const { properties, amenities, addons, settings, reviews } = useCatalog();
  const activeProperties = properties.filter((p) => p.isActive);

  // Property Selector & Enquiry Form State
  const [destination, setDestination] = useState<'Dehradun' | 'Gurgaon'>('Dehradun');
  const [checkIn, setCheckIn] = useState('');
  const [checkOut, setCheckOut] = useState('');
  const [totalGuests, setTotalGuests] = useState(2);
  const [adults, setAdults] = useState(2);
  const [children, setChildren] = useState(0);
  const [totalGuestsInput, setTotalGuestsInput] = useState('2');
  const [adultsInput, setAdultsInput] = useState('2');
  const [childrenInput, setChildrenInput] = useState('0');
  const [fullName, setFullName] = useState(user?.displayName || '');
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState(user?.email || '');
  const [specialRequests, setSpecialRequests] = useState('');

  const [enquiryBusy, setEnquiryBusy] = useState(false);
  const [enquirySuccess, setEnquirySuccess] = useState('');
  const [enquiryError, setEnquiryError] = useState('');
  const [whatsappFallbackText, setWhatsappFallbackText] = useState('');

  useEffect(() => {
    document.title = 'Vanora Stays – Stay Close to Nature | Dehradun & Gurgaon';
  }, []);

  useEffect(() => {
    if (user) {
      if (!fullName && user.displayName) setFullName(user.displayName);
      if (!email && user.email) setEmail(user.email);
    }
  }, [user, fullName, email]);

  const selectedProperty = useMemo(() => {
    return (
      activeProperties.find((p) =>
        (p.city || p.location || p.name).toLowerCase().includes(destination.toLowerCase())
      ) || activeProperties[0]
    );
  }, [activeProperties, destination]);

  function handleAdultsChange(raw: string) {
    const digits = raw.replace(/[^\d]/g, '');
    setAdultsInput(digits);
    if (digits === '') return;
    const nextAdults = Math.max(1, Math.min(40, parseInt(digits, 10) || 1));
    setAdults(nextAdults);
    const nextTotal = nextAdults + children;
    setTotalGuests(nextTotal);
    setTotalGuestsInput(String(nextTotal));
  }

  function handleAdultsBlur() {
    const nextAdults = Math.max(1, Math.min(40, parseInt(adultsInput, 10) || 1));
    setAdults(nextAdults);
    setAdultsInput(String(nextAdults));
    const nextTotal = nextAdults + children;
    setTotalGuests(nextTotal);
    setTotalGuestsInput(String(nextTotal));
  }

  function handleChildrenChange(raw: string) {
    const digits = raw.replace(/[^\d]/g, '');
    setChildrenInput(digits);
    if (digits === '') return;
    const nextChildren = Math.max(0, Math.min(39, parseInt(digits, 10) || 0));
    setChildren(nextChildren);
    const nextTotal = adults + nextChildren;
    setTotalGuests(nextTotal);
    setTotalGuestsInput(String(nextTotal));
  }

  function handleChildrenBlur() {
    const nextChildren = Math.max(0, Math.min(39, parseInt(childrenInput, 10) || 0));
    setChildren(nextChildren);
    setChildrenInput(String(nextChildren));
    const nextTotal = adults + nextChildren;
    setTotalGuests(nextTotal);
    setTotalGuestsInput(String(nextTotal));
  }

  function handleTotalGuestsChange(raw: string) {
    const digits = raw.replace(/[^\d]/g, '');
    setTotalGuestsInput(digits);
    if (digits === '') return;
    const nextTotal = Math.max(1, Math.min(40, parseInt(digits, 10) || 1));
    setTotalGuests(nextTotal);
    if (adults + children !== nextTotal) {
      const nextAdults = Math.max(1, Math.min(adults, nextTotal));
      const nextChildren = Math.max(0, nextTotal - nextAdults);
      setAdults(nextAdults);
      setAdultsInput(String(nextAdults));
      setChildren(nextChildren);
      setChildrenInput(String(nextChildren));
    }
  }

  function handleTotalGuestsBlur() {
    const nextTotal = Math.max(1, Math.min(40, parseInt(totalGuestsInput, 10) || 1));
    setTotalGuests(nextTotal);
    setTotalGuestsInput(String(nextTotal));
    if (adults + children !== nextTotal) {
      const nextAdults = Math.max(1, Math.min(adults, nextTotal));
      const nextChildren = Math.max(0, nextTotal - nextAdults);
      setAdults(nextAdults);
      setAdultsInput(String(nextAdults));
      setChildren(nextChildren);
      setChildrenInput(String(nextChildren));
    }
  }

  function handleCheckAvailability() {
    setEnquiryError('');
    if (checkIn && checkOut && checkOut <= checkIn) {
      setEnquiryError('Check-out date must be after check-in date.');
      return;
    }
    const params = new URLSearchParams();
    if (selectedProperty?.id) params.set('propertyId', selectedProperty.id);
    params.set('destination', destination);
    if (checkIn) params.set('checkIn', checkIn);
    if (checkOut) params.set('checkOut', checkOut);
    params.set('guests', String(totalGuests));
    params.set('adults', String(adults));
    params.set('children', String(children));
    if (fullName.trim()) params.set('name', fullName.trim());
    if (mobile.trim()) params.set('phone', mobile.trim());
    if (email.trim()) params.set('email', email.trim());
    navigate(`/book?${params.toString()}`);
  }

  async function handleSubmitEnquiry(e: FormEvent) {
    e.preventDefault();
    setEnquiryError('');
    setEnquirySuccess('');

    if (!fullName.trim() || mobile.trim().length < 8 || !email.trim().includes('@')) {
      setEnquiryError('Please provide your full name, valid mobile number, and email address.');
      return;
    }
    if (checkIn && checkOut && checkOut <= checkIn) {
      setEnquiryError('Check-out date must be after check-in date.');
      return;
    }
    if (adults + children > totalGuests) {
      setEnquiryError('Adults plus children cannot exceed total guests.');
      return;
    }

    if (!user) {
      setEnquiryError('Please click "Sign In with Google to Submit" below so we can verify and log your enquiry safely.');
      return;
    }

    setEnquiryBusy(true);
    try {
      const id = await submitEnquiry({
        name: fullName,
        email,
        phone: mobile,
        destination,
        propertyId: selectedProperty?.id || '',
        checkIn,
        checkOut,
        guestsCount: totalGuests,
        adultsCount: adults,
        childrenCount: children,
        subject: `${destination} Stay Enquiry (${checkIn || 'Flexible'} – ${checkOut || 'Flexible'})`,
        message:
          specialRequests.trim() ||
          `Enquiry for ${destination} (${adults} adults, ${children} children). Check-in: ${checkIn || 'TBD'}, Check-out: ${checkOut || 'TBD'}.`,
      });
      setEnquirySuccess(`Enquiry ${id} sent to Vanora Stays Owner Dashboard. We will get back to you shortly.`);
      setSpecialRequests('');
    } catch (err) {
      setEnquiryError(err instanceof Error ? err.message : 'Could not submit enquiry.');
    } finally {
      setEnquiryBusy(false);
    }
  }

  const cleanWa = (settings.whatsappNumber || '').replace(/[^\d]/g, '');

  function handleWhatsappEnquiry() {
    setWhatsappFallbackText('');
    const summary = [
      `Hello Vanora Stays,`,
      `Destination: ${destination}`,
      checkIn ? `Check-in: ${checkIn}` : null,
      checkOut ? `Check-out: ${checkOut}` : null,
      `Guests: ${totalGuests} (${adults} Adults, ${children} Children)`,
      fullName ? `Name: ${fullName}` : null,
      mobile ? `Mobile: ${mobile}` : null,
      specialRequests ? `Notes: ${specialRequests}` : null,
    ]
      .filter(Boolean)
      .join(' | ');

    if (cleanWa) {
      window.open(`https://wa.me/${cleanWa}?text=${encodeURIComponent(summary)}`, '_blank', 'noopener,noreferrer');
    } else {
      setWhatsappFallbackText(summary);
    }
  }

  const dehradunProp =
    activeProperties.find(
      (p) => p.slug === 'dehradun' || p.id === 'vanora-dehradun' || (p.city || '').toLowerCase().includes('dehradun')
    ) || activeProperties.find((p) => p.slug !== 'gurgaon' && p.id !== 'vanora-gurgaon');
  const gurgaonProp =
    activeProperties.find(
      (p) => p.slug === 'gurgaon' || p.id === 'vanora-gurgaon' || (p.city || '').toLowerCase().includes('gurgaon')
    ) || activeProperties.find((p) => p.id !== dehradunProp?.id);

  const featuredProperties = [dehradunProp, gurgaonProp].filter(
    (p, idx, arr): p is NonNullable<typeof p> => Boolean(p) && arr.findIndex((x) => x?.id === p?.id) === idx
  );

  const activePropertyIds = new Set(activeProperties.map((p) => p.id));
  const highlightedAmenities = amenities
    .filter((a) => a.isHighlighted && activePropertyIds.has(a.propertyId))
    .slice(0, 6);
  const featuredAddons = addons.filter((a) => a.isAvailable).slice(0, 6);
  const todayIso = new Date().toISOString().slice(0, 10);
  const overallRating = calculateAverageRating(reviews);

  return (
    <div>
      {/* Hero Section */}
      <section className="relative border-b border-[#E2DDD3] bg-[#EFECE6]/50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-5 flex flex-col justify-center">
              <p className="text-xs font-medium tracking-wide text-[#8C6D46] mb-3">
                Stay Close to Nature. · Dehradun & Gurgaon
              </p>
              <h1 className="font-serif-display text-4xl sm:text-5xl lg:text-[3.5rem] leading-[1.06] font-medium text-[#1D231F] mb-5">
                Find Your Space. Escape the Ordinary.
              </h1>
              <p className="text-base text-[#525B54] leading-relaxed max-w-md mb-8">
                Independent boutique residences in Sahastradhara, Dehradun and Gurgaon. Direct hospitality oversight, private gardens, and transparent stay reservations.
              </p>
              <div className="flex flex-wrap items-center gap-4">
                <a
                  href="#property-enquiry"
                  className="inline-flex items-center gap-2 px-6 py-3 bg-[#234232] text-white text-sm font-medium rounded-lg hover:bg-[#1A3326] transition-colors whitespace-nowrap shrink-0"
                >
                  Check Availability & Enquire
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </a>
                <Link
                  to="/properties"
                  className="inline-flex items-center px-5 py-3 border border-[#E2DDD3] bg-white text-[#1D231F] text-sm font-medium rounded-lg hover:bg-[#EFECE6] transition-colors whitespace-nowrap shrink-0"
                >
                  Explore Residences
                </Link>
              </div>
            </div>

            <div className="lg:col-span-7">
              <div className="aspect-[16/9] lg:h-full rounded-xl overflow-hidden border border-[#E2DDD3] bg-[#EFECE6]">
                <SafeImage
                  src={dehradunProp?.heroImageUrl || GENERATED_IMAGES.dehradunHero}
                  alt="Vanora Stays private hillside villa in Sahastradhara, Dehradun"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Dynamic Property Selector & Guest Enquiry Form */}
      <section id="property-enquiry" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 lg:py-16">
        <div className="bg-white border border-[#E2DDD3] rounded-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12">
          {/* Dynamic Destination Card */}
          <div className="lg:col-span-5 bg-[#EFECE6]/60 p-6 sm:p-8 border-b lg:border-b-0 lg:border-r border-[#E2DDD3] flex flex-col justify-between">
            <div>
              <p className="text-xs font-medium text-[#525B54] mb-3">Select Destination</p>
              <div className="inline-flex p-1 bg-white border border-[#E2DDD3] rounded-lg mb-6">
                {(['Dehradun', 'Gurgaon'] as const).map((city) => (
                  <button
                    key={city}
                    type="button"
                    onClick={() => setDestination(city)}
                    className={`px-4 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      destination === city
                        ? 'bg-[#234232] text-white'
                        : 'text-[#525B54] hover:text-[#1D231F]'
                    }`}
                  >
                    {city}
                  </button>
                ))}
              </div>

              {selectedProperty && (
                <div className="space-y-4">
                  <div className="aspect-[16/10] rounded-xl overflow-hidden border border-[#E2DDD3] bg-[#EFECE6]">
                    <SafeImage
                      src={selectedProperty.heroImageUrl}
                      alt={selectedProperty.name}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div>
                    <div className="flex items-center gap-1.5 text-xs text-[#525B54] mb-1">
                      <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{selectedProperty.location}</span>
                    </div>
                    <h2 className="font-serif-display text-2xl sm:text-3xl text-[#1D231F]">
                      {selectedProperty.name}
                    </h2>
                    <p className="text-sm text-[#525B54] leading-relaxed mt-2">
                      {selectedProperty.tagline || selectedProperty.description}
                    </p>
                  </div>
                  <div className="pt-3 border-t border-[#E2DDD3] flex flex-wrap items-center justify-between gap-2 text-xs text-[#1D231F] tabular-nums">
                    <span className="inline-flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-[#525B54]" aria-hidden="true" />
                      Up to {selectedProperty.maxGuests} Guests
                    </span>
                    <Link
                      to={`/properties/${selectedProperty.slug}`}
                      className="font-medium text-[#234232] hover:underline"
                    >
                      View Property Page →
                    </Link>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Complete Guest Enquiry & Availability Form */}
          <form onSubmit={handleSubmitEnquiry} className="lg:col-span-7 p-6 sm:p-8 space-y-5">
            <div>
              <p className="text-xs font-medium text-[#8C6D46] mb-1">Availability & Direct Enquiry</p>
              <h2 className="font-serif-display text-2xl sm:text-3xl text-[#1D231F]">
                Plan Your Stay at {destination}
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label htmlFor="enq-dest" className="block text-xs font-medium text-[#525B54] mb-1.5">
                  Destination *
                </label>
                <select
                  id="enq-dest"
                  value={destination}
                  onChange={(e) => setDestination(e.target.value as 'Dehradun' | 'Gurgaon')}
                  className="w-full h-11 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg text-sm text-[#1D231F]"
                >
                  <option value="Dehradun">Dehradun (Sahastradhara)</option>
                  <option value="Gurgaon">Gurgaon (Haryana)</option>
                </select>
              </div>

              <div>
                <label htmlFor="enq-checkin" className="block text-xs font-medium text-[#525B54] mb-1.5">
                  Check-in Date
                </label>
                <div className="relative">
                  <Calendar className="w-4 h-4 text-[#525B54] absolute left-3 top-3.5 pointer-events-none" aria-hidden="true" />
                  <input
                    id="enq-checkin"
                    type="date"
                    value={checkIn}
                    min={todayIso}
                    onChange={(e) => setCheckIn(e.target.value)}
                    className="w-full h-11 pl-9 pr-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg text-sm tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="enq-checkout" className="block text-xs font-medium text-[#525B54] mb-1.5">
                  Check-out Date
                </label>
                <div className="relative">
                  <Calendar className="w-4 h-4 text-[#525B54] absolute left-3 top-3.5 pointer-events-none" aria-hidden="true" />
                  <input
                    id="enq-checkout"
                    type="date"
                    value={checkOut}
                    min={checkIn || todayIso}
                    onChange={(e) => setCheckOut(e.target.value)}
                    className="w-full h-11 pl-9 pr-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg text-sm tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="enq-guests" className="block text-xs font-medium text-[#525B54] mb-1.5">
                  Total Guests
                </label>
                <input
                  id="enq-guests"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  value={totalGuestsInput}
                  onChange={(e) => handleTotalGuestsChange(e.target.value)}
                  onBlur={handleTotalGuestsBlur}
                  className="w-full h-11 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg text-sm tabular-nums"
                />
              </div>

              <div>
                <label htmlFor="enq-adults" className="block text-xs font-medium text-[#525B54] mb-1.5">
                  Adults
                </label>
                <input
                  id="enq-adults"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  value={adultsInput}
                  onChange={(e) => handleAdultsChange(e.target.value)}
                  onBlur={handleAdultsBlur}
                  className="w-full h-11 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg text-sm tabular-nums"
                />
              </div>

              <div>
                <label htmlFor="enq-children" className="block text-xs font-medium text-[#525B54] mb-1.5">
                  Children
                </label>
                <input
                  id="enq-children"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  value={childrenInput}
                  onChange={(e) => handleChildrenChange(e.target.value)}
                  onBlur={handleChildrenBlur}
                  className="w-full h-11 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg text-sm tabular-nums"
                />
              </div>

              <div>
                <label htmlFor="enq-fullname" className="block text-xs font-medium text-[#525B54] mb-1.5">
                  Full Name *
                </label>
                <input
                  id="enq-fullname"
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Your full name"
                  className="w-full h-11 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg text-sm"
                />
              </div>

              <div>
                <label htmlFor="enq-mobile" className="block text-xs font-medium text-[#525B54] mb-1.5">
                  Mobile Number *
                </label>
                <input
                  id="enq-mobile"
                  type="tel"
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value)}
                  placeholder="+91 98XXXXXXXX"
                  className="w-full h-11 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg text-sm tabular-nums"
                />
              </div>

              <div>
                <label htmlFor="enq-email" className="block text-xs font-medium text-[#525B54] mb-1.5">
                  Email Address *
                </label>
                <input
                  id="enq-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="guest@example.com"
                  className="w-full h-11 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg text-sm"
                />
              </div>
            </div>

            <div>
              <label htmlFor="enq-requests" className="block text-xs font-medium text-[#525B54] mb-1.5">
                Special Requests (Optional)
              </label>
              <textarea
                id="enq-requests"
                rows={2}
                value={specialRequests}
                onChange={(e) => setSpecialRequests(e.target.value)}
                placeholder="Celebration decor, private chef preferences, airport pickup, or early check-in request..."
                className="w-full p-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg text-sm"
              />
            </div>

            {enquiryError && <p className="text-xs text-red-700 font-medium">{enquiryError}</p>}
            {enquirySuccess && (
              <div className="p-3 bg-[#EFECE6] border border-[#234232]/30 rounded-lg text-xs text-[#234232] flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{enquirySuccess}</span>
              </div>
            )}
            {whatsappFallbackText && (
              <div className="p-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg text-xs text-[#525B54] space-y-1">
                <p className="font-medium text-[#1D231F]">
                  Owner WhatsApp number is not configured yet. Copy enquiry summary below or submit directly:
                </p>
                <p className="font-mono text-[11px] bg-white p-2 rounded border border-[#E2DDD3]">
                  {whatsappFallbackText}
                </p>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={handleCheckAvailability}
                className="px-5 py-2.5 bg-[#234232] text-white text-xs sm:text-sm font-medium rounded-lg hover:bg-[#1A3326] transition-colors whitespace-nowrap"
              >
                Check Availability
              </button>

              {!user ? (
                <button
                  type="button"
                  onClick={() => signInWithGoogle()}
                  className="px-5 py-2.5 border border-[#234232] text-[#234232] text-xs sm:text-sm font-medium rounded-lg hover:bg-[#EFECE6] transition-colors whitespace-nowrap"
                >
                  Sign In with Google to Submit Enquiry
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={enquiryBusy}
                  className="px-5 py-2.5 border border-[#E2DDD3] bg-[#F7F6F2] text-[#1D231F] text-xs sm:text-sm font-medium rounded-lg hover:bg-[#EFECE6] transition-colors disabled:opacity-50 whitespace-nowrap"
                >
                  {enquiryBusy ? 'Submitting...' : 'Submit Enquiry'}
                </button>
              )}

              <button
                type="button"
                onClick={handleWhatsappEnquiry}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 border border-[#E2DDD3] text-[#1D231F] text-xs sm:text-sm font-medium rounded-lg hover:bg-[#EFECE6] transition-colors whitespace-nowrap"
              >
                <MessageCircle className="w-4 h-4 text-[#234232]" aria-hidden="true" />
                WhatsApp Enquiry
              </button>
            </div>
          </form>
        </div>
      </section>

      {/* Two Featured Properties */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-16 lg:pb-20">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
          <div>
            <p className="text-xs font-medium text-[#525B54] mb-2">Two Signature Destinations</p>
            <h2 className="font-serif-display text-3xl sm:text-4xl text-[#1D231F]">
              Explore Dehradun & Gurgaon
            </h2>
          </div>
          <Link
            to="/properties"
            className="text-sm font-medium text-[#234232] hover:text-[#1A3326] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            Compare All Details
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Link>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          {featuredProperties.map((property) => {
            const propRating = calculateAverageRating(reviews, property.id);
            return (
            <article
              key={property.id}
              className="bg-white border border-[#E2DDD3] rounded-xl overflow-hidden flex flex-col"
            >
              <Link to={`/properties/${property!.slug}`} className="block aspect-[16/10] overflow-hidden bg-[#EFECE6]">
                <SafeImage
                  src={property!.heroImageUrl}
                  alt={property!.name}
                  className="w-full h-full object-cover transition-transform duration-300 hover:scale-[1.02]"
                />
              </Link>
              <div className="p-6 sm:p-7 flex-1 flex flex-col">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#525B54] mb-2">
                  <div className="flex items-center gap-2">
                    <span>{property!.city || 'Vanora Residence'}</span>
                    <span aria-hidden="true">·</span>
                    <span>{property!.location}</span>
                  </div>
                  {propRating.average !== null && (
                    <span className="inline-flex items-center gap-1 text-[#1D231F] font-medium tabular-nums">
                      <Star className="w-3.5 h-3.5 fill-[#8C6D46] text-[#8C6D46]" aria-hidden="true" />
                      {propRating.average.toFixed(1)} ({propRating.count})
                    </span>
                  )}
                </div>
                <h3 className="font-serif-display text-2xl sm:text-3xl text-[#1D231F] mb-2">
                  <Link to={`/properties/${property!.slug}`} className="hover:text-[#234232] transition-colors">
                    {property!.name}
                  </Link>
                </h3>
                <p className="text-sm text-[#525B54] leading-relaxed mb-6 flex-1">
                  {property!.tagline || property!.description}
                </p>

                <div className="pt-4 border-t border-[#E2DDD3] flex flex-wrap items-center justify-between gap-4">
                  <div>
                    {property!.baseNightlyRate > 0 ? (
                      <>
                        <span className="text-lg font-semibold text-[#1D231F] tabular-nums">
                          ₹{property!.baseNightlyRate.toLocaleString('en-IN')}
                        </span>
                        <span className="text-xs text-[#525B54]"> / night</span>
                      </>
                    ) : (
                      <span className="text-xs font-medium text-[#8C6D46]">
                        Tariff confirmed by owner
                      </span>
                    )}
                    <p className="text-xs text-[#525B54] tabular-nums mt-0.5">
                      Up to {property!.maxGuests} guests
                      {property!.bedrooms && property!.bedrooms > 0 ? ` · ${property!.bedrooms} bedrooms` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Link
                      to={`/properties/${property!.slug}`}
                      className="px-4 py-2 border border-[#E2DDD3] text-[#1D231F] text-xs font-medium rounded-lg hover:bg-[#EFECE6] whitespace-nowrap"
                    >
                      Details
                    </Link>
                    <Link
                      to={`/book?propertyId=${property!.id}`}
                      className="px-4 py-2 bg-[#234232] text-white text-xs font-medium rounded-lg hover:bg-[#1A3326] transition-colors whitespace-nowrap"
                    >
                      Reserve
                    </Link>
                  </div>
                </div>
              </div>
            </article>
            );
          })}
        </div>
      </section>

      {/* About Vanora & Direct Booking Offers */}
      <section className="bg-[#EFECE6] border-y border-[#E2DDD3] py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-6">
              <p className="text-xs font-medium text-[#525B54] mb-2">About Vanora Stays</p>
              <h2 className="font-serif-display text-3xl sm:text-4xl text-[#1D231F] mb-4">
                Independent Hospitality Rooted in Calm Spaces
              </h2>
              <p className="text-sm text-[#525B54] leading-relaxed">
                Whether unwinding amidst Sahastradhara’s hills in Dehradun or gathering with family at our private Gurgaon estate, every reservation is overseen directly by the host—never handed off to third-party marketplaces.
              </p>
            </div>
            <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="bg-white border border-[#E2DDD3] rounded-xl p-6">
                <p className="text-xs font-medium text-[#8C6D46] mb-1">Flexible Token Hold</p>
                <h3 className="font-serif-display text-2xl text-[#1D231F] mb-2">
                  Pre-Booking at ₹{settings.preBookingTokenAmount.toLocaleString('en-IN')}
                </h3>
                <p className="text-xs text-[#525B54] leading-relaxed">
                  Secure dates online with a ₹{settings.preBookingTokenAmount.toLocaleString('en-IN')} token adjusted toward your stay total. Non-refundable on voluntary cancellation.
                </p>
              </div>
              <div className="bg-white border border-[#234232]/30 rounded-xl p-6">
                <p className="text-xs font-medium text-[#234232] mb-1">Direct Value Privilege</p>
                <h3 className="font-serif-display text-2xl text-[#1D231F] mb-2">
                  Flat ₹{settings.fullPaymentDiscount.toLocaleString('en-IN')} Off
                </h3>
                <p className="text-xs text-[#525B54] leading-relaxed">
                  Enjoy a flat ₹{settings.fullPaymentDiscount.toLocaleString('en-IN')} instant discount per booking when completing full payment directly.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Amenities & Experiences */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 lg:py-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12">
          <div className="lg:col-span-5">
            <p className="text-xs font-medium text-[#525B54] mb-2">Verified Essentials</p>
            <h2 className="font-serif-display text-3xl sm:text-4xl text-[#1D231F] mb-4">
              Designed for Effortless Stays
            </h2>
            <p className="text-sm text-[#525B54] leading-relaxed mb-8">
              Private lawns, dependable connectivity, and personalized concierge add-ons arranged cleanly through our direct booking engine.
            </p>
            <div className="space-y-4">
              {highlightedAmenities.map((item) => (
                <div key={item.id} className="flex items-start gap-3 pb-4 border-b border-[#E2DDD3]">
                  <Check className="w-4 h-4 text-[#234232] mt-0.5 shrink-0" aria-hidden="true" />
                  <div>
                    <p className="text-sm font-medium text-[#1D231F]">{item.name}</p>
                    {item.description && (
                      <p className="text-xs text-[#525B54] mt-0.5">{item.description}</p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-7">
            <div className="flex items-end justify-between gap-4 mb-6">
              <div>
                <p className="text-xs font-medium text-[#525B54] mb-1">Optional Concierge</p>
                <h3 className="font-serif-display text-2xl sm:text-3xl text-[#1D231F]">
                  Curated Add-on Experiences
                </h3>
              </div>
              <Link to="/experiences" className="text-sm font-medium text-[#234232] hover:text-[#1A3326] whitespace-nowrap">
                All 10 Experiences
              </Link>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {featuredAddons.map((addon) => (
                <div key={addon.id} className="bg-white border border-[#E2DDD3] rounded-xl p-5 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="text-xs text-[#525B54]">{addon.category}</span>
                      <span className="text-xs font-medium text-[#1D231F] tabular-nums">
                        {addon.price > 0 ? `₹${addon.price.toLocaleString('en-IN')}` : 'Rate by owner'}
                      </span>
                    </div>
                    <h4 className="font-medium text-base text-[#1D231F] mb-1.5">{addon.name}</h4>
                    <p className="text-xs text-[#525B54] leading-relaxed">{addon.description}</p>
                  </div>
                  <p className="text-[11px] text-[#8C6D46] mt-4">
                    {addon.requiresApproval ? 'Confirmed by host after review' : 'Available on request'}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Guest Reviews */}
      <section className="border-t border-[#E2DDD3] bg-white py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
            <div>
              <p className="text-xs font-medium text-[#525B54] mb-2">Verified Guest Feedback</p>
              <div className="flex flex-wrap items-baseline gap-3">
                <h2 className="font-serif-display text-3xl text-[#1D231F]">Guest Testimonials</h2>
                {overallRating.average !== null && (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-[#F7F6F2] border border-[#E2DDD3] rounded-md text-xs font-medium text-[#1D231F] tabular-nums">
                    <Star className="w-3.5 h-3.5 fill-[#8C6D46] text-[#8C6D46]" aria-hidden="true" />
                    {overallRating.average.toFixed(1)} / 5 Overall ({overallRating.count} Verified{' '}
                    {overallRating.count === 1 ? 'Review' : 'Reviews'})
                  </span>
                )}
              </div>
            </div>
            <Link to="/book" className="text-sm font-medium text-[#234232] hover:text-[#1A3326]">
              Plan Your Visit
            </Link>
          </div>

          {reviews.length === 0 ? (
            <div className="bg-[#F7F6F2] border border-[#E2DDD3] rounded-xl p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
              <div>
                <h3 className="font-serif-display text-2xl text-[#1D231F] mb-2">
                  Verified Reviews Only
                </h3>
                <p className="text-sm text-[#525B54] max-w-xl">
                  Vanora Stays accepts reviews exclusively from verified guests with a confirmed and paid stay. Overall ratings are calculated automatically without manual adjustment.
                </p>
              </div>
              <Link
                to="/contact"
                className="px-5 py-2.5 border border-[#E2DDD3] bg-white rounded-lg text-sm font-medium text-[#1D231F] hover:bg-[#EFECE6] whitespace-nowrap shrink-0"
              >
                Ask Host Questions
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {reviews.slice(0, 3).map((rev) => (
                <div key={rev.id} className="bg-[#F7F6F2] border border-[#E2DDD3] rounded-xl p-6">
                  <div className="flex items-center justify-between text-xs text-[#525B54] mb-3 tabular-nums">
                    <span className="inline-flex items-center gap-1 text-[#1D231F] font-medium">
                      <Star className="w-3.5 h-3.5 fill-[#8C6D46] text-[#8C6D46]" aria-hidden="true" />
                      {rev.rating} / 5 Rating
                    </span>
                    {rev.stayDate && <span>{rev.stayDate}</span>}
                  </div>
                  <p className="text-sm text-[#1D231F] leading-relaxed mb-4">“{rev.comment}”</p>
                  <p className="text-xs font-medium text-[#525B54]">— {rev.guestName}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Contact & WhatsApp CTA */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-16">
        <div className="bg-[#234232] text-white rounded-2xl p-8 sm:p-12 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-8">
          <div className="max-w-xl">
            <div className="flex items-center gap-2 text-xs text-white/80 mb-3">
              <MapPin className="w-4 h-4" aria-hidden="true" />
              <span>Sahastradhara, Dehradun · Gurgaon, Haryana</span>
            </div>
            <h2 className="font-serif-display text-3xl sm:text-4xl text-white mb-3">
              Planning a Family Retreat or Private Celebration?
            </h2>
            <p className="text-sm text-white/85 leading-relaxed">
              Connect directly with our team to check availability, coordinate airport or ISBT transfers, or arrange bespoke event styling.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            {cleanWa && (
              <a
                href={`https://wa.me/${cleanWa}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 px-5 py-3 bg-white text-[#1D231F] text-sm font-medium rounded-lg hover:bg-[#EFECE6] transition-colors whitespace-nowrap"
              >
                <MessageCircle className="w-4 h-4" aria-hidden="true" />
                WhatsApp Host
              </a>
            )}
            <Link
              to="/contact"
              className="inline-flex items-center gap-2 px-5 py-3 border border-white/30 text-white text-sm font-medium rounded-lg hover:bg-white/10 transition-colors whitespace-nowrap"
            >
              <Sparkles className="w-4 h-4" aria-hidden="true" />
              Send Enquiry
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}

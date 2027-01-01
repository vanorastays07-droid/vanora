import { useEffect, useState, type FormEvent } from 'react';
import { Mail, MapPin, MessageCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCatalog } from '../context/CatalogContext';
import { submitEnquiry } from '../lib/firestoreService';

export function ContactPage() {
  const { user, signInWithGoogle } = useAuth();
  const { properties, settings } = useCatalog();

  const activeProperties = properties.filter((p) => p.isActive);

  const [name, setName] = useState(user?.displayName || '');
  const [email, setEmail] = useState(user?.email || '');
  const [phone, setPhone] = useState('');
  const [destination, setDestination] = useState<'Dehradun' | 'Gurgaon'>('Dehradun');
  const [propertyId, setPropertyId] = useState(activeProperties[0]?.id || 'vanora-dehradun');
  const [checkIn, setCheckIn] = useState('');
  const [checkOut, setCheckOut] = useState('');
  const [guestsCount, setGuestsCount] = useState(2);
  const [guestsInput, setGuestsInput] = useState('2');
  const [subject, setSubject] = useState('Stay & Availability Enquiry');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    document.title = 'Contact Us – Vanora Stays | Dehradun & Gurgaon';
  }, []);

  useEffect(() => {
    if (activeProperties.length > 0 && !activeProperties.some((p) => p.id === propertyId)) {
      const next = activeProperties[0];
      setPropertyId(next.id);
      setDestination((next.city || next.name).toLowerCase().includes('gurgaon') ? 'Gurgaon' : 'Dehradun');
    }
  }, [activeProperties, propertyId]);

  useEffect(() => {
    if (user) {
      if (!name && user.displayName) setName(user.displayName);
      if (!email && user.email) setEmail(user.email);
    }
  }, [user, name, email]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMsg('');
    setStatusMsg('');

    if (!user) {
      setErrorMsg('Please sign in with Google first to submit a verified enquiry.');
      return;
    }
    if (!name.trim() || !email.trim() || message.trim().length < 5) {
      setErrorMsg('Please provide your name, email, and enquiry message.');
      return;
    }

    setSubmitting(true);
    try {
      const id = await submitEnquiry({
        name,
        email,
        phone,
        destination,
        propertyId,
        checkIn,
        checkOut,
        guestsCount: Math.max(1, Math.min(40, parseInt(guestsInput, 10) || guestsCount || 1)),
        adultsCount: Math.max(1, Math.min(40, parseInt(guestsInput, 10) || guestsCount || 1)),
        childrenCount: 0,
        subject,
        message,
      });
      setStatusMsg(`Enquiry submitted (Ref: ${id}). Our host will respond shortly.`);
      setMessage('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to send enquiry.');
    } finally {
      setSubmitting(false);
    }
  }

  const cleanWa = (settings.whatsappNumber || '').replace(/[^\d]/g, '');

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-16">
      <div className="max-w-2xl mb-12">
        <p className="text-xs font-medium text-[#525B54] mb-2">Direct Concierge</p>
        <h1 className="font-serif-display text-4xl sm:text-5xl text-[#1D231F] mb-3">Contact Us</h1>
        <p className="text-base text-[#525B54]">
          Reach out for availability checks, extended stays, custom celebration arrangements, or transfer assistance in Dehradun and Gurgaon.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white border border-[#E2DDD3] rounded-xl p-6 space-y-5">
            <div className="flex items-start gap-3">
              <MapPin className="w-5 h-5 text-[#234232] mt-0.5 shrink-0" aria-hidden="true" />
              <div>
                <h2 className="text-sm font-semibold text-[#1D231F]">Locations</h2>
                <p className="text-sm text-[#525B54] mt-1">
                  Sahastradhara, Dehradun, Uttarakhand · Gurgaon, Haryana, India
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <Mail className="w-5 h-5 text-[#234232] mt-0.5 shrink-0" aria-hidden="true" />
              <div>
                <h2 className="text-sm font-semibold text-[#1D231F]">Email</h2>
                <p className="text-sm text-[#525B54] mt-1">
                  {settings.contactEmail || 'hello@stayvanora.com'}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <MessageCircle className="w-5 h-5 text-[#234232] mt-0.5 shrink-0" aria-hidden="true" />
              <div>
                <h2 className="text-sm font-semibold text-[#1D231F]">WhatsApp Support</h2>
                {cleanWa ? (
                  <a
                    href={`https://wa.me/${cleanWa}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex mt-1 text-sm font-medium text-[#234232] underline"
                  >
                    Chat on WhatsApp ({settings.whatsappNumber})
                  </a>
                ) : (
                  <p className="text-xs text-[#525B54] mt-1">
                    WhatsApp Business number pending owner configuration in Admin Settings. Please use the enquiry form.
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7">
          <form onSubmit={handleSubmit} className="bg-white border border-[#E2DDD3] rounded-xl p-6 sm:p-8 space-y-4">
            <div className="flex items-center justify-between gap-3 mb-2">
              <h2 className="font-serif-display text-2xl text-[#1D231F]">Send an Enquiry</h2>
              {!user && (
                <button
                  type="button"
                  onClick={() => signInWithGoogle()}
                  className="px-3.5 py-2 bg-[#234232] text-white text-xs font-medium rounded-lg"
                >
                  Sign In with Google
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="enq-name" className="block text-xs font-medium text-[#525B54] mb-1">
                  Name *
                </label>
                <input
                  id="enq-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full h-11 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg text-sm"
                />
              </div>
              <div>
                <label htmlFor="enq-phone" className="block text-xs font-medium text-[#525B54] mb-1">
                  Phone / WhatsApp
                </label>
                <input
                  id="enq-phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full h-11 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg text-sm tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="enq-email" className="block text-xs font-medium text-[#525B54] mb-1">
                  Email *
                </label>
                <input
                  id="enq-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full h-11 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg text-sm"
                />
              </div>
              <div>
                <label htmlFor="enq-prop" className="block text-xs font-medium text-[#525B54] mb-1">
                  Destination / Property
                </label>
                <select
                  id="enq-prop"
                  value={propertyId}
                  onChange={(e) => {
                    const pid = e.target.value;
                    setPropertyId(pid);
                    setDestination(pid.includes('gurgaon') ? 'Gurgaon' : 'Dehradun');
                  }}
                  className="w-full h-11 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg text-sm"
                >
                  {activeProperties.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="enq-c-in" className="block text-xs font-medium text-[#525B54] mb-1">
                  Preferred Check-in
                </label>
                <input
                  id="enq-c-in"
                  type="date"
                  value={checkIn}
                  onChange={(e) => setCheckIn(e.target.value)}
                  className="w-full h-11 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg text-sm tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="enq-c-out" className="block text-xs font-medium text-[#525B54] mb-1">
                  Preferred Check-out
                </label>
                <input
                  id="enq-c-out"
                  type="date"
                  value={checkOut}
                  onChange={(e) => setCheckOut(e.target.value)}
                  className="w-full h-11 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg text-sm tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label htmlFor="enq-guests-cnt" className="block text-xs font-medium text-[#525B54] mb-1">
                  Guests
                </label>
                <input
                  id="enq-guests-cnt"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  value={guestsInput}
                  onChange={(e) => {
                    const digits = e.target.value.replace(/[^\d]/g, '');
                    setGuestsInput(digits);
                    if (digits !== '') {
                      setGuestsCount(Math.max(1, Math.min(40, parseInt(digits, 10) || 1)));
                    }
                  }}
                  onBlur={() => {
                    const clamped = Math.max(1, Math.min(40, parseInt(guestsInput, 10) || 1));
                    setGuestsCount(clamped);
                    setGuestsInput(String(clamped));
                  }}
                  className="w-full h-11 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg text-sm tabular-nums"
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="enq-subject" className="block text-xs font-medium text-[#525B54] mb-1">
                  Subject
                </label>
                <input
                  id="enq-subject"
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="w-full h-11 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg text-sm"
                />
              </div>
            </div>

            <div>
              <label htmlFor="enq-message" className="block text-xs font-medium text-[#525B54] mb-1">
                Message *
              </label>
              <textarea
                id="enq-message"
                rows={4}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Share your preferred dates, group size, or event requirements..."
                className="w-full p-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg text-sm"
              />
            </div>

            {errorMsg && <p className="text-xs text-red-700">{errorMsg}</p>}
            {statusMsg && <p className="text-xs text-[#234232] font-medium">{statusMsg}</p>}

            <button
              type="submit"
              disabled={submitting}
              className="px-6 py-3 bg-[#234232] text-white text-sm font-medium rounded-lg hover:bg-[#1A3326] disabled:opacity-50"
            >
              {submitting ? 'Submitting...' : 'Submit Enquiry'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

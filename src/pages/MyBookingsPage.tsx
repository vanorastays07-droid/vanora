import { Lock, MapPin, Star } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useCatalog } from '../context/CatalogContext';
import { fetchUserBookings } from '../lib/firestoreService';
import { isBookingEligibleForReview } from '../lib/reviews';
import type { Booking } from '../types/vanora';

export function MyBookingsPage() {
  const { user, authReady, signInWithGoogle, logout } = useAuth();
  const { reviews } = useCatalog();
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    document.title = 'My Reservations – Vanora Stays';
  }, []);

  useEffect(() => {
    if (!authReady || !user) return;
    setLoading(true);
    fetchUserBookings()
      .then((res) => setBookings(res.bookings))
      .finally(() => setLoading(false));
  }, [authReady, user]);

  function statusLabel(s: Booking['bookingStatus']) {
    if (s === 'requested') return 'Requested';
    if (s === 'pending') return 'Reserved Hold (Pending Payment)';
    if (s === 'confirmed') return 'Confirmed';
    return s;
  }

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-16">
      <div className="flex flex-wrap items-end justify-between gap-4 mb-10">
        <div>
          <p className="text-xs font-medium text-[#525B54] mb-2">Guest Account</p>
          <h1 className="font-serif-display text-4xl text-[#1D231F]">My Reservations</h1>
        </div>
        {user && (
          <div className="flex items-center gap-3 text-xs">
            <span className="text-[#525B54]">{user.email}</span>
            <button
              type="button"
              onClick={() => logout()}
              className="px-3 py-1.5 border border-[#E2DDD3] rounded-lg hover:bg-[#EFECE6]"
            >
              Sign Out
            </button>
          </div>
        )}
      </div>

      {!user ? (
        <div className="bg-white border border-[#E2DDD3] rounded-xl p-10 text-center">
          <h2 className="font-serif-display text-2xl text-[#1D231F] mb-2">Sign In to View Your Stays</h2>
          <p className="text-sm text-[#525B54] max-w-md mx-auto mb-6">
            Access your booking codes, payment receipts, property balances, and cancellation requests.
          </p>
          <button
            type="button"
            onClick={() => signInWithGoogle()}
            className="px-6 py-2.5 bg-[#234232] text-white text-sm font-medium rounded-lg hover:bg-[#1A3326]"
          >
            Continue with Google
          </button>
        </div>
      ) : loading ? (
        <p className="text-sm text-[#525B54]">Loading your reservations...</p>
      ) : bookings.length === 0 ? (
        <div className="bg-white border border-[#E2DDD3] rounded-xl p-10 text-center">
          <p className="text-base font-medium text-[#1D231F] mb-2">No reservations found yet</p>
          <p className="text-sm text-[#525B54] mb-6">Explore our Dehradun and Gurgaon residences to plan your stay.</p>
          <Link to="/book" className="px-5 py-2.5 bg-[#234232] text-white text-sm font-medium rounded-lg">
            Check Availability
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {bookings.map((b) => {
            const locReady = b.paymentStatus === 'Paid' && b.balanceDue === 0 && Boolean(b.locationUnlocked);
            const existingReview = reviews.find((r) => r.bookingId === b.id || r.id === `rev-${b.id}`);
            const eligibleForReview = isBookingEligibleForReview(b);
            return (
              <div
                key={b.id}
                className="bg-white border border-[#E2DDD3] rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div>
                  <p className="text-xs font-mono text-[#525B54]">{b.bookingCode}</p>
                  <h2 className="font-serif-display text-2xl text-[#1D231F] mt-0.5">
                    {b.propertyName || b.propertyId}
                  </h2>
                  <p className="text-xs text-[#525B54] mt-1 tabular-nums">
                    {b.checkIn} to {b.checkOut} · {b.nights} nights · {b.guestsCount} guests
                  </p>
                  <p className="text-xs text-[#1D231F] mt-2 tabular-nums">
                    Stay: <strong>{statusLabel(b.bookingStatus)}</strong> · Payment: <strong>{b.paymentStatus}</strong> · Balance:{' '}
                    <strong>₹{b.balanceDue.toLocaleString('en-IN')}</strong>
                  </p>
                  <div className="flex flex-wrap items-center gap-3 mt-1.5 text-[11px] text-[#525B54]">
                    <span className="inline-flex items-center gap-1.5">
                      {locReady ? (
                        <>
                          <MapPin className="w-3.5 h-3.5 text-[#234232]" aria-hidden="true" />
                          <span className="text-[#234232] font-medium">Exact location unlocked in receipt</span>
                        </>
                      ) : (
                        <>
                          <Lock className="w-3.5 h-3.5 text-[#8C6D46]" aria-hidden="true" />
                          <span>Exact address locked until full payment verified</span>
                        </>
                      )}
                    </span>
                    {existingReview ? (
                      <span className="inline-flex items-center gap-1 text-[#8C6D46] font-medium tabular-nums">
                        <Star className="w-3.5 h-3.5 fill-[#8C6D46] text-[#8C6D46]" aria-hidden="true" />
                        Reviewed ({existingReview.rating}/5)
                      </span>
                    ) : eligibleForReview ? (
                      <Link
                        to={`/booking/confirmation/${b.id}`}
                        className="inline-flex items-center gap-1 text-[#234232] font-medium underline underline-offset-2"
                      >
                        <Star className="w-3.5 h-3.5" aria-hidden="true" />
                        Eligible to Leave Verified Review
                      </Link>
                    ) : null}
                  </div>
                </div>
                <Link
                  to={`/booking/confirmation/${b.id}`}
                  className="px-4 py-2 bg-[#234232] text-white text-xs font-medium rounded-lg hover:bg-[#1A3326] whitespace-nowrap shrink-0 text-center"
                >
                  View Receipt & Details
                </Link>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

import { useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  Lock,
  MapPin,
  Printer,
  Star,
  Upload,
  XCircle,
} from 'lucide-react';
import { UpiPaymentQrCard } from '../components/UpiPaymentQrCard';
import { useAuth } from '../context/AuthContext';
import { useCatalog } from '../context/CatalogContext';
import { uploadFileToStorage } from '../lib/firebase';
import {
  fetchBookingById,
  submitGuestCancellation,
  submitGuestManualUpiReference,
  submitVerifiedGuestReview,
} from '../lib/firestoreService';
import { isBookingEligibleForReview } from '../lib/reviews';
import type { Booking, BookingAddon, PaymentRecord, RefundRecord } from '../types/vanora';

export function BookingConfirmationPage() {
  const { bookingId } = useParams<{ bookingId: string }>();
  const { user, authReady, signInWithGoogle } = useAuth();
  const { settings, integrations, reviews, refreshCatalog } = useCatalog();

  const [booking, setBooking] = useState<Booking | null>(null);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [addons, setAddons] = useState<BookingAddon[]>([]);
  const [refunds, setRefunds] = useState<RefundRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const [manualGateway, setManualGateway] = useState<'guest_manual_upi' | 'offline_bank'>('guest_manual_upi');
  const [payStage, setPayStage] = useState<'recommended' | 'full_balance'>('full_balance');
  const [utrRef, setUtrRef] = useState('');
  const [screenshotUrl, setScreenshotUrl] = useState('');
  const [uploadingShot, setUploadingShot] = useState(false);
  const [utrMsg, setUtrMsg] = useState('');
  const [utrError, setUtrError] = useState('');
  const [utrBusy, setUtrBusy] = useState(false);

  const [showCancelForm, setShowCancelForm] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelMessage, setCancelMessage] = useState('');
  const [cancelling, setCancelling] = useState(false);

  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewError, setReviewError] = useState('');
  const [reviewSuccess, setReviewSuccess] = useState('');

  useEffect(() => {
    document.title = 'Booking Summary & Receipt – Vanora Stays';
  }, []);

  useEffect(() => {
    if (!authReady || !user || !bookingId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    fetchBookingById(bookingId)
      .then((res) => {
        setBooking(res.booking);
        setPayments(res.payments);
        setAddons(res.addons);
        setRefunds(res.refunds);
        if (res.booking && res.booking.amountPaid === 0 && res.booking.paymentOption === 'pre_booking') {
          setPayStage('recommended');
        } else {
          setPayStage('full_balance');
        }
      })
      .finally(() => setLoading(false));
  }, [authReady, user, bookingId]);

  async function handleCancelSubmit() {
    if (!booking || cancelReason.trim().length < 5) return;
    setCancelling(true);
    try {
      const res = await submitGuestCancellation({ booking, reason: cancelReason, settings });
      setCancelMessage(
        `Cancellation submitted (${res.policySummary}). Refund request ID: ${res.refundId} · Eligible amount: ₹${res.eligibleAmount.toLocaleString('en-IN')}.`
      );
      setShowCancelForm(false);
      const updated = await fetchBookingById(booking.id);
      setBooking(updated.booking);
      setRefunds(updated.refunds);
    } catch (err) {
      setCancelMessage(err instanceof Error ? err.message : 'Unable to process cancellation.');
    } finally {
      setCancelling(false);
    }
  }

  async function handleScreenshotUpload(file: File | undefined) {
    if (!file) return;
    setUtrError('');
    if (file.size > 8 * 1024 * 1024) {
      setUtrError('Screenshot must be 8 MB or smaller.');
      return;
    }
    setUploadingShot(true);
    try {
      const url = await uploadFileToStorage('payment-screenshots', file);
      setScreenshotUrl(url);
    } catch (err) {
      const detail = err instanceof Error ? err.message : '';
      setUtrError(
        detail
          ? `Screenshot upload failed (${detail}). Please enter your UTR / transaction reference or try a smaller image.`
          : 'Screenshot upload failed; check connection or enter your UTR/transaction reference.'
      );
    } finally {
      setUploadingShot(false);
    }
  }

  async function handleUtrSubmit() {
    if (!booking) return;
    setUtrError('');
    setUtrMsg('');
    if (utrRef.trim().length < 4 && !screenshotUrl.trim()) {
      setUtrError('Enter a UPI / bank reference or upload a payment screenshot.');
      return;
    }
    setUtrBusy(true);
    try {
      const tokenAmt =
        booking.tokenAmount && booking.tokenAmount > 0
          ? booking.tokenAmount
          : settings.preBookingTokenAmount || 999;
      const targetAmt =
        payStage === 'full_balance'
          ? booking.balanceDue > 0
            ? booking.balanceDue
            : booking.totalPayable || tokenAmt
          : booking.amountPaid === 0 && booking.paymentOption === 'pre_booking'
          ? Math.min(tokenAmt, booking.balanceDue || tokenAmt)
          : booking.balanceDue || tokenAmt;

      const payType =
        booking.amountPaid > 0
          ? 'balance'
          : targetAmt >= booking.totalPayable && booking.totalPayable > 0
          ? 'full'
          : 'token';

      await submitGuestManualUpiReference({
        booking,
        utrRef,
        amount: Math.max(1, targetAmt),
        gateway: manualGateway,
        paymentType: payType,
        screenshotUrl,
      });

      setUtrMsg(
        'Payment proof submitted as Pending Manual Approval. Stay confirmation and address access update as soon as the owner verifies settlement.'
      );
      setUtrRef('');
      setScreenshotUrl('');
      const updated = await fetchBookingById(booking.id);
      setBooking(updated.booking);
      setPayments(updated.payments);
    } catch (err) {
      setUtrError(err instanceof Error ? err.message : 'Unable to submit payment proof.');
    } finally {
      setUtrBusy(false);
    }
  }

  async function handleVerifiedReviewSubmit(e: FormEvent) {
    e.preventDefault();
    if (!booking) return;
    setReviewError('');
    setReviewSuccess('');
    setReviewBusy(true);
    try {
      await submitVerifiedGuestReview({
        booking,
        rating: reviewRating,
        comment: reviewComment,
      });
      setReviewComment('');
      setReviewSuccess('Thank you! Your verified review has been published.');
      await refreshCatalog();
    } catch (err) {
      setReviewError(err instanceof Error ? err.message : 'Unable to submit review.');
    } finally {
      setReviewBusy(false);
    }
  }

  if (!authReady || loading) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-sm text-[#525B54]">
        Loading reservation details...
      </div>
    );
  }

  if (!user) {
    return (
      <div className="max-w-xl mx-auto px-4 py-20 text-center">
        <h1 className="font-serif-display text-3xl text-[#1D231F] mb-3">Sign In to View Receipt</h1>
        <p className="text-sm text-[#525B54] mb-6">
          Guest reservation records and payment receipts are protected. Please sign in with the Google account used during booking.
        </p>
        <button
          type="button"
          onClick={() => signInWithGoogle()}
          className="px-5 py-2.5 bg-[#234232] text-white text-sm font-medium rounded-lg"
        >
          Sign In with Google
        </button>
      </div>
    );
  }

  if (!booking) {
    return (
      <div className="max-w-xl mx-auto px-4 py-20 text-center">
        <h1 className="font-serif-display text-3xl text-[#1D231F] mb-3">Reservation Not Found</h1>
        <p className="text-sm text-[#525B54] mb-6">
          No matching reservation was found under your account.
        </p>
        <Link to="/my-bookings" className="px-5 py-2.5 bg-[#234232] text-white text-sm rounded-lg">
          View My Stays
        </Link>
      </div>
    );
  }

  const isConfirmed =
    booking.bookingStatus === 'confirmed' ||
    booking.bookingStatus === 'checked_in' ||
    booking.bookingStatus === 'completed';

  const isFullyPaid = booking.paymentStatus === 'Paid' && booking.balanceDue === 0;
  const canSubmitManualProof =
    booking.bookingStatus !== 'cancelled' &&
    booking.bookingStatus !== 'completed' &&
    !isFullyPaid;
  const isReviewEligible = isBookingEligibleForReview(booking);
  const existingReview = reviews.find(
    (r) => r.bookingId === booking.id || r.id === `rev-${booking.id}`
  );

  const statusDisplayLabel =
    booking.bookingStatus === 'requested'
      ? 'Requested (Awaiting Host Review)'
      : booking.bookingStatus === 'pending'
      ? 'Reserved Hold (Pending Payment Verification)'
      : booking.bookingStatus;

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <div className="bg-white border border-[#E2DDD3] rounded-xl p-6 sm:p-10 space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-6 border-b border-[#E2DDD3]">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-[#525B54] mb-2">
              {isConfirmed ? (
                <CheckCircle2 className="w-4 h-4 text-[#234232]" aria-hidden="true" />
              ) : (
                <Clock className="w-4 h-4 text-[#8C6D46]" aria-hidden="true" />
              )}
              <span>Booking Reference: {booking.bookingCode}</span>
              {integrations.paymentMode !== 'live' && (
                <span className="px-2 py-0.5 bg-[#EFECE6] border border-[#E2DDD3] rounded text-[11px] text-[#8C6D46]">
                  Test Payments Mode
                </span>
              )}
            </div>
            <h1 className="font-serif-display text-3xl sm:text-4xl text-[#1D231F]">
              {booking.propertyName || booking.propertyId}
            </h1>
            <p className="text-xs text-[#525B54] mt-2 tabular-nums">
              Booking Status: <strong className="text-[#1D231F]">{statusDisplayLabel}</strong> · Payment Status:{' '}
              <strong className="text-[#1D231F]">{booking.paymentStatus}</strong>
            </p>
          </div>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-4 py-2 border border-[#E2DDD3] rounded-lg text-xs font-medium text-[#1D231F] hover:bg-[#EFECE6] print:hidden"
          >
            <Printer className="w-4 h-4" aria-hidden="true" />
            Print Receipt
          </button>
        </div>

        {/* Stay Summary */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm tabular-nums">
          <div>
            <p className="text-xs text-[#525B54]">Check-in</p>
            <p className="font-medium text-[#1D231F] mt-1">{booking.checkIn}</p>
          </div>
          <div>
            <p className="text-xs text-[#525B54]">Check-out</p>
            <p className="font-medium text-[#1D231F] mt-1">{booking.checkOut}</p>
          </div>
          <div>
            <p className="text-xs text-[#525B54]">Guests</p>
            <p className="font-medium text-[#1D231F] mt-1">
              {booking.guestsCount}
              {booking.adultsCount !== undefined ? ` (${booking.adultsCount}A / ${booking.childrenCount ?? 0}C)` : ''}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#525B54]">Payment Mode</p>
            <p className="font-medium text-[#1D231F] mt-1">
              {booking.paymentOption === 'full_payment' ? 'Full Payment' : 'Pre-Booking Token'}
            </p>
          </div>
        </div>

        {/* Location Privacy / Unlock Card */}
        {isFullyPaid && booking.locationUnlocked && booking.unlockedAddress ? (
          <div className="p-5 bg-[#F7F6F2] border border-[#234232]/40 rounded-xl space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[#234232] font-semibold text-sm">
                <MapPin className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Exact Location & Arrival Instructions Unlocked</span>
              </div>
              {booking.unlockedMapLink && (
                <a
                  href={booking.unlockedMapLink}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#234232] text-white rounded-lg font-medium hover:bg-[#1A3326]"
                >
                  Open Map
                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                </a>
              )}
            </div>
            <p className="text-sm font-medium text-[#1D231F]">{booking.unlockedAddress}</p>
            {booking.arrivalInstructions && (
              <p className="text-[#525B54] leading-relaxed">{booking.arrivalInstructions}</p>
            )}
          </div>
        ) : isFullyPaid ? (
          <div className="p-5 bg-[#F7F6F2] border border-[#234232]/30 rounded-xl flex items-start gap-3 text-xs">
            <CheckCircle2 className="w-4 h-4 text-[#234232] mt-0.5 shrink-0" aria-hidden="true" />
            <div>
              <p className="font-semibold text-[#1D231F]">100% Full Payment Verified</p>
              <p className="text-[#525B54] mt-1">
                Your payment is settled in full. The host is finalizing your arrival pin and gate note—use Fast Chat below if you need immediate directions.
              </p>
            </div>
          </div>
        ) : (
          <div className="p-5 bg-[#EFECE6] border border-[#E2DDD3] rounded-xl flex items-start gap-3 text-xs">
            <Lock className="w-4 h-4 text-[#8C6D46] mt-0.5 shrink-0" aria-hidden="true" />
            <div>
              <p className="font-semibold text-[#1D231F]">Exact Location Hidden Until Full Payment Verification</p>
              <p className="text-[#525B54] mt-1 leading-relaxed tabular-nums">
                For resident privacy, exact street address, gate PIN, and arrival directions stay locked until 100% full stay settlement (remaining balance: ₹
                {booking.balanceDue.toLocaleString('en-IN')}) is verified by the owner.
              </p>
            </div>
          </div>
        )}

        {/* Financials */}
        <div className="bg-[#F7F6F2] border border-[#E2DDD3] rounded-xl p-6 space-y-2.5 text-sm tabular-nums">
          <div className="flex justify-between text-[#525B54]">
            <span>Accommodation ({booking.nights} nights)</span>
            <span className="text-[#1D231F]">
              {(booking.accommodationSubtotal || 0) > 0
                ? `₹${(booking.accommodationSubtotal || 0).toLocaleString('en-IN')}`
                : 'Confirmed by owner'}
            </span>
          </div>
          {(booking.addonsTotal || 0) > 0 && (
            <div className="flex justify-between text-[#525B54]">
              <span>Add-on Experiences</span>
              <span className="text-[#1D231F]">₹{(booking.addonsTotal || 0).toLocaleString('en-IN')}</span>
            </div>
          )}
          {(booking.discountAmount || 0) > 0 && (
            <div className="flex justify-between text-[#234232]">
              <span>Full-Payment Discount</span>
              <span>-₹{(booking.discountAmount || 0).toLocaleString('en-IN')}</span>
            </div>
          )}
          <div className="pt-2.5 border-t border-[#E2DDD3] flex justify-between font-semibold text-[#1D231F]">
            <span>Total Booking Value</span>
            <span>₹{booking.totalPayable.toLocaleString('en-IN')}</span>
          </div>
          <div className="flex justify-between text-[#234232] font-medium">
            <span>Amount Paid (Verified)</span>
            <span>₹{booking.amountPaid.toLocaleString('en-IN')}</span>
          </div>
          <div className="flex justify-between text-[#1D231F] font-semibold">
            <span>Outstanding Balance</span>
            <span>₹{booking.balanceDue.toLocaleString('en-IN')}</span>
          </div>
        </div>

        {/* Manual Payment & Screenshot Proof Submission */}
        {canSubmitManualProof && (
          <div className="p-5 bg-[#EFECE6] border border-[#E2DDD3] rounded-xl space-y-3 text-xs print:hidden">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[#1D231F]">
                Manual Payment & Screenshot Upload (Owner Approval Required)
              </h2>
              <span className="text-[11px] text-[#8C6D46]">Held as Pending until verified</span>
            </div>

            <UpiPaymentQrCard
              settings={settings}
              amountDue={
                booking.amountPaid === 0 && booking.paymentOption === 'pre_booking' && payStage === 'recommended'
                  ? booking.tokenAmount || settings.preBookingTokenAmount
                  : booking.balanceDue
              }
              fallbackText="Request live UPI / bank transfer details via Fast Host Chat (40-min reply SLA) or Contact page, then upload your transfer proof below."
            />
            {booking.manualPaymentReference && (
              <p className="text-[#8C6D46] font-medium">
                Latest submitted ref: <span className="font-mono">{booking.manualPaymentReference}</span>
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setManualGateway('guest_manual_upi')}
                  className={`flex-1 h-9 rounded-lg border font-medium ${
                    manualGateway === 'guest_manual_upi'
                      ? 'bg-[#234232] text-white border-[#234232]'
                      : 'bg-white text-[#1D231F] border-[#E2DDD3]'
                  }`}
                >
                  UPI Transfer
                </button>
                <button
                  type="button"
                  onClick={() => setManualGateway('offline_bank')}
                  className={`flex-1 h-9 rounded-lg border font-medium ${
                    manualGateway === 'offline_bank'
                      ? 'bg-[#234232] text-white border-[#234232]'
                      : 'bg-white text-[#1D231F] border-[#E2DDD3]'
                  }`}
                >
                  Bank Transfer
                </button>
              </div>

              {booking.amountPaid === 0 && booking.paymentOption === 'pre_booking' && booking.balanceDue > 0 ? (
                <div className="flex gap-2 tabular-nums">
                  <button
                    type="button"
                    onClick={() => setPayStage('recommended')}
                    className={`flex-1 h-9 rounded-lg border font-medium ${
                      payStage === 'recommended'
                        ? 'bg-[#1D231F] text-white border-[#1D231F]'
                        : 'bg-white text-[#1D231F] border-[#E2DDD3]'
                    }`}
                  >
                    Token ₹{(booking.tokenAmount || settings.preBookingTokenAmount).toLocaleString('en-IN')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPayStage('full_balance')}
                    className={`flex-1 h-9 rounded-lg border font-medium ${
                      payStage === 'full_balance'
                        ? 'bg-[#1D231F] text-white border-[#1D231F]'
                        : 'bg-white text-[#1D231F] border-[#E2DDD3]'
                    }`}
                  >
                    Full ₹{booking.balanceDue.toLocaleString('en-IN')}
                  </button>
                </div>
              ) : (
                <div className="h-9 px-3 bg-white border border-[#E2DDD3] rounded-lg flex items-center justify-between tabular-nums">
                  <span className="text-[#525B54]">Remaining Balance</span>
                  <strong className="text-[#1D231F]">₹{booking.balanceDue.toLocaleString('en-IN')}</strong>
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={utrRef}
                onChange={(e) => setUtrRef(e.target.value)}
                placeholder="Enter UTR / Bank transaction ref"
                className="flex-1 min-w-[190px] h-9 px-3 bg-white border border-[#E2DDD3] rounded-lg text-xs"
              />
              <label className="inline-flex items-center gap-1.5 h-9 px-3 bg-white border border-[#E2DDD3] rounded-lg cursor-pointer hover:bg-[#F7F6F2]">
                <Upload className="w-3.5 h-3.5 text-[#234232]" aria-hidden="true" />
                <span>{uploadingShot ? 'Uploading...' : screenshotUrl ? 'Screenshot Ready' : 'Upload Screenshot'}</span>
                <input
                  type="file"
                  accept="image/*"
                  disabled={uploadingShot}
                  onChange={(e) => handleScreenshotUpload(e.target.files?.[0])}
                  className="sr-only"
                />
              </label>
              <button
                type="button"
                disabled={utrBusy || uploadingShot || (utrRef.trim().length < 4 && !screenshotUrl)}
                onClick={handleUtrSubmit}
                className="px-4 h-9 bg-[#234232] text-white rounded-lg font-medium disabled:opacity-50"
              >
                {utrBusy ? 'Submitting...' : 'Submit for Approval'}
              </button>
            </div>

            {screenshotUrl && (
              <div className="flex items-center gap-3 pt-1">
                <img
                  src={screenshotUrl}
                  alt="Uploaded payment proof"
                  className="w-16 h-12 object-cover rounded border border-[#E2DDD3]"
                />
                <span className="text-[#234232]">Payment screenshot attached and ready to submit.</span>
              </div>
            )}
            {utrError && <p className="text-red-700 font-medium">{utrError}</p>}
            {utrMsg && <p className="text-[#234232] font-medium">{utrMsg}</p>}
          </div>
        )}

        {/* Addons */}
        {addons.length > 0 && (
          <div>
            <h2 className="text-sm font-semibold text-[#1D231F] mb-3">Selected Add-on Services</h2>
            <div className="space-y-2">
              {addons.map((a) => (
                <div key={a.id} className="flex items-start justify-between gap-4 text-xs p-3 border border-[#E2DDD3] rounded-lg">
                  <div className="space-y-1">
                    <span className="font-medium text-[#1D231F]">{a.name} × {a.quantity}</span>
                    {a.occasionType && <p className="text-[#525B54]">Occasion: {a.occasionType} {a.occasionDate ? `(${a.occasionDate})` : ''}</p>}
                    {a.mealPreferences && <p className="text-[#525B54]">Meals ({a.chefGuestCount || 1} guests): {a.mealPreferences}</p>}
                    {a.dietaryNotes && <p className="text-[#525B54]">Dietary: {a.dietaryNotes}</p>}
                    {a.guestNote && <p className="text-[#525B54]">Note: {a.guestNote}</p>}
                    {a.referencePhotoUrl && (
                      <a href={a.referencePhotoUrl} target="_blank" rel="noreferrer" className="text-[#234232] underline inline-block">
                        View Decoration Reference Photo
                      </a>
                    )}
                  </div>
                  <div className="text-right tabular-nums shrink-0">
                    <p className="font-medium text-[#1D231F]">
                      {a.price > 0 ? `₹${a.price.toLocaleString('en-IN')}` : 'Rate by owner'}
                    </p>
                    <p className="text-[#8C6D46]">{a.approvalStatus.replace('_', ' ')}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Payment Receipts */}
        {payments.length > 0 && (
          <div>
            <h2 className="text-sm font-semibold text-[#1D231F] mb-3">Payment Ledger</h2>
            <div className="space-y-2">
              {payments.map((p) => (
                <div key={p.id} className="flex flex-wrap items-start justify-between gap-3 text-xs p-3 border border-[#E2DDD3] rounded-lg tabular-nums">
                  <div className="space-y-1">
                    <p className="font-medium text-[#1D231F]">
                      {p.receiptNumber ? `Receipt ${p.receiptNumber}` : `Payment ${p.id}`} · {p.gateway} ({p.paymentType})
                    </p>
                    <p className="text-[#525B54] font-mono">Txn / Ref: {p.transactionId}</p>
                    {p.screenshotUrl && (
                      <div className="flex items-center gap-2 pt-1">
                        <img
                          src={p.screenshotUrl}
                          alt="Payment proof"
                          className="w-12 h-9 object-cover rounded border border-[#E2DDD3]"
                        />
                        <a
                          href={p.screenshotUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[#234232] underline"
                        >
                          View Payment Screenshot
                          <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        </a>
                      </div>
                    )}
                    {p.status === 'Failed' && p.rejectionReason && (
                      <p className="text-red-700 font-medium">Rejected: {p.rejectionReason}</p>
                    )}
                  </div>
                  <div className="text-right">
                    <p className="font-semibold text-[#1D231F]">₹{p.amount.toLocaleString('en-IN')}</p>
                    <p
                      className={
                        p.status === 'Paid'
                          ? 'text-[#234232]'
                          : p.status === 'Failed'
                          ? 'text-red-700'
                          : 'text-[#8C6D46]'
                      }
                    >
                      {p.status === 'Pending'
                        ? 'Pending Manual Approval'
                        : p.status === 'Paid'
                        ? p.verifiedByOwner
                          ? 'Paid · Owner Verified'
                          : 'Paid · Gateway'
                        : 'Rejected'}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Refund History */}
        {refunds.length > 0 && (
          <div>
            <h2 className="text-sm font-semibold text-[#1D231F] mb-3">Cancellation & Refund Requests</h2>
            <div className="space-y-2">
              {refunds.map((r) => (
                <div key={r.id} className="p-3 border border-[#E2DDD3] rounded-lg text-xs space-y-1">
                  <div className="flex justify-between font-medium text-[#1D231F] tabular-nums">
                    <span>Refund Request ({r.status})</span>
                    <span>Eligible: ₹{r.eligibleAmount.toLocaleString('en-IN')}</span>
                  </div>
                  <p className="text-[#525B54]">{r.policySummary}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {cancelMessage && (
          <div className="p-4 bg-[#EFECE6] border border-[#E2DDD3] rounded-lg text-xs text-[#1D231F]">
            {cancelMessage}
          </div>
        )}

        {/* Verified Guest Stay Review */}
        {isReviewEligible && (
          <div className="p-5 bg-[#F7F6F2] border border-[#E2DDD3] rounded-xl space-y-3 print:hidden">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[#1D231F]">Verified Guest Stay Review</h2>
              <span className="text-[11px] text-[#234232] font-medium">Verified Booking · {booking.bookingCode}</span>
            </div>

            {existingReview ? (
              <div className="bg-white border border-[#E2DDD3] rounded-lg p-4 space-y-1.5 text-xs">
                <div className="flex items-center gap-1.5 font-semibold text-[#8C6D46] tabular-nums">
                  <Star className="w-3.5 h-3.5 fill-[#8C6D46] text-[#8C6D46]" aria-hidden="true" />
                  <span>{existingReview.rating} / 5 Rating Submitted</span>
                </div>
                <p className="text-sm text-[#1D231F]">“{existingReview.comment}”</p>
                <p className="text-[11px] text-[#525B54]">Published to property reviews.</p>
              </div>
            ) : (
              <form onSubmit={handleVerifiedReviewSubmit} className="space-y-3 text-xs">
                <p className="text-[#525B54]">
                  Share feedback from your verified stay at {booking.propertyName}. Your rating contributes directly to the property’s automatic average.
                </p>
                <div className="flex items-center gap-1.5">
                  {[1, 2, 3, 4, 5].map((starValue) => (
                    <button
                      key={starValue}
                      type="button"
                      onClick={() => setReviewRating(starValue)}
                      aria-label={`Rate ${starValue} out of 5 stars`}
                      className="p-1.5 rounded-md border border-[#E2DDD3] bg-white hover:bg-[#EFECE6]"
                    >
                      <Star
                        className={`w-4 h-4 ${
                          starValue <= reviewRating ? 'fill-[#8C6D46] text-[#8C6D46]' : 'text-[#525B54]/40'
                        }`}
                        aria-hidden="true"
                      />
                    </button>
                  ))}
                  <span className="ml-2 font-medium text-[#1D231F] tabular-nums">{reviewRating} / 5</span>
                </div>
                <textarea
                  rows={2}
                  value={reviewComment}
                  onChange={(e) => setReviewComment(e.target.value)}
                  placeholder="Write your verified stay review (minimum 5 characters)..."
                  className="w-full p-3 bg-white border border-[#E2DDD3] rounded-lg text-xs"
                />
                {reviewError && <p className="text-red-700 font-medium">{reviewError}</p>}
                {reviewSuccess && <p className="text-[#234232] font-medium">{reviewSuccess}</p>}
                <button
                  type="submit"
                  disabled={reviewBusy}
                  className="px-4 py-2 bg-[#234232] text-white rounded-lg font-medium hover:bg-[#1A3326] disabled:opacity-50"
                >
                  {reviewBusy ? 'Publishing...' : 'Submit Verified Review'}
                </button>
              </form>
            )}
          </div>
        )}

        {/* Actions */}
        <div className="pt-4 border-t border-[#E2DDD3] flex flex-wrap items-center justify-between gap-4 print:hidden">
          <Link to="/my-bookings" className="text-xs font-medium text-[#234232] hover:underline">
            View All My Reservations
          </Link>

          {booking.bookingStatus !== 'cancelled' && booking.bookingStatus !== 'completed' && (
            <button
              type="button"
              onClick={() => setShowCancelForm((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-4 py-2 border border-red-300 text-red-700 rounded-lg text-xs font-medium hover:bg-red-50"
            >
              <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
              Request Cancellation
            </button>
          )}
        </div>

        {showCancelForm && (
          <div className="p-5 bg-[#F7F6F2] border border-[#E2DDD3] rounded-xl space-y-3 print:hidden">
            <h3 className="text-sm font-semibold text-[#1D231F]">Submit Cancellation Request</h3>
            <p className="text-xs text-[#525B54]">
              {booking.paymentOption === 'pre_booking'
                ? 'Pre-booking tokens are non-refundable for voluntary cancellations, subject to applicable law.'
                : 'Full-payment bookings follow the configured cancellation window before check-in.'}
            </p>
            <textarea
              rows={2}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Please state your reason for cancellation..."
              className="w-full p-3 bg-white border border-[#E2DDD3] rounded-lg text-xs"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCancelForm(false)}
                className="px-4 py-2 text-xs border border-[#E2DDD3] rounded-lg"
              >
                Keep Booking
              </button>
              <button
                type="button"
                disabled={cancelling || cancelReason.trim().length < 5}
                onClick={handleCancelSubmit}
                className="px-4 py-2 text-xs bg-red-700 text-white rounded-lg disabled:opacity-50"
              >
                {cancelling ? 'Submitting...' : 'Confirm Cancellation'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

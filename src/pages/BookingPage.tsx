import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Clock,
  Info,
  Lock,
  Minus,
  Plus,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { UpiPaymentQrCard } from '../components/UpiPaymentQrCard';
import { useAuth } from '../context/AuthContext';
import { useCatalog } from '../context/CatalogContext';
import { uploadFileToStorage } from '../lib/firebase';
import {
  confirmBookingAfterRazorpay,
  createBookingWithHold,
  enumerateDates,
  fetchPropertyAvailability,
  logNotificationAttempt,
  submitGuestManualUpiReference,
} from '../lib/firestoreService';
import type {
  AvailabilitySlot,
  BlockedDate,
  Booking,
  PaymentOption,
  SelectedAddonInput,
  ServerQuoteResponse,
} from '../types/vanora';

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open: () => void };
  }
}

function loadRazorpayScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (window.Razorpay) {
      resolve(true);
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

function isDecorationAddon(id: string, name: string): boolean {
  const lower = `${id} ${name}`.toLowerCase();
  return lower.includes('decor') || lower.includes('birthday') || lower.includes('anniversary') || lower.includes('theme');
}

function isChefAddon(id: string, name: string): boolean {
  return `${id} ${name}`.toLowerCase().includes('chef');
}

export function BookingPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user, signInWithGoogle, getIdToken } = useAuth();
  const { properties, addons, pricingRules, settings, integrations } = useCatalog();

  const activeProperties = properties.filter((p) => p.isActive);
  const todayIso = new Date().toISOString().slice(0, 10);
  const tomorrowIso = new Date(Date.now() + 86400000).toISOString().slice(0, 10);

  const [destinationFilter, setDestinationFilter] = useState<'all' | 'Dehradun' | 'Gurgaon'>(() => {
    const destParam = searchParams.get('destination');
    if (destParam === 'Dehradun' || destParam === 'Gurgaon') return destParam;
    return 'all';
  });

  const [propertyId, setPropertyId] = useState(
    searchParams.get('propertyId') || activeProperties[0]?.id || 'vanora-dehradun'
  );
  const [checkIn, setCheckIn] = useState(searchParams.get('checkIn') || todayIso);
  const [checkOut, setCheckOut] = useState(searchParams.get('checkOut') || tomorrowIso);
  const initialAdults = Math.max(1, Number(searchParams.get('adults') || 2) || 2);
  const initialChildren = Math.max(0, Number(searchParams.get('children') || 0) || 0);
  const [adultsCount, setAdultsCount] = useState(initialAdults);
  const [childrenCount, setChildrenCount] = useState(initialChildren);
  const [adultsInput, setAdultsInput] = useState(String(initialAdults));
  const [childrenInput, setChildrenInput] = useState(String(initialChildren));
  const [guestsCount, setGuestsCount] = useState(
    Math.max(1, Number(searchParams.get('guests') || initialAdults + initialChildren) || initialAdults + initialChildren)
  );
  const [paymentOption, setPaymentOption] = useState<PaymentOption>('pre_booking');

  const [selectedAddons, setSelectedAddons] = useState<Record<string, SelectedAddonInput>>({});
  const [uploadingAddonId, setUploadingAddonId] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState('');

  const [guestName, setGuestName] = useState(searchParams.get('name') || user?.displayName || '');
  const [guestEmail, setGuestEmail] = useState(searchParams.get('email') || user?.email || '');
  const [guestPhone, setGuestPhone] = useState(searchParams.get('phone') || '');
  const [guestCity, setGuestCity] = useState('');
  const [specialRequests, setSpecialRequests] = useState('');
  const [acceptedPolicies, setAcceptedPolicies] = useState(false);
  const [acceptedTokenRule, setAcceptedTokenRule] = useState(false);

  const [slots, setSlots] = useState<AvailabilitySlot[]>([]);
  const [blockedDates, setBlockedDates] = useState<BlockedDate[]>([]);
  const [quote, setQuote] = useState<ServerQuoteResponse | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [checkoutError, setCheckoutError] = useState('');
  const [createdHold, setCreatedHold] = useState<{
    bookingId: string;
    bookingCode: string;
    expiresAt: number;
    mode: 'hold' | 'request';
    razorpayConfigMissing?: boolean;
  } | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState<number>(0);

  // Checkout verification method & manual payment proof state
  const [checkoutMethod, setCheckoutMethod] = useState<'manual_proof' | 'online_test' | 'request_only'>('manual_proof');
  const [manualGateway, setManualGateway] = useState<'guest_manual_upi' | 'offline_bank'>('guest_manual_upi');
  const [utrRef, setUtrRef] = useState('');
  const [paymentScreenshotUrl, setPaymentScreenshotUrl] = useState('');
  const [uploadingPaymentShot, setUploadingPaymentShot] = useState(false);
  const [utrSubmitted, setUtrSubmitted] = useState(false);
  const [utrBusy, setUtrBusy] = useState(false);

  const property = useMemo(
    () => activeProperties.find((p) => p.id === propertyId) || activeProperties[0],
    [activeProperties, propertyId]
  );

  useEffect(() => {
    document.title = 'Booking & Availability – Vanora Stays';
  }, []);

  useEffect(() => {
    if (destinationFilter !== 'all') {
      const match = activeProperties.find((p) =>
        (p.city || p.location || p.name).toLowerCase().includes(destinationFilter.toLowerCase())
      );
      if (match && match.id !== propertyId) {
        setPropertyId(match.id);
      }
    }
  }, [destinationFilter, activeProperties, propertyId]);

  useEffect(() => {
    if (user) {
      if (!guestName && user.displayName) setGuestName(user.displayName);
      if (!guestEmail && user.email) setGuestEmail(user.email);
    }
  }, [user, guestName, guestEmail]);

  useEffect(() => {
    if (!property) return;
    fetchPropertyAvailability(property.id)
      .then((res) => {
        setSlots(res.slots);
        setBlockedDates(res.blockedDates);
      })
      .catch(() => {});
  }, [property]);

  useEffect(() => {
    if (!createdHold || createdHold.mode === 'request') return;
    const interval = setInterval(() => {
      const secs = Math.max(0, Math.floor((createdHold.expiresAt - Date.now()) / 1000));
      setRemainingSeconds(secs);
    }, 1000);
    return () => clearInterval(interval);
  }, [createdHold]);

  const stayDates = useMemo(() => enumerateDates(checkIn, checkOut), [checkIn, checkOut]);

  const conflictingDates = useMemo(() => {
    const nowMs = Date.now();
    return stayDates.filter((d) => {
      const slot = slots.find((s) => s.date === d);
      if (slot && slot.status !== 'available') {
        const expired = slot.status === 'pending' && slot.holdExpiresAt && slot.holdExpiresAt < nowMs;
        if (!expired) return true;
      }
      return blockedDates.some((b) => d >= b.startDate && d < b.endDate);
    });
  }, [stayDates, slots, blockedDates]);

  const propertyAddons = useMemo(
    () =>
      addons.filter(
        (a) =>
          a.isAvailable &&
          (!a.propertyIds || a.propertyIds.length === 0 || (property && a.propertyIds.includes(property.id)))
      ),
    [addons, property]
  );

  // Sync guest counts safely (clamps to property maxGuests and resets stale holds)
  function updateGuestSplit(nextAdults: number, nextChildren: number) {
    const maxG = Math.max(1, property?.maxGuests || 8);
    const safeAdults = Math.max(1, Math.min(maxG, Math.floor(Number.isFinite(nextAdults) ? nextAdults : 1)));
    const safeChildren = Math.max(0, Math.min(maxG - safeAdults, Math.floor(Number.isFinite(nextChildren) ? nextChildren : 0)));
    setAdultsCount(safeAdults);
    setChildrenCount(safeChildren);
    setAdultsInput(String(safeAdults));
    setChildrenInput(String(safeChildren));
    setGuestsCount(safeAdults + safeChildren);
    setCreatedHold(null);
  }

  function handleAdultsInputChange(raw: string) {
    const digits = raw.replace(/[^\d]/g, '');
    setAdultsInput(digits);
    if (digits === '') return;
    const parsed = parseInt(digits, 10);
    if (!Number.isNaN(parsed) && parsed >= 1) {
      const maxG = Math.max(1, property?.maxGuests || 8);
      const safeAdults = Math.min(maxG, parsed);
      const safeChildren = Math.min(maxG - safeAdults, childrenCount);
      setAdultsCount(safeAdults);
      setChildrenCount(safeChildren);
      if (safeChildren !== childrenCount) setChildrenInput(String(safeChildren));
      setGuestsCount(safeAdults + safeChildren);
      setCreatedHold(null);
    }
  }

  function handleChildrenInputChange(raw: string) {
    const digits = raw.replace(/[^\d]/g, '');
    setChildrenInput(digits);
    if (digits === '') return;
    const parsed = parseInt(digits, 10);
    if (!Number.isNaN(parsed) && parsed >= 0) {
      const maxG = Math.max(1, property?.maxGuests || 8);
      const safeChildren = Math.min(Math.max(0, maxG - adultsCount), parsed);
      setChildrenCount(safeChildren);
      setGuestsCount(adultsCount + safeChildren);
      setCreatedHold(null);
    }
  }

  useEffect(() => {
    if (!property) return;
    const maxG = Math.max(1, property.maxGuests || 8);
    if (adultsCount + childrenCount > maxG || adultsCount < 1) {
      const safeAdults = Math.max(1, Math.min(maxG, adultsCount));
      const safeChildren = Math.max(0, Math.min(maxG - safeAdults, childrenCount));
      setAdultsCount(safeAdults);
      setChildrenCount(safeChildren);
      setAdultsInput(String(safeAdults));
      setChildrenInput(String(safeChildren));
      setGuestsCount(safeAdults + safeChildren);
    }
  }, [property, adultsCount, childrenCount]);

  // Authoritative server-side quote calculation (with static-hosting fallback for manual/enquiry flow)
  useEffect(() => {
    if (!property || stayDates.length === 0) {
      setQuote(null);
      return;
    }
    let cancelled = false;
    setQuoteLoading(true);
    setQuoteError('');

    const computeStaticFallbackQuote = (): ServerQuoteResponse => {
      const activeRules = pricingRules.filter((r) => r.propertyId === property.id && r.isActive);
      const baseRate = Math.max(0, Number(property.baseNightlyRate || 0));
      const weekendRate = Math.max(0, Number(property.weekendNightlyRate ?? baseRate));
      const cleaningFee = Math.max(0, Number(property.cleaningFee || 0));

      const nightlyBreakdown = stayDates.map((dateStr) => {
        const rule = activeRules.find((r) => dateStr >= r.startDate && dateStr <= r.endDate);
        if (rule) {
          return { date: dateStr, rate: Math.max(0, Number(rule.nightlyRate)), ruleLabel: rule.label };
        }
        const day = new Date(`${dateStr}T00:00:00Z`).getUTCDay();
        const isWeekend = day === 5 || day === 6;
        return {
          date: dateStr,
          rate: isWeekend ? weekendRate : baseRate,
          ruleLabel: isWeekend && weekendRate !== baseRate ? 'Weekend Rate' : 'Standard Rate',
        };
      });

      const accommodationSubtotal = nightlyBreakdown.reduce((sum, n) => sum + n.rate, 0);
      const catalogMap = new Map(addons.map((a) => [a.id, a]));
      const addonLineItems = Object.values(selectedAddons)
        .map((sel) => {
          const addon = catalogMap.get(sel.addonId);
          if (!addon || !addon.isAvailable) return null;
          const qty = Math.max(1, Math.min(20, Number(sel.quantity || 1)));
          const unitPrice = Math.max(0, Number(addon.price || 0));
          let lineTotal = unitPrice * qty;
          if (addon.pricingUnit === 'per_night') lineTotal = unitPrice * stayDates.length * qty;
          else if (addon.pricingUnit === 'per_person') lineTotal = unitPrice * guestsCount * qty;
          return {
            addonId: addon.id,
            name: addon.name,
            unitPrice,
            quantity: qty,
            lineTotal,
            requiresApproval: Boolean(addon.requiresApproval || unitPrice === 0),
            guestNote: sel.guestNote ? String(sel.guestNote).slice(0, 400) : undefined,
          };
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x));

      const addonsSubtotal = addonLineItems.reduce((sum, item) => sum + item.lineTotal, 0);
      const hasPendingAddonPricing = addonLineItems.some((item) => item.unitPrice === 0);
      const configuredToken = Math.max(0, Number(settings.preBookingTokenAmount ?? 999));
      const configuredDiscount = Math.max(0, Number(settings.fullPaymentDiscount ?? 1000));
      const holdMinutes = Math.max(5, Math.min(60, Number(settings.holdExpiryMinutes ?? 15)));
      const grossBeforeDiscount = accommodationSubtotal + cleaningFee + addonsSubtotal;
      const discountAmount =
        paymentOption === 'full_payment' ? Math.min(configuredDiscount, accommodationSubtotal) : 0;
      const totalPayable = Math.max(0, grossBeforeDiscount - discountAmount);
      const tokenAmount = paymentOption === 'pre_booking' ? Math.min(configuredToken, totalPayable) : 0;
      const dueNow = paymentOption === 'full_payment' ? totalPayable : tokenAmount;

      return {
        propertyId: property.id,
        checkIn,
        checkOut,
        nights: stayDates.length,
        guestsCount,
        paymentOption,
        nightlyBreakdown,
        accommodationSubtotal,
        cleaningFee,
        addonsSubtotal,
        hasPendingAddonPricing,
        addonLineItems,
        discountAmount,
        totalPayable,
        tokenAmount,
        dueNow,
        balanceAtProperty: Math.max(0, totalPayable - dueNow),
        expiresAt: Date.now() + holdMinutes * 60 * 1000,
        quoteSignature: 'static-fallback',
      };
    };

    fetch('/api/bookings/quote', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        property: {
          id: property.id,
          baseNightlyRate: property.baseNightlyRate,
          weekendNightlyRate: property.weekendNightlyRate,
          cleaningFee: property.cleaningFee || 0,
          maxGuests: property.maxGuests,
        },
        pricingRules: pricingRules.filter((r) => r.propertyId === property.id),
        addonsCatalog: addons,
        selectedAddons: Object.values(selectedAddons),
        settings,
        checkIn,
        checkOut,
        guestsCount,
        paymentOption,
      }),
    })
      .then(async (r) => {
        const isJson = r.headers.get('content-type')?.includes('application/json');
        if (!isJson && (r.status === 404 || r.ok)) {
          if (!cancelled) setQuote(computeStaticFallbackQuote());
          return;
        }
        const data = await r.json();
        if (!r.ok) throw new Error(data.error || 'Could not compute pricing quote.');
        if (!cancelled) setQuote(data as ServerQuoteResponse);
      })
      .catch((err) => {
        if (err instanceof TypeError || (err instanceof Error && err.message.includes('Unexpected token'))) {
          if (!cancelled) setQuote(computeStaticFallbackQuote());
          return;
        }
        if (!cancelled) setQuoteError(err instanceof Error ? err.message : 'Quote calculation failed.');
      })
      .finally(() => {
        if (!cancelled) setQuoteLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [property, checkIn, checkOut, guestsCount, paymentOption, selectedAddons, pricingRules, addons, settings, stayDates]);

  function toggleAddon(addonId: string) {
    setSelectedAddons((prev) => {
      const next = { ...prev };
      if (next[addonId]) {
        delete next[addonId];
      } else {
        next[addonId] = {
          addonId,
          quantity: 1,
          guestNote: '',
          chefGuestCount: guestsCount,
        };
      }
      return next;
    });
  }

  function updateAddonField(addonId: string, patch: Partial<SelectedAddonInput>) {
    setSelectedAddons((prev) => ({
      ...prev,
      [addonId]: { ...(prev[addonId] || { addonId, quantity: 1 }), ...patch },
    }));
  }

  async function handleDecorationPhotoUpload(addonId: string, file: File | undefined) {
    if (!file) return;
    setUploadError('');
    setUploadingAddonId(addonId);
    try {
      const url = await uploadFileToStorage('decoration-references', file);
      updateAddonField(addonId, { referencePhotoUrl: url });
    } catch {
      setUploadError('Photo upload requires active Firebase Storage rules; you may paste an image link instead.');
    } finally {
      setUploadingAddonId(null);
    }
  }

  async function handlePaymentScreenshotUpload(file: File | undefined) {
    if (!file) return;
    setCheckoutError('');
    if (file.size > 8 * 1024 * 1024) {
      setCheckoutError('Payment screenshot must be 8 MB or smaller.');
      return;
    }
    setUploadingPaymentShot(true);
    try {
      const url = await uploadFileToStorage('payment-screenshots', file);
      setPaymentScreenshotUrl(url);
    } catch (err) {
      const detail = err instanceof Error ? err.message : '';
      setCheckoutError(
        detail
          ? `Screenshot upload failed (${detail}). Please enter your UTR / transaction reference or try a smaller image.`
          : 'Screenshot upload failed; please check your connection or provide your UTR/transaction reference.'
      );
    } finally {
      setUploadingPaymentShot(false);
    }
  }

  async function dispatchBookingNotification(
    bookingId: string,
    bookingCode: string,
    phone: string,
    email: string,
    amountPaid: number,
    balanceDue: number
  ) {
    try {
      const idToken = await getIdToken();
      if (!idToken) return;
      const msg = `Vanora Stays Reservation ${bookingCode}: Check-in ${checkIn}, Check-out ${checkOut}. Paid: ₹${amountPaid}. Balance at property: ₹${balanceDue}.`;
      const resp = await fetch('/api/notifications/dispatch', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          channel: 'whatsapp',
          triggerType: 'booking_confirmation',
          recipientPhone: phone,
          recipientEmail: email,
          message: msg,
        }),
      });
      const result = (await resp.json()) as {
        status: 'sent' | 'pending_manual' | 'failed' | 'not_configured';
        providerMessageId?: string;
        errorDetail?: string;
      };
      await logNotificationAttempt({
        bookingId,
        channel: 'whatsapp',
        triggerType: 'booking_confirmation',
        recipient: phone,
        messagePreview: msg,
        status: result.status,
        providerMessageId: result.providerMessageId,
        errorDetail: result.errorDetail,
      });
    } catch {
      // Do not block checkout confirmation if notification logging fails
    }
  }

  async function handleBookingSubmit(mode: 'hold' | 'request') {
    setCheckoutError('');
    if (!property || !quote) {
      setCheckoutError('Select valid check-in and check-out dates first.');
      return;
    }
    if (conflictingDates.length > 0) {
      setCheckoutError(`Unavailable dates selected: ${conflictingDates.join(', ')}.`);
      return;
    }
    if (!user) {
      setCheckoutError('Please sign in with Google to submit your reservation.');
      return;
    }
    if (!guestName.trim() || !guestEmail.trim() || guestPhone.trim().length < 8) {
      setCheckoutError('Please complete your full name, email, and valid phone number.');
      return;
    }
    if (!acceptedPolicies) {
      setCheckoutError('Please accept the Cancellation Policy, Privacy Policy, and Terms & Conditions.');
      return;
    }
    if (mode === 'hold' && paymentOption === 'pre_booking' && !acceptedTokenRule) {
      setCheckoutError('Please confirm that you understand the Pre-Booking token condition.');
      return;
    }

    if (
      mode === 'hold' &&
      checkoutMethod === 'manual_proof' &&
      utrRef.trim().length < 4 &&
      !paymentScreenshotUrl.trim()
    ) {
      setCheckoutError('Please enter your UPI / bank transaction reference or upload your payment screenshot.');
      return;
    }

    setSubmitting(true);
    try {
      let holdInfo = createdHold;
      if (!holdInfo) {
        const res = await createBookingWithHold({
          property,
          quote,
          guestName,
          guestEmail,
          guestPhone,
          guestCity,
          adultsCount,
          childrenCount,
          specialRequests,
          acceptedTokenNonRefundable: paymentOption === 'pre_booking' ? acceptedTokenRule : true,
          acceptedPolicies,
          selectedAddonDetails: selectedAddons,
          mode,
        });
        holdInfo = {
          bookingId: res.bookingId,
          bookingCode: res.bookingCode,
          expiresAt: quote.expiresAt,
          mode,
        };
        setCreatedHold(holdInfo);
        setRemainingSeconds(Math.max(0, Math.floor((quote.expiresAt - Date.now()) / 1000)));
      }

      if (mode === 'hold' && checkoutMethod === 'manual_proof') {
        const dueAmount = quote.dueNow > 0 ? quote.dueNow : settings.preBookingTokenAmount || 999;
        const minimalBooking = {
          id: holdInfo.bookingId,
          bookingCode: holdInfo.bookingCode,
          paymentOption,
          tokenAmount: quote.tokenAmount,
          totalPayable: quote.totalPayable,
          amountPaid: 0,
        } as Booking;

        await submitGuestManualUpiReference({
          booking: minimalBooking,
          utrRef,
          amount: dueAmount,
          gateway: manualGateway,
          paymentType: paymentOption === 'full_payment' ? 'full' : 'token',
          screenshotUrl: paymentScreenshotUrl,
        });

        await dispatchBookingNotification(
          holdInfo.bookingId,
          holdInfo.bookingCode,
          guestPhone,
          guestEmail,
          0,
          quote.totalPayable
        );
        navigate(`/booking/confirmation/${holdInfo.bookingId}`);
        return;
      }

      // If guest submitted a pure Reservation Request OR dueNow is 0
      if (mode === 'request' || quote.dueNow <= 0) {
        await dispatchBookingNotification(
          holdInfo.bookingId,
          holdInfo.bookingCode,
          guestPhone,
          guestEmail,
          0,
          quote.totalPayable
        );
        navigate(`/booking/confirmation/${holdInfo.bookingId}`);
        return;
      }

      const idToken = await getIdToken();
      if (!idToken) throw new Error('Authentication session expired. Please sign in again.');

      const quoteCore = {
        propertyId: quote.propertyId,
        checkIn: quote.checkIn,
        checkOut: quote.checkOut,
        nights: quote.nights,
        guestsCount: quote.guestsCount,
        paymentOption: quote.paymentOption,
        totalPayable: quote.totalPayable,
        dueNow: quote.dueNow,
        balanceAtProperty: quote.balanceAtProperty,
        tokenAmount: quote.tokenAmount,
        discountAmount: quote.discountAmount,
        expiresAt: quote.expiresAt,
      };

      const orderResp = await fetch('/api/payments/create-order', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          bookingId: holdInfo.bookingId,
          bookingCode: holdInfo.bookingCode,
          quoteCore,
          quoteSignature: quote.quoteSignature,
        }),
      });

      const isJson = orderResp.headers.get('content-type')?.includes('application/json');
      if (!isJson) {
        setCreatedHold({ ...holdInfo, razorpayConfigMissing: true });
        setSubmitting(false);
        return;
      }

      const orderData = await orderResp.json();
      if (
        (orderResp.status === 503 && orderData.code === 'RAZORPAY_NOT_CONFIGURED') ||
        (orderResp.status === 403 && orderData.code === 'TEST_PAYMENTS_ONLY')
      ) {
        setCheckoutError(orderData.error || orderData.message || '');
        setCreatedHold({ ...holdInfo, razorpayConfigMissing: true });
        setSubmitting(false);
        return;
      }

      if (!orderResp.ok) {
        throw new Error(orderData.error || 'Could not initialize payment order.');
      }

      const loaded = await loadRazorpayScript();
      if (!loaded || !window.Razorpay) {
        throw new Error('Could not load Razorpay checkout script.');
      }

      const rzp = new window.Razorpay({
        key: orderData.keyId,
        amount: orderData.amount,
        currency: orderData.currency,
        name: 'Vanora Stays',
        description: `${property.name} (${holdInfo.bookingCode})`,
        order_id: orderData.orderId,
        prefill: {
          name: guestName,
          email: guestEmail,
          contact: guestPhone,
        },
        theme: { color: '#234232' },
        handler: async (response: {
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
        }) => {
          try {
            const verifyResp = await fetch('/api/payments/verify', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${idToken}`,
              },
              body: JSON.stringify({
                bookingId: holdInfo!.bookingId,
                amount: quote.dueNow,
                ...response,
              }),
            });
            const verifyIsJson = verifyResp.headers.get('content-type')?.includes('application/json');
            if (!verifyIsJson) {
              throw new Error('Payment verification endpoint returned an unexpected response. Contact the host with your Razorpay Payment ID.');
            }
            const verifyData = await verifyResp.json();
            if (!verifyResp.ok || !verifyData.verified) {
              throw new Error(verifyData.error || 'Payment verification failed.');
            }

            await confirmBookingAfterRazorpay({
              bookingId: holdInfo!.bookingId,
              propertyId: property.id,
              checkIn: quote.checkIn,
              checkOut: quote.checkOut,
              paymentOption: quote.paymentOption,
              totalPayable: quote.totalPayable,
              amountPaidNow: quote.dueNow,
              razorpayOrderId: verifyData.razorpayOrderId,
              razorpayPaymentId: verifyData.razorpayPaymentId,
              receiptNumber: verifyData.receiptNumber,
            });

            await dispatchBookingNotification(
              holdInfo!.bookingId,
              holdInfo!.bookingCode,
              guestPhone,
              guestEmail,
              quote.dueNow,
              quote.balanceAtProperty
            );

            navigate(`/booking/confirmation/${holdInfo!.bookingId}`);
          } catch (err) {
            setCheckoutError(err instanceof Error ? err.message : 'Payment verification failed.');
            setSubmitting(false);
          }
        },
        modal: {
          ondismiss: () => {
            setSubmitting(false);
          },
        },
      });

      rzp.open();
    } catch (err) {
      setCheckoutError(err instanceof Error ? err.message : 'Unable to complete booking.');
      setSubmitting(false);
    }
  }

  async function handleSubmitUtr() {
    if (!createdHold || !property || !quote) return;
    setCheckoutError('');
    setUtrBusy(true);
    try {
      const minimalBooking = {
        id: createdHold.bookingId,
        bookingCode: createdHold.bookingCode,
        paymentOption,
        tokenAmount: quote.tokenAmount,
        totalPayable: quote.totalPayable,
      } as Booking;

      await submitGuestManualUpiReference({
        booking: minimalBooking,
        utrRef,
        amount: quote.dueNow > 0 ? quote.dueNow : settings.preBookingTokenAmount,
        gateway: manualGateway,
        paymentType: paymentOption === 'full_payment' ? 'full' : 'token',
        screenshotUrl: paymentScreenshotUrl,
      });
      setUtrSubmitted(true);
    } catch (err) {
      setCheckoutError(err instanceof Error ? err.message : 'Could not record payment reference.');
    } finally {
      setUtrBusy(false);
    }
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 lg:py-14">
      <div className="max-w-3xl mb-8">
        <p className="text-xs font-medium text-[#525B54] mb-2">Direct Reservation Engine</p>
        <h1 className="font-serif-display text-4xl sm:text-5xl text-[#1D231F] mb-3">
          Booking & Availability
        </h1>
        <p className="text-sm text-[#525B54]">
          Select your destination in Dehradun or Gurgaon, check real-time calendar availability, customize experiences, and submit your stay for verification.
        </p>

        {integrations.paymentMode !== 'live' && (
          <div className="mt-4 p-3.5 bg-[#EFECE6] border border-[#8C6D46]/40 rounded-xl flex items-start gap-2.5 text-xs text-[#1D231F]">
            <Info className="w-4 h-4 text-[#8C6D46] shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <strong>Test Payments Only Mode:</strong>{' '}
              {integrations.liveKeysBlocked
                ? 'A live Razorpay key was detected on the server, so online checkout is paused in Test-Only safety mode until test keys (rzp_test_*) are configured or live payments are enabled. Please use Manual UPI / Bank transfer with screenshot upload below.'
                : 'Online card/gateway charges run exclusively in Test/Sandbox mode until verification is complete. Manual UPI / Bank transfer with screenshot upload is active for owner approval.'}
            </div>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
        {/* Left Form Steps */}
        <div className="lg:col-span-7 space-y-8">
          {/* 1. Location, Property, Dates & Guests */}
          <section className="bg-white border border-[#E2DDD3] rounded-xl p-6 sm:p-8 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-serif-display text-2xl text-[#1D231F]">01. Destination, Property & Dates</h2>
              <div className="inline-flex p-1 bg-[#EFECE6] rounded-lg text-xs">
                {(['all', 'Dehradun', 'Gurgaon'] as const).map((loc) => (
                  <button
                    key={loc}
                    type="button"
                    onClick={() => setDestinationFilter(loc)}
                    className={`px-3 py-1 rounded-md font-medium ${
                      destinationFilter === loc ? 'bg-white text-[#1D231F] shadow-sm' : 'text-[#525B54]'
                    }`}
                  >
                    {loc === 'all' ? 'All' : loc}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label htmlFor="bk-property" className="block text-xs font-medium text-[#525B54] mb-1.5">
                  Residence
                </label>
                <select
                  id="bk-property"
                  value={propertyId}
                  onChange={(e) => {
                    setPropertyId(e.target.value);
                    setCreatedHold(null);
                  }}
                  className="w-full h-11 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg text-sm text-[#1D231F]"
                >
                  {activeProperties.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} — {p.baseNightlyRate > 0 ? `₹${p.baseNightlyRate.toLocaleString('en-IN')}/night` : 'Tariff confirmed by owner'} · Max {p.maxGuests} guests
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="bk-checkin" className="block text-xs font-medium text-[#525B54] mb-1.5">
                  Check-in Date
                </label>
                <input
                  id="bk-checkin"
                  type="date"
                  value={checkIn}
                  min={todayIso}
                  onChange={(e) => {
                    setCheckIn(e.target.value);
                    setCreatedHold(null);
                  }}
                  className="w-full h-11 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg text-sm tabular-nums"
                />
              </div>

              <div>
                <label htmlFor="bk-checkout" className="block text-xs font-medium text-[#525B54] mb-1.5">
                  Check-out Date
                </label>
                <input
                  id="bk-checkout"
                  type="date"
                  value={checkOut}
                  min={checkIn || todayIso}
                  onChange={(e) => {
                    setCheckOut(e.target.value);
                    setCreatedHold(null);
                  }}
                  className="w-full h-11 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg text-sm tabular-nums"
                />
              </div>

              <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="bk-adults" className="block text-xs font-medium text-[#525B54] mb-1.5">
                    Adults
                  </label>
                  <div className="flex items-center h-11 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg overflow-hidden">
                    <button
                      type="button"
                      onClick={() => updateGuestSplit(adultsCount - 1, childrenCount)}
                      disabled={adultsCount <= 1}
                      aria-label="Decrease adults"
                      className="w-10 h-full flex items-center justify-center text-[#1D231F] hover:bg-[#EFECE6] disabled:opacity-35 shrink-0"
                    >
                      <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <input
                      id="bk-adults"
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      value={adultsInput}
                      onChange={(e) => handleAdultsInputChange(e.target.value)}
                      onBlur={() => updateGuestSplit(adultsInput === '' ? adultsCount : parseInt(adultsInput, 10), childrenCount)}
                      className="w-full h-full bg-transparent text-center text-sm font-medium tabular-nums focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => updateGuestSplit(adultsCount + 1, childrenCount)}
                      disabled={adultsCount + childrenCount >= (property?.maxGuests || 8)}
                      aria-label="Increase adults"
                      className="w-10 h-full flex items-center justify-center text-[#1D231F] hover:bg-[#EFECE6] disabled:opacity-35 shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
                <div>
                  <label htmlFor="bk-children" className="block text-xs font-medium text-[#525B54] mb-1.5">
                    Children
                  </label>
                  <div className="flex items-center h-11 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg overflow-hidden">
                    <button
                      type="button"
                      onClick={() => updateGuestSplit(adultsCount, childrenCount - 1)}
                      disabled={childrenCount <= 0}
                      aria-label="Decrease children"
                      className="w-10 h-full flex items-center justify-center text-[#1D231F] hover:bg-[#EFECE6] disabled:opacity-35 shrink-0"
                    >
                      <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <input
                      id="bk-children"
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      value={childrenInput}
                      onChange={(e) => handleChildrenInputChange(e.target.value)}
                      onBlur={() => updateGuestSplit(adultsCount, childrenInput === '' ? 0 : parseInt(childrenInput, 10))}
                      className="w-full h-full bg-transparent text-center text-sm font-medium tabular-nums focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => updateGuestSplit(adultsCount, childrenCount + 1)}
                      disabled={adultsCount + childrenCount >= (property?.maxGuests || 8)}
                      aria-label="Increase children"
                      className="w-10 h-full flex items-center justify-center text-[#1D231F] hover:bg-[#EFECE6] disabled:opacity-35 shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#525B54] mb-1.5">
                    Total Guests (Max {property?.maxGuests || 8})
                  </label>
                  <div className="h-11 px-3 rounded-lg border border-[#E2DDD3] bg-[#EFECE6]/60 flex items-center justify-between text-sm font-medium tabular-nums">
                    <span>
                      {guestsCount} {guestsCount === 1 ? 'Guest' : 'Guests'}
                    </span>
                    {guestsCount >= (property?.maxGuests || 8) && (
                      <span className="text-[11px] font-normal text-[#8C6D46]">Max reached</span>
                    )}
                  </div>
                </div>
              </div>

              <div className="sm:col-span-2">
                <div className="w-full h-11 px-3 rounded-lg border border-[#E2DDD3] bg-[#F7F6F2] flex items-center gap-2 text-xs">
                  <Calendar className="w-4 h-4 text-[#234232]" aria-hidden="true" />
                  {stayDates.length === 0 ? (
                    <span className="text-[#8C6D46]">Select valid check-out date</span>
                  ) : conflictingDates.length > 0 ? (
                    <span className="text-red-700 font-medium">
                      Unavailable on {conflictingDates.join(', ')}
                    </span>
                  ) : (
                    <span className="text-[#234232] font-medium">
                      Available · {stayDates.length} {stayDates.length === 1 ? 'night' : 'nights'}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </section>

          {/* 2. Add-on Services */}
          <section className="bg-white border border-[#E2DDD3] rounded-xl p-6 sm:p-8 space-y-4">
            <div>
              <h2 className="font-serif-display text-2xl text-[#1D231F]">02. Optional Add-on Services</h2>
              <p className="text-xs text-[#525B54] mt-1">
                Select multiple add-ons. Upload celebration inspiration photos or enter Private Chef preferences where applicable.
              </p>
            </div>

            {uploadError && <p className="text-xs text-[#8C6D46]">{uploadError}</p>}

            <div className="space-y-3">
              {propertyAddons.map((addon) => {
                const selected = selectedAddons[addon.id];
                const isChecked = Boolean(selected);
                const isDecor = isDecorationAddon(addon.id, addon.name);
                const isChef = isChefAddon(addon.id, addon.name);

                return (
                  <div
                    key={addon.id}
                    className={`border rounded-lg p-4 transition-colors ${
                      isChecked ? 'border-[#234232] bg-[#F7F6F2]' : 'border-[#E2DDD3] bg-white'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-4">
                      <label className="flex items-start gap-3 cursor-pointer flex-1">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleAddon(addon.id)}
                          className="mt-1 h-4 w-4 accent-[#234232]"
                        />
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-medium text-[#1D231F]">{addon.name}</span>
                            <span className="text-xs text-[#525B54]">· {addon.category}</span>
                            {addon.requiresApproval && (
                              <span className="text-[11px] text-[#8C6D46]">· Owner Approval</span>
                            )}
                          </div>
                          <p className="text-xs text-[#525B54] mt-1">{addon.description}</p>
                          {addon.bookingRequirements && (
                            <p className="text-[11px] text-[#525B54] mt-1">
                              Requirements: {addon.bookingRequirements}
                            </p>
                          )}
                        </div>
                      </label>
                      <div className="text-right shrink-0 tabular-nums">
                        <p className="text-sm font-semibold text-[#1D231F]">
                          {addon.price > 0 ? `₹${addon.price.toLocaleString('en-IN')}` : 'Owner confirms rate'}
                        </p>
                        {addon.price > 0 && (
                          <p className="text-[11px] text-[#525B54]">
                            {addon.pricingUnit === 'per_night'
                              ? 'per night'
                              : addon.pricingUnit === 'per_person'
                              ? 'per guest'
                              : 'per stay'}
                          </p>
                        )}
                      </div>
                    </div>

                    {isChecked && (
                      <div className="mt-3 pt-3 border-t border-[#E2DDD3] space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                          <div>
                            <label className="block text-[11px] text-[#525B54] mb-1">Quantity</label>
                            <input
                              type="number"
                              min={1}
                              max={10}
                              value={selected.quantity}
                              onChange={(e) =>
                                updateAddonField(addon.id, { quantity: Math.max(1, Number(e.target.value)) })
                              }
                              className="w-full h-9 px-2.5 bg-white border border-[#E2DDD3] rounded text-xs tabular-nums"
                            />
                          </div>
                          <div className="sm:col-span-3">
                            <label className="block text-[11px] text-[#525B54] mb-1">
                              Timing / Request Notes
                            </label>
                            <input
                              type="text"
                              value={selected.guestNote || ''}
                              onChange={(e) => updateAddonField(addon.id, { guestNote: e.target.value })}
                              placeholder="Preferred schedule, guest preferences, or pickup details"
                              className="w-full h-9 px-3 bg-white border border-[#E2DDD3] rounded text-xs"
                            />
                          </div>
                        </div>

                        {isDecor && (
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-[#E2DDD3]/70">
                            <div>
                              <label className="block text-[11px] text-[#525B54] mb-1">Occasion Type</label>
                              <input
                                type="text"
                                value={selected.occasionType || ''}
                                onChange={(e) => updateAddonField(addon.id, { occasionType: e.target.value })}
                                placeholder="e.g. 30th Birthday, Anniversary"
                                className="w-full h-9 px-2.5 bg-white border border-[#E2DDD3] rounded text-xs"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] text-[#525B54] mb-1">Celebration Date</label>
                              <input
                                type="date"
                                value={selected.occasionDate || checkIn}
                                onChange={(e) => updateAddonField(addon.id, { occasionDate: e.target.value })}
                                className="w-full h-9 px-2.5 bg-white border border-[#E2DDD3] rounded text-xs tabular-nums"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] text-[#525B54] mb-1">Reference Photo (Optional)</label>
                              <div className="flex items-center gap-2">
                                <label className="flex-1 h-9 px-2.5 bg-white border border-[#E2DDD3] rounded text-xs flex items-center gap-1.5 cursor-pointer hover:bg-[#EFECE6]">
                                  <Upload className="w-3.5 h-3.5 text-[#234232]" aria-hidden="true" />
                                  <span className="truncate">
                                    {uploadingAddonId === addon.id
                                      ? 'Uploading...'
                                      : selected.referencePhotoUrl
                                      ? 'Photo Attached'
                                      : 'Upload Image'}
                                  </span>
                                  <input
                                    type="file"
                                    accept="image/*"
                                    className="hidden"
                                    onChange={(e) => handleDecorationPhotoUpload(addon.id, e.target.files?.[0])}
                                  />
                                </label>
                              </div>
                            </div>
                            <div className="sm:col-span-3">
                              <input
                                type="url"
                                value={selected.referencePhotoUrl || ''}
                                onChange={(e) => updateAddonField(addon.id, { referencePhotoUrl: e.target.value })}
                                placeholder="Or paste an inspiration image URL (https://...)"
                                className="w-full h-9 px-2.5 bg-white border border-[#E2DDD3] rounded text-xs"
                              />
                            </div>
                          </div>
                        )}

                        {isChef && (
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-[#E2DDD3]/70">
                            <div>
                              <label className="block text-[11px] text-[#525B54] mb-1">Dining Guests</label>
                              <input
                                type="number"
                                min={1}
                                max={30}
                                value={selected.chefGuestCount ?? guestsCount}
                                onChange={(e) =>
                                  updateAddonField(addon.id, { chefGuestCount: Math.max(1, Number(e.target.value)) })
                                }
                                className="w-full h-9 px-2.5 bg-white border border-[#E2DDD3] rounded text-xs tabular-nums"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] text-[#525B54] mb-1">Meal Preferences</label>
                              <input
                                type="text"
                                value={selected.mealPreferences || ''}
                                onChange={(e) => updateAddonField(addon.id, { mealPreferences: e.target.value })}
                                placeholder="Breakfast, Dinner, North Indian, etc."
                                className="w-full h-9 px-2.5 bg-white border border-[#E2DDD3] rounded text-xs"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] text-[#525B54] mb-1">Dietary Requirements</label>
                              <input
                                type="text"
                                value={selected.dietaryNotes || ''}
                                onChange={(e) => updateAddonField(addon.id, { dietaryNotes: e.target.value })}
                                placeholder="Veg, Jain, nut-free, kids meals..."
                                className="w-full h-9 px-2.5 bg-white border border-[#E2DDD3] rounded text-xs"
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* 3. Payment Option & Verification Method */}
          <section className="bg-white border border-[#E2DDD3] rounded-xl p-6 sm:p-8 space-y-5">
            <h2 className="font-serif-display text-2xl text-[#1D231F]">03. Choose Payment Plan & Proof</h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <button
                type="button"
                onClick={() => {
                  setPaymentOption('pre_booking');
                  setCreatedHold(null);
                }}
                className={`text-left p-5 rounded-xl border transition-colors ${
                  paymentOption === 'pre_booking'
                    ? 'border-[#234232] bg-[#F7F6F2]'
                    : 'border-[#E2DDD3] bg-white hover:bg-[#F7F6F2]/50'
                }`}
              >
                <p className="text-xs font-medium text-[#8C6D46] mb-1">Pre-Booking Token</p>
                <p className="text-lg font-semibold text-[#1D231F] tabular-nums">
                  Pay ₹{settings.preBookingTokenAmount.toLocaleString('en-IN')} Now
                </p>
                <p className="text-xs text-[#525B54] mt-2 leading-relaxed">
                  Token adjusted against total stay cost. Exact address stays hidden until remaining balance is settled and verified.
                </p>
              </button>

              <button
                type="button"
                onClick={() => {
                  setPaymentOption('full_payment');
                  setCreatedHold(null);
                }}
                className={`text-left p-5 rounded-xl border transition-colors ${
                  paymentOption === 'full_payment'
                    ? 'border-[#234232] bg-[#F7F6F2]'
                    : 'border-[#E2DDD3] bg-white hover:bg-[#F7F6F2]/50'
                }`}
              >
                <p className="text-xs font-medium text-[#234232] mb-1">Full Stay Payment</p>
                <p className="text-lg font-semibold text-[#1D231F] tabular-nums">
                  Save Flat ₹{settings.fullPaymentDiscount.toLocaleString('en-IN')}
                </p>
                <p className="text-xs text-[#525B54] mt-2 leading-relaxed">
                  Instant ₹{settings.fullPaymentDiscount.toLocaleString('en-IN')} discount and automatic location unlock once verified.
                </p>
              </button>
            </div>

            <div className="pt-4 border-t border-[#E2DDD3] space-y-3">
              <p className="text-xs font-semibold text-[#1D231F]">Checkout Method</p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                <button
                  type="button"
                  onClick={() => setCheckoutMethod('manual_proof')}
                  className={`p-3.5 rounded-lg border text-left transition-colors ${
                    checkoutMethod === 'manual_proof'
                      ? 'border-[#234232] bg-[#F7F6F2] text-[#1D231F]'
                      : 'border-[#E2DDD3] bg-white text-[#525B54]'
                  }`}
                >
                  <p className="font-semibold text-[#1D231F]">Manual UPI / Bank</p>
                  <p className="text-[11px] mt-0.5">Upload screenshot for approval</p>
                </button>

                <button
                  type="button"
                  onClick={() => setCheckoutMethod('online_test')}
                  disabled={!integrations.razorpayConfigured || (quote?.dueNow || 0) <= 0}
                  className={`p-3.5 rounded-lg border text-left transition-colors disabled:opacity-50 ${
                    checkoutMethod === 'online_test'
                      ? 'border-[#234232] bg-[#F7F6F2] text-[#1D231F]'
                      : 'border-[#E2DDD3] bg-white text-[#525B54]'
                  }`}
                >
                  <p className="font-semibold text-[#1D231F]">
                    {integrations.paymentMode === 'live' ? 'Online Payment (Razorpay)' : 'Online Test Payment'}
                  </p>
                  <p className="text-[11px] mt-0.5">
                    {integrations.razorpayConfigured
                      ? integrations.paymentMode === 'live'
                        ? 'Cards, UPI & Netbanking'
                        : 'Razorpay Test Mode only'
                      : integrations.liveKeysBlocked
                      ? 'Live key blocked (test mode)'
                      : (quote?.dueNow || 0) <= 0
                      ? 'Pending owner nightly tariff'
                      : 'Sandbox keys not active'}
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setCheckoutMethod('request_only')}
                  className={`p-3.5 rounded-lg border text-left transition-colors ${
                    checkoutMethod === 'request_only'
                      ? 'border-[#234232] bg-[#F7F6F2] text-[#1D231F]'
                      : 'border-[#E2DDD3] bg-white text-[#525B54]'
                  }`}
                >
                  <p className="font-semibold text-[#1D231F]">Enquire / Request Only</p>
                  <p className="text-[11px] mt-0.5">Pay & upload receipt later</p>
                </button>
              </div>

              {checkoutMethod === 'manual_proof' && (
                <div className="p-4 bg-[#F7F6F2] border border-[#E2DDD3] rounded-xl space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-[#1D231F]">Manual Transfer Details & Receipt Upload</span>
                    <span className="text-[11px] text-[#8C6D46]">Owner approves manually before confirming stay</span>
                  </div>

                  <UpiPaymentQrCard
                    settings={settings}
                    amountDue={quote?.dueNow}
                    fallbackText="Message Fast Host Chat (40-min reply SLA) if you need live UPI/bank transfer details before uploading your receipt."
                  />

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] text-[#525B54] mb-1">Payment Rail</label>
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
                          Bank NEFT/IMPS
                        </button>
                      </div>
                    </div>

                    <div>
                      <label htmlFor="bk-utr-ref" className="block text-[11px] text-[#525B54] mb-1">
                        UTR / Transaction Reference *
                      </label>
                      <input
                        id="bk-utr-ref"
                        type="text"
                        value={utrRef}
                        onChange={(e) => setUtrRef(e.target.value)}
                        placeholder="e.g. 412345678901"
                        className="w-full h-9 px-3 bg-white border border-[#E2DDD3] rounded-lg text-xs"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <label className="inline-flex items-center gap-1.5 h-9 px-3.5 bg-white border border-[#E2DDD3] rounded-lg cursor-pointer hover:bg-[#EFECE6]">
                      <Upload className="w-3.5 h-3.5 text-[#234232]" aria-hidden="true" />
                      <span>
                        {uploadingPaymentShot
                          ? 'Uploading Screenshot...'
                          : paymentScreenshotUrl
                          ? 'Change Payment Screenshot'
                          : 'Upload Payment Screenshot'}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        disabled={uploadingPaymentShot}
                        onChange={(e) => handlePaymentScreenshotUpload(e.target.files?.[0])}
                        className="sr-only"
                      />
                    </label>
                    {paymentScreenshotUrl && (
                      <div className="flex items-center gap-2">
                        <img
                          src={paymentScreenshotUrl}
                          alt="Payment proof thumbnail"
                          className="w-12 h-9 object-cover rounded border border-[#E2DDD3]"
                        />
                        <span className="text-[#234232] font-medium">Screenshot attached</span>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* 4. Guest Details & Policies */}
          <section className="bg-white border border-[#E2DDD3] rounded-xl p-6 sm:p-8 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-serif-display text-2xl text-[#1D231F]">04. Guest Information</h2>
              {!user ? (
                <button
                  type="button"
                  onClick={async () => {
                    setCheckoutError('');
                    try {
                      await signInWithGoogle();
                    } catch (err) {
                      setCheckoutError(err instanceof Error ? err.message : 'Google sign-in failed.');
                    }
                  }}
                  className="px-4 py-2 bg-[#234232] text-white text-xs font-medium rounded-lg hover:bg-[#1A3326]"
                >
                  Continue with Google to Book
                </button>
              ) : (
                <span className="text-xs text-[#234232] inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                  Signed in as {user.email}
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="guest-name" className="block text-xs font-medium text-[#525B54] mb-1.5">
                  Full Name *
                </label>
                <input
                  id="guest-name"
                  type="text"
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  placeholder="Guest full name"
                  className="w-full h-11 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg text-sm"
                />
              </div>
              <div>
                <label htmlFor="guest-phone" className="block text-xs font-medium text-[#525B54] mb-1.5">
                  WhatsApp / Phone Number *
                </label>
                <input
                  id="guest-phone"
                  type="tel"
                  value={guestPhone}
                  onChange={(e) => setGuestPhone(e.target.value)}
                  placeholder="+91 98XXXXXXXX"
                  className="w-full h-11 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg text-sm tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="guest-email" className="block text-xs font-medium text-[#525B54] mb-1.5">
                  Email Address *
                </label>
                <input
                  id="guest-email"
                  type="email"
                  value={guestEmail}
                  onChange={(e) => setGuestEmail(e.target.value)}
                  placeholder="guest@example.com"
                  className="w-full h-11 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg text-sm"
                />
              </div>
              <div>
                <label htmlFor="guest-city" className="block text-xs font-medium text-[#525B54] mb-1.5">
                  City
                </label>
                <input
                  id="guest-city"
                  type="text"
                  value={guestCity}
                  onChange={(e) => setGuestCity(e.target.value)}
                  placeholder="e.g. New Delhi"
                  className="w-full h-11 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="guest-requests" className="block text-xs font-medium text-[#525B54] mb-1.5">
                  Arrival Time or Special Requests
                </label>
                <textarea
                  id="guest-requests"
                  rows={2}
                  value={specialRequests}
                  onChange={(e) => setSpecialRequests(e.target.value)}
                  placeholder="Expected arrival window, elderly guest access needs, etc."
                  className="w-full p-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg text-sm"
                />
              </div>
            </div>

            <div className="pt-4 border-t border-[#E2DDD3] space-y-3 text-xs text-[#525B54]">
              {paymentOption === 'pre_booking' && (
                <label className="flex items-start gap-2.5 cursor-pointer bg-[#EFECE6] p-3 rounded-lg">
                  <input
                    type="checkbox"
                    checked={acceptedTokenRule}
                    onChange={(e) => setAcceptedTokenRule(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-[#234232]"
                  />
                  <span className="text-[#1D231F] leading-relaxed">
                    I understand and accept that the ₹{settings.preBookingTokenAmount.toLocaleString('en-IN')} pre-booking token is non-refundable for voluntary customer cancellations (subject to applicable law), and the remaining balance is due at the property.
                  </span>
                </label>
              )}

              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={acceptedPolicies}
                  onChange={(e) => setAcceptedPolicies(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#234232]"
                />
                <span className="leading-relaxed">
                  I agree to Vanora Stays{' '}
                  <Link to="/policies/cancellation" className="underline text-[#1D231F]">
                    Cancellation & Refund Policy
                  </Link>
                  ,{' '}
                  <Link to="/policies/privacy" className="underline text-[#1D231F]">
                    Privacy Policy
                  </Link>
                  , and{' '}
                  <Link to="/policies/terms" className="underline text-[#1D231F]">
                    Terms & Conditions
                  </Link>
                  .
                </span>
              </label>
            </div>
          </section>
        </div>

        {/* Right Sticky Pricing & Payment Panel */}
        <aside className="lg:col-span-5">
          <div className="sticky top-24 bg-white border border-[#E2DDD3] rounded-xl p-6 sm:p-7 space-y-5">
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#E2DDD3]">
              <div>
                <p className="text-xs text-[#525B54]">Reservation Summary</p>
                <h3 className="font-serif-display text-2xl text-[#1D231F] mt-0.5">{property?.name}</h3>
                <p className="text-xs text-[#525B54] tabular-nums mt-1">
                  {adultsCount} Adults · {childrenCount} Children ({guestsCount} Total)
                </p>
              </div>
              {createdHold && createdHold.mode === 'hold' && (
                <span className="text-xs font-mono text-[#8C6D46] inline-flex items-center gap-1 tabular-nums">
                  <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                  {Math.floor(remainingSeconds / 60)}:{String(remainingSeconds % 60).padStart(2, '0')}
                </span>
              )}
            </div>

            {quoteLoading && <p className="text-xs text-[#525B54]">Calculating server-verified tariff...</p>}
            {quoteError && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
                {quoteError}
              </div>
            )}

            {quote && (
              <div className="space-y-3 text-sm tabular-nums">
                <div className="flex justify-between text-[#525B54]">
                  <span>
                    Accommodation ({quote.nights} {quote.nights === 1 ? 'night' : 'nights'})
                  </span>
                  <span className="text-[#1D231F]">
                    {quote.accommodationSubtotal > 0
                      ? `₹${quote.accommodationSubtotal.toLocaleString('en-IN')}`
                      : 'Confirmed by owner'}
                  </span>
                </div>

                {quote.cleaningFee > 0 && (
                  <div className="flex justify-between text-[#525B54]">
                    <span>Cleaning Fee</span>
                    <span className="text-[#1D231F]">₹{quote.cleaningFee.toLocaleString('en-IN')}</span>
                  </div>
                )}

                {quote.addonLineItems.map((item) => (
                  <div key={item.addonId} className="flex justify-between text-[#525B54]">
                    <span>
                      {item.name} × {item.quantity}
                      {item.requiresApproval ? ' (Owner confirms)' : ''}
                    </span>
                    <span className="text-[#1D231F]">
                      {item.lineTotal > 0 ? `₹${item.lineTotal.toLocaleString('en-IN')}` : 'Rate TBD'}
                    </span>
                  </div>
                ))}

                {quote.discountAmount > 0 && (
                  <div className="flex justify-between text-[#234232] font-medium">
                    <span>Full Payment Direct Discount</span>
                    <span>-₹{quote.discountAmount.toLocaleString('en-IN')}</span>
                  </div>
                )}

                <div className="pt-3 border-t border-[#E2DDD3] flex justify-between font-semibold text-base text-[#1D231F]">
                  <span>Estimated Total</span>
                  <span>
                    {quote.totalPayable > 0
                      ? `₹${quote.totalPayable.toLocaleString('en-IN')}`
                      : 'Pending Owner Tariff'}
                  </span>
                </div>

                {quote.totalPayable > 0 && (
                  <div className="bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg p-4 space-y-2">
                    <div className="flex justify-between font-semibold text-[#1D231F]">
                      <span>
                        {paymentOption === 'pre_booking' ? 'Pre-Booking Token Due' : 'Full Amount Due'}
                      </span>
                      <span>₹{quote.dueNow.toLocaleString('en-IN')}</span>
                    </div>
                    <div className="flex justify-between text-xs text-[#525B54]">
                      <span>Balance Payable at Property</span>
                      <span>₹{quote.balanceAtProperty.toLocaleString('en-IN')}</span>
                    </div>
                  </div>
                )}
              </div>
            )}

            {checkoutError && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg flex items-start gap-2 text-xs text-red-800">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{checkoutError}</span>
              </div>
            )}

            {createdHold?.razorpayConfigMissing && (
              <div className="p-4 bg-[#EFECE6] border border-[#8C6D46]/40 rounded-lg space-y-3 text-xs text-[#1D231F]">
                <div className="flex items-start gap-2">
                  <Info className="w-4 h-4 text-[#8C6D46] shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <p className="font-semibold">
                      Reservation Hold {createdHold.bookingCode} Locked (Status: Pending / Reserved Hold)
                    </p>
                    <p className="text-[#525B54] mt-1 leading-relaxed">
                      Online Razorpay checkout is currently in test-mode setup awaiting API credentials. Your booking is saved as Pending until payment is verified by the owner.
                    </p>
                  </div>
                </div>

                <div className="bg-white border border-[#E2DDD3] rounded-lg p-3 space-y-2">
                  <p className="font-semibold text-[#1D231F]">Submit Manual Payment Proof</p>
                  <UpiPaymentQrCard settings={settings} amountDue={quote?.dueNow} compact />

                  {utrSubmitted ? (
                    <p className="text-[#234232] font-medium">
                      Payment proof submitted (Status: Pending Owner Approval). Your stay will be Confirmed after owner verification.
                    </p>
                  ) : (
                    <div className="space-y-2 pt-1">
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={utrRef}
                          onChange={(e) => setUtrRef(e.target.value)}
                          placeholder="Enter UPI / Bank UTR Ref"
                          className="flex-1 h-9 px-2.5 bg-[#F7F6F2] border border-[#E2DDD3] rounded text-xs"
                        />
                        <label className="inline-flex items-center gap-1 h-9 px-2.5 bg-white border border-[#E2DDD3] rounded cursor-pointer">
                          <Upload className="w-3.5 h-3.5 text-[#234232]" aria-hidden="true" />
                          <span>{uploadingPaymentShot ? '...' : paymentScreenshotUrl ? 'Ready' : 'Shot'}</span>
                          <input
                            type="file"
                            accept="image/*"
                            disabled={uploadingPaymentShot}
                            onChange={(e) => handlePaymentScreenshotUpload(e.target.files?.[0])}
                            className="sr-only"
                          />
                        </label>
                        <button
                          type="button"
                          disabled={utrBusy || uploadingPaymentShot || (utrRef.trim().length < 4 && !paymentScreenshotUrl)}
                          onClick={handleSubmitUtr}
                          className="px-3 py-1.5 bg-[#234232] text-white rounded text-xs font-medium disabled:opacity-50"
                        >
                          {utrBusy ? 'Saving...' : 'Submit Proof'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                <Link
                  to={`/booking/confirmation/${createdHold.bookingId}`}
                  className="inline-block px-4 py-2 bg-[#234232] text-white font-medium rounded-lg"
                >
                  View Reservation Summary
                </Link>
              </div>
            )}

            <div className="p-3.5 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg flex items-start gap-2.5 text-[11px] text-[#525B54]">
              <Lock className="w-3.5 h-3.5 text-[#8C6D46] shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                <strong className="text-[#1D231F]">Location Privacy:</strong> Exact street address, gate PIN & arrival directions remain hidden until 100% full payment verification.
              </span>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                disabled={
                  submitting ||
                  uploadingPaymentShot ||
                  quoteLoading ||
                  !quote ||
                  conflictingDates.length > 0
                }
                onClick={() => handleBookingSubmit(checkoutMethod === 'request_only' ? 'request' : 'hold')}
                className="w-full py-3.5 px-5 bg-[#234232] text-white text-sm font-medium rounded-lg hover:bg-[#1A3326] disabled:opacity-50 transition-colors flex items-center justify-center gap-2"
              >
                <Lock className="w-4 h-4" aria-hidden="true" />
                {submitting
                  ? 'Processing Reservation...'
                  : checkoutMethod === 'request_only'
                  ? 'Submit Booking Request Only'
                  : checkoutMethod === 'manual_proof'
                  ? 'Lock Dates & Submit Payment Proof for Approval'
                  : integrations.razorpayConfigured && (quote?.dueNow || 0) > 0
                  ? `Lock Stay & Pay Test ₹${(quote?.dueNow || 0).toLocaleString('en-IN')}`
                  : 'Submit Reservation Request'}
              </button>

              {checkoutMethod !== 'request_only' && (quote?.dueNow || 0) > 0 && (
                <button
                  type="button"
                  disabled={submitting || quoteLoading || !quote || conflictingDates.length > 0}
                  onClick={() => handleBookingSubmit('request')}
                  className="w-full py-2.5 px-5 border border-[#E2DDD3] bg-[#F7F6F2] text-[#1D231F] text-xs font-medium rounded-lg hover:bg-[#EFECE6] disabled:opacity-50 transition-colors"
                >
                  Submit Booking Request Only (No Payment Hold Yet)
                </button>
              )}
            </div>

            <div className="flex items-center justify-center gap-2 text-[11px] text-[#525B54]">
              <ShieldCheck className="w-3.5 h-3.5 text-[#234232]" aria-hidden="true" />
              <span>
                {integrations.paymentMode === 'live'
                  ? 'Razorpay Signature-Verified Checkout'
                  : 'Test Payments Only · Manual Proof Requires Owner Approval'}
              </span>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}

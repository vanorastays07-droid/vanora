import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  DEFAULT_SETTINGS,
  INITIAL_ADDONS,
  INITIAL_AMENITIES,
  INITIAL_CANCELLATION_POLICIES,
  INITIAL_PROPERTIES,
  INITIAL_PROPERTY_IMAGES,
} from './catalog';
import { auth, db, handleFirestoreError, OperationType, OWNER_EMAIL } from './firebase';
import { isBookingEligibleForReview } from './reviews';
import type {
  AddonService,
  Amenity,
  AuditLogRecord,
  AvailabilitySlot,
  BlockedDate,
  BlockReasonType,
  Booking,
  BookingAddon,
  CancellationPolicy,
  ChatMessage,
  ChatThread,
  EnquiryRecord,
  NotificationRecord,
  PaymentGateway,
  PaymentRecord,
  PaymentStatus,
  PlatformSettings,
  PricingRule,
  Property,
  PropertyImage,
  PropertyLocation,
  RefundRecord,
  RefundStatus,
  ReviewRecord,
  SelectedAddonInput,
  ServerQuoteResponse,
} from '../types/vanora';

export function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now()}-${rand}`;
}

export function enumerateDates(checkIn: string, checkOut: string): string[] {
  const start = new Date(`${checkIn}T00:00:00Z`);
  const end = new Date(`${checkOut}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) return [];
  const list: string[] = [];
  const cur = new Date(start);
  while (cur < end && list.length < 90) {
    list.push(cur.toISOString().slice(0, 10));
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return list;
}

export async function ensureOwnerAdminRecord(): Promise<boolean> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified || user.email?.toLowerCase() !== OWNER_EMAIL.toLowerCase()) {
    return false;
  }
  const ref = doc(db, 'admins', user.uid);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        email: user.email,
        displayName: user.displayName || 'Vanora Stays Owner',
        role: 'owner',
        createdAt: serverTimestamp(),
      });
    }
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `admins/${user.uid}`);
  }
}

export async function fetchPublicCatalog(): Promise<{
  properties: Property[];
  images: PropertyImage[];
  amenities: Amenity[];
  pricingRules: PricingRule[];
  addons: AddonService[];
  cancellationPolicies: CancellationPolicy[];
  settings: PlatformSettings;
  reviews: ReviewRecord[];
  isSeededInFirestore: boolean;
}> {
  try {
    const [propSnap, imgSnap, amenSnap, rulesSnap, addonsSnap, policiesSnap, settingsSnap, revSnap] =
      await Promise.all([
        getDocs(query(collection(db, 'properties'), limit(30))),
        getDocs(query(collection(db, 'propertyImages'), limit(120))),
        getDocs(query(collection(db, 'amenities'), limit(150))),
        getDocs(query(collection(db, 'pricingRules'), limit(100))),
        getDocs(query(collection(db, 'addonServices'), limit(50))),
        getDocs(query(collection(db, 'cancellationPolicies'), limit(20))),
        getDoc(doc(db, 'settings', 'public')),
        getDocs(query(collection(db, 'reviews'), where('isPublished', '==', true), limit(50))),
      ]);

    const dedupeById = <T extends { id: string }>(items: T[]): T[] =>
      Array.from(new Map(items.map((item) => [item.id, item])).values());

    const isSeededInFirestore = !propSnap.empty;
    const rawProperties = dedupeById(
      propSnap.empty ? INITIAL_PROPERTIES : propSnap.docs.map((d) => ({ ...(d.data() as Property), id: d.id }))
    );
    const properties = rawProperties.map((p) => {
      if (
        p.id === 'vanora-dehradun' &&
        (!p.heroImageUrl || p.heroImageUrl.startsWith('/src/assets/images/'))
      ) {
        return { ...p, heroImageUrl: INITIAL_PROPERTIES[0].heroImageUrl };
      }
      return p;
    });

    const dehradunInitialImages = INITIAL_PROPERTY_IMAGES.filter((i) => i.propertyId === 'vanora-dehradun');
    let images: PropertyImage[];
    if (imgSnap.empty) {
      images = dedupeById(INITIAL_PROPERTY_IMAGES);
    } else {
      const firestoreImages = imgSnap.docs
        .map((d) => ({ ...(d.data() as PropertyImage), id: d.id }))
        .filter((img) => !(img.propertyId === 'vanora-dehradun' && img.url.startsWith('/src/assets/images/')));
      const existingDehradunUrls = new Set(
        firestoreImages.filter((i) => i.propertyId === 'vanora-dehradun').map((i) => i.url)
      );
      const missingDehradunDefaults = dehradunInitialImages.filter((i) => !existingDehradunUrls.has(i.url));
      images = dedupeById([...firestoreImages, ...missingDehradunDefaults]).sort(
        (a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)
      );
    }
    const amenities = dedupeById(
      amenSnap.empty ? INITIAL_AMENITIES : amenSnap.docs.map((d) => d.data() as Amenity)
    );
    const pricingRules = dedupeById(rulesSnap.docs.map((d) => d.data() as PricingRule));
    const addons = dedupeById(
      addonsSnap.empty ? INITIAL_ADDONS : addonsSnap.docs.map((d) => d.data() as AddonService)
    );
    const cancellationPolicies = dedupeById(
      policiesSnap.empty
        ? INITIAL_CANCELLATION_POLICIES
        : policiesSnap.docs.map((d) => d.data() as CancellationPolicy)
    );
    const settings = settingsSnap.exists()
      ? (settingsSnap.data() as PlatformSettings)
      : DEFAULT_SETTINGS;
    const reviews = dedupeById(
      revSnap.docs.map((d) => ({ ...(d.data() as ReviewRecord), id: d.id }))
    );

    return {
      properties,
      images,
      amenities,
      pricingRules,
      addons,
      cancellationPolicies,
      settings,
      reviews,
      isSeededInFirestore,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'properties');
  }
}

export async function fetchPropertyAvailability(propertyId: string): Promise<{
  slots: AvailabilitySlot[];
  blockedDates: BlockedDate[];
}> {
  try {
    const [availSnap, blockSnap] = await Promise.all([
      getDocs(query(collection(db, 'availability'), where('propertyId', '==', propertyId), limit(365))),
      getDocs(query(collection(db, 'blockedDates'), where('propertyId', '==', propertyId), limit(100))),
    ]);
    return {
      slots: availSnap.docs.map((d) => d.data() as AvailabilitySlot),
      blockedDates: blockSnap.docs.map((d) => d.data() as BlockedDate),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `availability/${propertyId}`);
  }
}

export async function fetchAllAvailability(): Promise<{
  slots: AvailabilitySlot[];
  blockedDates: BlockedDate[];
}> {
  try {
    const [availSnap, blockSnap] = await Promise.all([
      getDocs(query(collection(db, 'availability'), limit(500))),
      getDocs(query(collection(db, 'blockedDates'), limit(200))),
    ]);
    return {
      slots: availSnap.docs.map((d) => d.data() as AvailabilitySlot),
      blockedDates: blockSnap.docs.map((d) => d.data() as BlockedDate),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'availability');
  }
}

export async function initializeDefaultCatalog(): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Owner sign-in required.');

  try {
    await ensureOwnerAdminRecord();
    const batch = writeBatch(db);

    for (const prop of INITIAL_PROPERTIES) {
      batch.set(doc(db, 'properties', prop.id), {
        ...prop,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    for (const img of INITIAL_PROPERTY_IMAGES) {
      batch.set(doc(db, 'propertyImages', img.id), img);
    }
    for (const amen of INITIAL_AMENITIES) {
      batch.set(doc(db, 'amenities', amen.id), amen);
    }
    for (const addon of INITIAL_ADDONS) {
      batch.set(doc(db, 'addonServices', addon.id), {
        ...addon,
        updatedAt: serverTimestamp(),
      });
    }
    for (const policy of INITIAL_CANCELLATION_POLICIES) {
      batch.set(doc(db, 'cancellationPolicies', policy.id), {
        ...policy,
        updatedAt: serverTimestamp(),
      });
    }
    batch.set(doc(db, 'settings', 'public'), {
      ...DEFAULT_SETTINGS,
      updatedAt: serverTimestamp(),
    });
    const logId = makeId('log');
    batch.set(doc(db, 'auditLogs', logId), {
      id: logId,
      actorUid: user.uid,
      actorEmail: user.email || '',
      action: 'INITIALIZE_CATALOG',
      targetCollection: 'properties',
      targetId: 'default-catalog',
      summary:
        'Initialized Vanora Stays Dehradun & Gurgaon listings, 10 add-on services, cancellation policies, and settings.',
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'properties');
  }
}

export async function createBookingWithHold(params: {
  property: Property;
  quote: ServerQuoteResponse;
  guestName: string;
  guestEmail: string;
  guestPhone: string;
  guestCity?: string;
  adultsCount?: number;
  childrenCount?: number;
  specialRequests?: string;
  acceptedTokenNonRefundable: boolean;
  acceptedPolicies: boolean;
  selectedAddonDetails?: Record<string, SelectedAddonInput>;
  mode?: 'hold' | 'request';
}): Promise<{ bookingId: string; bookingCode: string }> {
  const user = auth.currentUser;
  if (!user) throw new Error('Please sign in with Google before reserving dates.');

  const nights = enumerateDates(params.quote.checkIn, params.quote.checkOut);
  if (nights.length === 0) throw new Error('Invalid stay dates.');

  const bookingId = makeId('bk');
  const bookingCode = `VNR-${Math.random().toString(36).substring(2, 7).toUpperCase()}`;
  const guestId = `guest-${user.uid}`;
  const nowMs = Date.now();
  const isRequestOnly = params.mode === 'request';

  try {
    await runTransaction(db, async (tx) => {
      const guestRef = doc(db, 'guests', guestId);
      const slotRefs = nights.map((d) => doc(db, 'availability', `${params.property.id}_${d}`));
      const [guestSnap, ...slotSnaps] = await Promise.all([
        tx.get(guestRef),
        ...slotRefs.map((ref) => tx.get(ref)),
      ]);

      for (let i = 0; i < slotSnaps.length; i++) {
        const snap = slotSnaps[i];
        const dateStr = nights[i];
        if (snap.exists()) {
          const data = snap.data() as AvailabilitySlot;
          const isExpiredHold =
            data.status === 'pending' && typeof data.holdExpiresAt === 'number' && data.holdExpiresAt < nowMs;
          if (data.status !== 'available' && !isExpiredHold) {
            throw new Error(`Date ${dateStr} is no longer available (${data.status}). Please choose different dates.`);
          }
        }
      }

      if (!isRequestOnly) {
        for (let i = 0; i < slotRefs.length; i++) {
          tx.set(slotRefs[i], {
            id: `${params.property.id}_${nights[i]}`,
            propertyId: params.property.id,
            date: nights[i],
            status: 'pending',
            bookingId,
            userId: user.uid,
            holdExpiresAt: params.quote.expiresAt,
            updatedAt: serverTimestamp(),
          });
        }
      }

      const safeName = params.guestName.trim().slice(0, 120);
      const safeEmail = params.guestEmail.trim().slice(0, 160);
      const safePhone = params.guestPhone.trim().slice(0, 24);
      const safeCity = (params.guestCity?.trim() || '').slice(0, 100);

      if (guestSnap.exists()) {
        tx.update(guestRef, {
          fullName: safeName,
          phone: safePhone,
          city: safeCity,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(guestRef, {
          id: guestId,
          userId: user.uid,
          fullName: safeName,
          email: safeEmail,
          phone: safePhone,
          city: safeCity,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      const bookingPayload: Booking = {
        id: bookingId,
        bookingCode,
        userId: user.uid,
        propertyId: params.property.id,
        propertyName: params.property.name.slice(0, 120),
        guestId,
        guestName: safeName,
        guestEmail: safeEmail,
        guestPhone: safePhone,
        checkIn: params.quote.checkIn,
        checkOut: params.quote.checkOut,
        nights: params.quote.nights,
        guestsCount: params.quote.guestsCount,
        adultsCount: params.adultsCount ?? params.quote.guestsCount,
        childrenCount: params.childrenCount ?? 0,
        paymentOption: params.quote.paymentOption,
        accommodationSubtotal: params.quote.accommodationSubtotal + params.quote.cleaningFee,
        addonsTotal: params.quote.addonsSubtotal,
        discountAmount: params.quote.discountAmount,
        totalPayable: params.quote.totalPayable,
        tokenAmount: params.quote.tokenAmount,
        amountPaid: 0,
        balanceDue: params.quote.totalPayable,
        bookingStatus: isRequestOnly ? 'requested' : 'pending',
        paymentStatus: isRequestOnly ? 'Unpaid' : 'Pending',
        checkInClearance: false,
        acceptedTokenNonRefundable: params.acceptedTokenNonRefundable,
        acceptedPolicies: params.acceptedPolicies,
        specialRequests: (params.specialRequests?.trim() || '').slice(0, 1000),
        holdExpiresAt: isRequestOnly ? 0 : params.quote.expiresAt,
        quoteSignature: (params.quote.quoteSignature || '').slice(0, 128),
        source: 'direct_web',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      tx.set(doc(db, 'bookings', bookingId), bookingPayload);

      for (const item of params.quote.addonLineItems) {
        const baId = makeId('ba');
        const extra = params.selectedAddonDetails?.[item.addonId];
        tx.set(doc(db, 'bookingAddons', baId), {
          id: baId,
          bookingId,
          userId: user.uid,
          addonId: item.addonId,
          name: item.name,
          price: item.lineTotal,
          quantity: item.quantity,
          requiresApproval: item.requiresApproval,
          approvalStatus: item.requiresApproval ? 'pending_approval' : 'approved',
          guestNote: (extra?.guestNote || item.guestNote || '').slice(0, 400),
          occasionType: (extra?.occasionType || '').slice(0, 80),
          occasionDate: (extra?.occasionDate || '').slice(0, 30),
          referencePhotoUrl: (extra?.referencePhotoUrl || '').slice(0, 1000),
          chefGuestCount: extra?.chefGuestCount ?? 0,
          mealPreferences: (extra?.mealPreferences || '').slice(0, 300),
          dietaryNotes: (extra?.dietaryNotes || '').slice(0, 400),
          createdAt: serverTimestamp(),
        });
      }
    });

    return { bookingId, bookingCode };
  } catch (err) {
    if (err instanceof Error && err.message.includes('no longer available')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `bookings/${bookingId}`);
  }
}

export async function submitGuestManualUpiReference(params: {
  booking: Booking;
  utrRef: string;
  amount: number;
  gateway?: 'guest_manual_upi' | 'offline_bank';
  paymentType?: 'token' | 'full' | 'balance';
  screenshotUrl?: string;
  referenceNote?: string;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Authentication required.');
  const cleanRef = params.utrRef.trim();
  const hasScreenshot = Boolean(params.screenshotUrl?.trim());
  if (cleanRef.length < 4 && !hasScreenshot) {
    throw new Error('Please enter a valid UPI / Bank transaction reference or upload a payment screenshot.');
  }

  const effectiveRef = cleanRef || `SCREENSHOT-${Date.now().toString().slice(-6)}`;
  const paymentId = makeId('pay');
  const amt = Math.max(1, Number(params.amount || params.booking.tokenAmount || params.booking.totalPayable || 999));
  const payType =
    params.paymentType ||
    (params.booking.amountPaid > 0
      ? 'balance'
      : params.booking.paymentOption === 'full_payment'
      ? 'full'
      : 'token');

  try {
    await runTransaction(db, async (tx) => {
      const bookingRef = doc(db, 'bookings', params.booking.id);
      const bookingSnap = await tx.get(bookingRef);
      if (!bookingSnap.exists()) {
        throw new Error('Booking not found.');
      }
      const liveBooking = bookingSnap.data() as Booking;

      tx.set(doc(db, 'payments', paymentId), {
        id: paymentId,
        transactionId: effectiveRef.slice(0, 128),
        bookingId: params.booking.id,
        userId: user.uid,
        gateway: params.gateway || 'guest_manual_upi',
        amount: amt,
        currency: 'INR',
        paymentType: payType,
        status: 'Pending',
        verifiedByOwner: false,
        screenshotUrl: (params.screenshotUrl || '').slice(0, 1000),
        referenceNote: (
          params.referenceNote?.trim() ||
          `Guest submitted manual payment proof (${effectiveRef}) — awaiting owner approval`
        ).slice(0, 300),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      // Firestore rules allow guests to update manualPaymentReference & paymentStatus only while requested/pending.
      // For balance payments on already-confirmed stays, leave the booking doc untouched until owner approval.
      if (liveBooking.bookingStatus === 'requested' || liveBooking.bookingStatus === 'pending') {
        tx.update(bookingRef, {
          manualPaymentReference: effectiveRef.slice(0, 160),
          paymentStatus: 'Pending',
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `payments/${paymentId}`);
  }
}

export async function confirmBookingAfterRazorpay(params: {
  bookingId: string;
  propertyId: string;
  checkIn: string;
  checkOut: string;
  paymentOption: 'pre_booking' | 'full_payment';
  totalPayable: number;
  amountPaidNow: number;
  razorpayOrderId: string;
  razorpayPaymentId: string;
  receiptNumber: string;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Authentication required.');

  const nights = enumerateDates(params.checkIn, params.checkOut);
  const paymentId = makeId('pay');
  const nextPaymentStatus: PaymentStatus =
    params.amountPaidNow >= params.totalPayable ? 'Paid' : 'Partially Paid';
  const balanceDue = Math.max(0, params.totalPayable - params.amountPaidNow);

  try {
    await runTransaction(db, async (tx) => {
      const bookingRef = doc(db, 'bookings', params.bookingId);
      const bookingSnap = await tx.get(bookingRef);
      if (!bookingSnap.exists()) throw new Error('Booking not found.');

      for (const d of nights) {
        const slotRef = doc(db, 'availability', `${params.propertyId}_${d}`);
        tx.set(slotRef, {
          id: `${params.propertyId}_${d}`,
          propertyId: params.propertyId,
          date: d,
          status: 'reserved',
          bookingId: params.bookingId,
          userId: user.uid,
          holdExpiresAt: 0,
          updatedAt: serverTimestamp(),
        });
      }

      tx.update(bookingRef, {
        bookingStatus: 'confirmed',
        paymentStatus: nextPaymentStatus,
        amountPaid: params.amountPaidNow,
        balanceDue,
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'payments', paymentId), {
        id: paymentId,
        transactionId: params.razorpayPaymentId,
        bookingId: params.bookingId,
        userId: user.uid,
        gateway: 'razorpay',
        razorpayOrderId: params.razorpayOrderId,
        razorpayPaymentId: params.razorpayPaymentId,
        amount: params.amountPaidNow,
        currency: 'INR',
        paymentType: params.paymentOption === 'full_payment' ? 'full' : 'token',
        status: 'Paid',
        verifiedByOwner: false,
        receiptNumber: params.receiptNumber,
        referenceNote: 'Verified via Razorpay cryptographic signature check',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `bookings/${params.bookingId}`);
  }
}

export async function fetchUserBookings(): Promise<{
  bookings: Booking[];
  payments: PaymentRecord[];
  refunds: RefundRecord[];
  addons: BookingAddon[];
}> {
  const uid = auth.currentUser?.uid;
  if (!uid) return { bookings: [], payments: [], refunds: [], addons: [] };
  try {
    const [bSnap, pSnap, rSnap, aSnap] = await Promise.all([
      getDocs(query(collection(db, 'bookings'), where('userId', '==', uid), limit(50))),
      getDocs(query(collection(db, 'payments'), where('userId', '==', uid), limit(50))),
      getDocs(query(collection(db, 'refunds'), where('userId', '==', uid), limit(50))),
      getDocs(query(collection(db, 'bookingAddons'), where('userId', '==', uid), limit(100))),
    ]);
    return {
      bookings: bSnap.docs.map((d) => d.data() as Booking),
      payments: pSnap.docs.map((d) => d.data() as PaymentRecord),
      refunds: rSnap.docs.map((d) => d.data() as RefundRecord),
      addons: aSnap.docs.map((d) => d.data() as BookingAddon),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'bookings');
  }
}

export async function fetchBookingById(bookingId: string): Promise<{
  booking: Booking | null;
  payments: PaymentRecord[];
  addons: BookingAddon[];
  refunds: RefundRecord[];
}> {
  const uid = auth.currentUser?.uid;
  if (!uid) return { booking: null, payments: [], addons: [], refunds: [] };
  try {
    const bSnap = await getDoc(doc(db, 'bookings', bookingId));
    if (!bSnap.exists()) return { booking: null, payments: [], addons: [], refunds: [] };
    const booking = bSnap.data() as Booking;

    const [pSnap, aSnap, rSnap] = await Promise.all([
      getDocs(query(collection(db, 'payments'), where('bookingId', '==', bookingId), where('userId', '==', booking.userId), limit(20))),
      getDocs(query(collection(db, 'bookingAddons'), where('bookingId', '==', bookingId), where('userId', '==', booking.userId), limit(30))),
      getDocs(query(collection(db, 'refunds'), where('bookingId', '==', bookingId), where('userId', '==', booking.userId), limit(10))),
    ]);
    return {
      booking,
      payments: pSnap.docs.map((d) => d.data() as PaymentRecord),
      addons: aSnap.docs.map((d) => d.data() as BookingAddon),
      refunds: rSnap.docs.map((d) => d.data() as RefundRecord),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `bookings/${bookingId}`);
  }
}

export async function submitGuestCancellation(params: {
  booking: Booking;
  reason: string;
  settings: PlatformSettings;
}): Promise<{ refundId: string; eligibleAmount: number; policySummary: string }> {
  const user = auth.currentUser;
  if (!user) throw new Error('Authentication required.');

  const checkInDate = new Date(`${params.booking.checkIn}T14:00:00Z`).getTime();
  const hoursUntilCheckIn = (checkInDate - Date.now()) / (1000 * 60 * 60);
  const fullRefundHours = params.settings.fullRefundHoursBeforeCheckIn ?? 72;
  const partialPct = params.settings.partialRefundPercent ?? 50;

  let eligibleAmount = 0;
  let policySummary = '';

  if (params.booking.amountPaid <= 0) {
    eligibleAmount = 0;
    policySummary = 'No online payment captured; booking cancelled with zero fee.';
  } else if (params.booking.paymentOption === 'pre_booking') {
    eligibleAmount = 0;
    policySummary =
      'Pre-booking token is non-refundable for voluntary guest cancellations, subject to applicable law and force majeure review.';
  } else if (hoursUntilCheckIn >= fullRefundHours) {
    eligibleAmount = params.booking.amountPaid;
    policySummary = `Full-payment cancellation >= ${fullRefundHours}h before check-in: 100% eligible for refund.`;
  } else if (hoursUntilCheckIn >= 24) {
    eligibleAmount = Math.round((params.booking.amountPaid * partialPct) / 100);
    policySummary = `Cancelled between 24h and ${fullRefundHours}h prior: ${partialPct}% eligible for refund.`;
  } else {
    eligibleAmount = 0;
    policySummary = 'Cancelled within 24 hours of check-in: non-refundable under standard policy.';
  }

  const refundId = makeId('ref');
  const nights = enumerateDates(params.booking.checkIn, params.booking.checkOut);

  try {
    await runTransaction(db, async (tx) => {
      tx.update(doc(db, 'bookings', params.booking.id), {
        bookingStatus: 'cancelled',
        cancellationReason: params.reason.trim().slice(0, 500),
        updatedAt: serverTimestamp(),
      });

      for (const d of nights) {
        const slotRef = doc(db, 'availability', `${params.booking.propertyId}_${d}`);
        const snap = await tx.get(slotRef);
        if (snap.exists() && snap.data().bookingId === params.booking.id) {
          tx.update(slotRef, {
            status: 'available',
            bookingId: '',
            userId: '',
            holdExpiresAt: 0,
            updatedAt: serverTimestamp(),
          });
        }
      }

      tx.set(doc(db, 'refunds', refundId), {
        id: refundId,
        bookingId: params.booking.id,
        userId: user.uid,
        reason: params.reason.trim().slice(0, 500),
        eligibleAmount,
        refundedAmount: 0,
        status: 'requested',
        policySummary,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    return { refundId, eligibleAmount, policySummary };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `refunds/${refundId}`);
  }
}

export async function submitEnquiry(params: {
  name: string;
  email: string;
  phone?: string;
  destination?: string;
  propertyId?: string;
  checkIn?: string;
  checkOut?: string;
  guestsCount?: number;
  adultsCount?: number;
  childrenCount?: number;
  subject?: string;
  message: string;
}): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error('Please sign in with Google to submit a verified enquiry.');
  const id = makeId('enq');
  try {
    await setDoc(doc(db, 'enquiries', id), {
      id,
      userId: user.uid,
      name: params.name.trim(),
      email: params.email.trim(),
      phone: params.phone?.trim() || '',
      destination: params.destination?.trim() || '',
      propertyId: params.propertyId || '',
      checkIn: params.checkIn || '',
      checkOut: params.checkOut || '',
      guestsCount: params.guestsCount ?? 1,
      adultsCount: params.adultsCount ?? 1,
      childrenCount: params.childrenCount ?? 0,
      subject: params.subject?.trim() || 'Stay Enquiry',
      message: params.message.trim(),
      status: 'new',
      createdAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `enquiries/${id}`);
  }
}

export async function logNotificationAttempt(entry: Omit<NotificationRecord, 'id' | 'createdAt'>): Promise<void> {
  const id = makeId('notif');
  try {
    await setDoc(doc(db, 'notifications', id), {
      ...entry,
      id,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `notifications/${id}`);
  }
}

// ---------------------------------------------------------
// Owner-Only Admin Queries & Mutations
// ---------------------------------------------------------
export async function fetchAdminDashboardData() {
  try {
    const [
      bookingsSnap,
      guestsSnap,
      paymentsSnap,
      refundsSnap,
      bookingAddonsSnap,
      notificationsSnap,
      enquiriesSnap,
      reviewsSnap,
      auditSnap,
      blockedSnap,
      availSnap,
    ] = await Promise.all([
      getDocs(query(collection(db, 'bookings'), orderBy('createdAt', 'desc'), limit(150))),
      getDocs(query(collection(db, 'guests'), limit(150))),
      getDocs(query(collection(db, 'payments'), limit(150))),
      getDocs(query(collection(db, 'refunds'), limit(100))),
      getDocs(query(collection(db, 'bookingAddons'), limit(200))),
      getDocs(query(collection(db, 'notifications'), limit(150))),
      getDocs(query(collection(db, 'enquiries'), limit(100))),
      getDocs(query(collection(db, 'reviews'), limit(100))),
      getDocs(query(collection(db, 'auditLogs'), orderBy('createdAt', 'desc'), limit(150))),
      getDocs(query(collection(db, 'blockedDates'), limit(150))),
      getDocs(query(collection(db, 'availability'), limit(500))),
    ]);

    return {
      bookings: bookingsSnap.docs.map((d) => d.data() as Booking),
      guests: guestsSnap.docs.map((d) => d.data() as Record<string, unknown>),
      payments: paymentsSnap.docs.map((d) => d.data() as PaymentRecord),
      refunds: refundsSnap.docs.map((d) => d.data() as RefundRecord),
      bookingAddons: bookingAddonsSnap.docs.map((d) => d.data() as BookingAddon),
      notifications: notificationsSnap.docs.map((d) => d.data() as NotificationRecord),
      enquiries: enquiriesSnap.docs.map((d) => d.data() as EnquiryRecord),
      reviews: reviewsSnap.docs.map((d) => ({ ...(d.data() as ReviewRecord), id: d.id })),
      auditLogs: auditSnap.docs.map((d) => d.data() as AuditLogRecord),
      blockedDates: blockedSnap.docs.map((d) => d.data() as BlockedDate),
      availability: availSnap.docs.map((d) => d.data() as AvailabilitySlot),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'admin-dashboard');
  }
}

export async function writeAuditLog(action: string, targetCollection: string, targetId: string, summary: string) {
  const user = auth.currentUser;
  if (!user) return;
  const id = makeId('audit');
  try {
    await setDoc(doc(db, 'auditLogs', id), {
      id,
      actorUid: user.uid,
      actorEmail: user.email || '',
      action,
      targetCollection,
      targetId,
      summary: summary.slice(0, 400),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `auditLogs/${id}`);
  }
}

export async function saveProperty(property: Property): Promise<void> {
  try {
    const ref = doc(db, 'properties', property.id);
    const existing = await getDoc(ref);
    await setDoc(ref, {
      ...property,
      createdAt: existing.exists() ? existing.data().createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog('SAVE_PROPERTY', 'properties', property.id, `Saved property ${property.name}`);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `properties/${property.id}`);
  }
}

export async function deleteProperty(propertyId: string, propertyName?: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Owner sign-in required.');

  try {
    const [imgSnap, amenSnap, rulesSnap, blockSnap, availSnap] = await Promise.all([
      getDocs(query(collection(db, 'propertyImages'), where('propertyId', '==', propertyId))),
      getDocs(query(collection(db, 'amenities'), where('propertyId', '==', propertyId))),
      getDocs(query(collection(db, 'pricingRules'), where('propertyId', '==', propertyId))),
      getDocs(query(collection(db, 'blockedDates'), where('propertyId', '==', propertyId))),
      getDocs(query(collection(db, 'availability'), where('propertyId', '==', propertyId))),
    ]);

    const refsToDelete = [
      ...imgSnap.docs.map((d) => d.ref),
      ...amenSnap.docs.map((d) => d.ref),
      ...rulesSnap.docs.map((d) => d.ref),
      ...blockSnap.docs.map((d) => d.ref),
      ...availSnap.docs.map((d) => d.ref),
      doc(db, 'propertyLocations', propertyId),
      doc(db, 'properties', propertyId),
    ];

    const chunkSize = 400;
    for (let i = 0; i < refsToDelete.length; i += chunkSize) {
      const batch = writeBatch(db);
      for (const ref of refsToDelete.slice(i, i + chunkSize)) {
        batch.delete(ref);
      }
      await batch.commit();
    }

    await writeAuditLog(
      'DELETE_PROPERTY',
      'properties',
      propertyId,
      `Permanently removed property ${propertyName || propertyId} and its catalog/schedule metadata`
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `properties/${propertyId}`);
  }
}

export async function deleteDeactivatedProperties(properties: Property[]): Promise<number> {
  const deactivated = properties.filter((p) => !p.isActive);
  for (const prop of deactivated) {
    await deleteProperty(prop.id, prop.name);
  }
  return deactivated.length;
}

export async function savePropertyImage(image: PropertyImage): Promise<void> {
  try {
    await setDoc(doc(db, 'propertyImages', image.id), image);
    await writeAuditLog('SAVE_PROPERTY_IMAGE', 'propertyImages', image.id, `Added/updated photo on ${image.propertyId}`);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `propertyImages/${image.id}`);
  }
}

export async function syncDehradunPhotosToFirestore(): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Owner sign-in required.');
  const dehradunImages = INITIAL_PROPERTY_IMAGES.filter((img) => img.propertyId === 'vanora-dehradun');
  const heroUrl = INITIAL_PROPERTIES[0].heroImageUrl;
  try {
    const batch = writeBatch(db);
    const propRef = doc(db, 'properties', 'vanora-dehradun');
    const propSnap = await getDoc(propRef);
    if (propSnap.exists()) {
      batch.update(propRef, {
        heroImageUrl: heroUrl,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(propRef, {
        ...INITIAL_PROPERTIES[0],
        heroImageUrl: heroUrl,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    for (const img of dehradunImages) {
      batch.set(doc(db, 'propertyImages', img.id), img);
    }
    await batch.commit();
    await writeAuditLog(
      'SYNC_DEHRADUN_PHOTOS',
      'propertyImages',
      'vanora-dehradun',
      `Uploaded ${dehradunImages.length} Dehradun property photographs to Vanora Stays, Dehradun`
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'propertyImages/vanora-dehradun');
  }
}

export async function deletePropertyImage(imageId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'propertyImages', imageId));
    await writeAuditLog('DELETE_PROPERTY_IMAGE', 'propertyImages', imageId, `Removed property photo ${imageId}`);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `propertyImages/${imageId}`);
  }
}

export async function saveAmenity(amenity: Amenity): Promise<void> {
  try {
    await setDoc(doc(db, 'amenities', amenity.id), amenity);
    await writeAuditLog('SAVE_AMENITY', 'amenities', amenity.id, `Saved amenity ${amenity.name}`);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `amenities/${amenity.id}`);
  }
}

export async function deleteAmenity(amenityId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'amenities', amenityId));
    await writeAuditLog('DELETE_AMENITY', 'amenities', amenityId, `Deleted amenity ${amenityId}`);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `amenities/${amenityId}`);
  }
}

export async function savePricingRule(rule: PricingRule): Promise<void> {
  try {
    await setDoc(doc(db, 'pricingRules', rule.id), {
      ...rule,
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog('SAVE_PRICING_RULE', 'pricingRules', rule.id, `Saved rule ${rule.label} (₹${rule.nightlyRate})`);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `pricingRules/${rule.id}`);
  }
}

export async function deletePricingRule(ruleId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'pricingRules', ruleId));
    await writeAuditLog('DELETE_PRICING_RULE', 'pricingRules', ruleId, `Removed pricing rule ${ruleId}`);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `pricingRules/${ruleId}`);
  }
}

export async function saveAddonService(addon: AddonService): Promise<void> {
  try {
    await setDoc(doc(db, 'addonServices', addon.id), {
      ...addon,
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog('SAVE_ADDON', 'addonServices', addon.id, `Updated add-on ${addon.name} (₹${addon.price})`);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `addonServices/${addon.id}`);
  }
}

export async function saveCancellationPolicy(policy: CancellationPolicy): Promise<void> {
  try {
    await setDoc(doc(db, 'cancellationPolicies', policy.id), {
      ...policy,
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog('SAVE_POLICY', 'cancellationPolicies', policy.id, `Updated cancellation policy ${policy.title}`);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `cancellationPolicies/${policy.id}`);
  }
}

export async function savePlatformSettings(settings: PlatformSettings): Promise<void> {
  try {
    await setDoc(doc(db, 'settings', 'public'), {
      ...settings,
      id: 'public',
      whatsappNumber: (settings.whatsappNumber || '').trim().slice(0, 32),
      contactEmail: (settings.contactEmail || '').trim().slice(0, 160),
      ownerDisplayName: (settings.ownerDisplayName || '').trim().slice(0, 120),
      upiId: (settings.upiId || '').trim().slice(0, 120),
      upiPayeeName: (settings.upiPayeeName || '').trim().slice(0, 120),
      upiQrCodeUrl: (settings.upiQrCodeUrl || '').trim().slice(0, 1000),
      manualPaymentInstructions: (settings.manualPaymentInstructions || '').trim().slice(0, 800),
      googleAnalyticsId: (settings.googleAnalyticsId || '').trim().slice(0, 40),
      googleSiteVerification: (settings.googleSiteVerification || '').trim().slice(0, 120),
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog(
      'UPDATE_SETTINGS',
      'settings',
      'public',
      `Token ₹${settings.preBookingTokenAmount}, Full-Pay Discount ₹${settings.fullPaymentDiscount}`
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'settings/public');
  }
}

export async function lockDatesByOwner(params: {
  propertyId: string;
  startDate: string;
  endDate: string;
  reasonType: BlockReasonType;
  note: string;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Owner authentication required.');
  const nights = enumerateDates(params.startDate, params.endDate);
  if (nights.length === 0) throw new Error('End date must be after start date.');

  const blockId = makeId('blk');
  const slotStatus = params.reasonType === 'maintenance' ? 'maintenance' : 'blocked';

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'blockedDates', blockId), {
      id: blockId,
      propertyId: params.propertyId,
      startDate: params.startDate,
      endDate: params.endDate,
      reasonType: params.reasonType,
      note: params.note.trim(),
      createdByUid: user.uid,
      createdAt: serverTimestamp(),
    });

    for (const dateStr of nights) {
      const slotId = `${params.propertyId}_${dateStr}`;
      batch.set(doc(db, 'availability', slotId), {
        id: slotId,
        propertyId: params.propertyId,
        date: dateStr,
        status: slotStatus,
        bookingId: blockId,
        userId: user.uid,
        holdExpiresAt: 0,
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
    await writeAuditLog(
      'LOCK_DATES',
      'blockedDates',
      blockId,
      `Locked ${params.startDate} to ${params.endDate} on ${params.propertyId} (${params.reasonType})`
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `blockedDates/${blockId}`);
  }
}

export async function unlockDatesByOwner(block: BlockedDate): Promise<void> {
  const nights = enumerateDates(block.startDate, block.endDate);
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'blockedDates', block.id));
    for (const dateStr of nights) {
      const slotId = `${block.propertyId}_${dateStr}`;
      batch.set(doc(db, 'availability', slotId), {
        id: slotId,
        propertyId: block.propertyId,
        date: dateStr,
        status: 'available',
        bookingId: '',
        userId: '',
        holdExpiresAt: 0,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    await writeAuditLog(
      'UNLOCK_DATES',
      'blockedDates',
      block.id,
      `Unlocked ${block.startDate} to ${block.endDate} on ${block.propertyId}`
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `blockedDates/${block.id}`);
  }
}

export async function recordVerifiedOfflinePayment(params: {
  booking: Booking;
  amount: number;
  gateway: Exclude<PaymentGateway, 'razorpay'>;
  referenceNote: string;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Owner authentication required.');
  if (params.amount <= 0) throw new Error('Amount must be greater than zero.');

  const paymentId = makeId('pay');
  const hasTariff = params.booking.totalPayable > 0;
  const newPaid = hasTariff
    ? Math.min(params.booking.totalPayable, params.booking.amountPaid + params.amount)
    : params.booking.amountPaid + params.amount;
  const newBalance = hasTariff ? Math.max(0, params.booking.totalPayable - newPaid) : 0;
  const nextStatus: PaymentStatus = hasTariff
    ? newBalance === 0
      ? 'Paid'
      : 'Partially Paid'
    : 'Partially Paid';
  const nights = enumerateDates(params.booking.checkIn, params.booking.checkOut);

  try {
    await runTransaction(db, async (tx) => {
      const locSnap =
        hasTariff && nextStatus === 'Paid' && newBalance === 0
          ? await tx.get(doc(db, 'propertyLocations', params.booking.propertyId))
          : null;

      tx.set(doc(db, 'payments', paymentId), {
        id: paymentId,
        transactionId: `OFFLINE-${Date.now()}`,
        bookingId: params.booking.id,
        userId: params.booking.userId,
        gateway: params.gateway,
        amount: params.amount,
        currency: 'INR',
        paymentType: newBalance === 0 ? 'balance' : 'token',
        status: 'Paid',
        verifiedByOwner: true,
        reviewedAt: serverTimestamp(),
        receiptNumber: `RCPT-OFF-${Math.random().toString(36).slice(2, 7).toUpperCase()}`,
        referenceNote: params.referenceNote.trim() || 'Verified offline payment by owner',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const nextBookingStatus =
        params.booking.bookingStatus === 'pending' || params.booking.bookingStatus === 'requested'
          ? 'confirmed'
          : params.booking.bookingStatus;

      if (nextBookingStatus === 'confirmed') {
        for (const d of nights) {
          tx.set(doc(db, 'availability', `${params.booking.propertyId}_${d}`), {
            id: `${params.booking.propertyId}_${d}`,
            propertyId: params.booking.propertyId,
            date: d,
            status: 'reserved',
            bookingId: params.booking.id,
            userId: params.booking.userId,
            holdExpiresAt: 0,
            updatedAt: serverTimestamp(),
          });
        }
      }

      const locationPatch: Record<string, unknown> = {};
      if (nextStatus === 'Paid' && newBalance === 0 && locSnap?.exists()) {
        const loc = locSnap.data() as PropertyLocation;
        if (loc.exactAddress) {
          locationPatch.locationUnlocked = true;
          locationPatch.unlockedAddress = loc.exactAddress.slice(0, 500);
          locationPatch.arrivalInstructions = (loc.arrivalInstructions || '').slice(0, 1000);
          locationPatch.unlockedMapLink = (loc.mapLink || '').slice(0, 400);
        }
      }

      tx.update(doc(db, 'bookings', params.booking.id), {
        bookingStatus: nextBookingStatus,
        paymentStatus: nextStatus,
        amountPaid: newPaid,
        balanceDue: newBalance,
        ...locationPatch,
        updatedAt: serverTimestamp(),
      });
    });

    await writeAuditLog(
      'RECORD_OFFLINE_PAYMENT',
      'payments',
      paymentId,
      `Recorded ₹${params.amount} (${params.gateway}) for ${params.booking.bookingCode}`
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `payments/${paymentId}`);
  }
}

export async function adminVerifyPendingPayment(payment: PaymentRecord, booking: Booking): Promise<void> {
  const hasTariff = booking.totalPayable > 0;
  const newPaid = hasTariff
    ? Math.min(booking.totalPayable, booking.amountPaid + payment.amount)
    : booking.amountPaid + payment.amount;
  const newBalance = hasTariff ? Math.max(0, booking.totalPayable - newPaid) : 0;
  const nextPayStatus: PaymentStatus = hasTariff
    ? newBalance === 0
      ? 'Paid'
      : 'Partially Paid'
    : 'Partially Paid';
  const nights = enumerateDates(booking.checkIn, booking.checkOut);

  try {
    await runTransaction(db, async (tx) => {
      const locSnap =
        hasTariff && nextPayStatus === 'Paid' && newBalance === 0
          ? await tx.get(doc(db, 'propertyLocations', booking.propertyId))
          : null;

      tx.update(doc(db, 'payments', payment.id), {
        status: 'Paid',
        verifiedByOwner: true,
        reviewedAt: serverTimestamp(),
        receiptNumber: payment.receiptNumber || `RCPT-MAN-${Math.random().toString(36).slice(2, 7).toUpperCase()}`,
        updatedAt: serverTimestamp(),
      });

      const nextBookingStatus =
        booking.bookingStatus === 'pending' || booking.bookingStatus === 'requested'
          ? 'confirmed'
          : booking.bookingStatus;

      if (nextBookingStatus === 'confirmed') {
        for (const d of nights) {
          tx.set(doc(db, 'availability', `${booking.propertyId}_${d}`), {
            id: `${booking.propertyId}_${d}`,
            propertyId: booking.propertyId,
            date: d,
            status: 'reserved',
            bookingId: booking.id,
            userId: booking.userId,
            holdExpiresAt: 0,
            updatedAt: serverTimestamp(),
          });
        }
      }

      const locationPatch: Record<string, unknown> = {};
      if (nextPayStatus === 'Paid' && newBalance === 0 && locSnap?.exists()) {
        const loc = locSnap.data() as PropertyLocation;
        if (loc.exactAddress) {
          locationPatch.locationUnlocked = true;
          locationPatch.unlockedAddress = loc.exactAddress.slice(0, 500);
          locationPatch.arrivalInstructions = (loc.arrivalInstructions || '').slice(0, 1000);
          locationPatch.unlockedMapLink = (loc.mapLink || '').slice(0, 400);
        }
      }

      tx.update(doc(db, 'bookings', booking.id), {
        bookingStatus: nextBookingStatus,
        paymentStatus: nextPayStatus,
        amountPaid: newPaid,
        balanceDue: newBalance,
        ...locationPatch,
        updatedAt: serverTimestamp(),
      });
    });

    await writeAuditLog(
      'VERIFY_GUEST_PAYMENT',
      'payments',
      payment.id,
      `Verified manual payment ₹${payment.amount} (${payment.transactionId}) for ${booking.bookingCode}${newBalance === 0 ? ' — Full Payment & Location Unlocked' : ''}`
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `payments/${payment.id}`);
  }
}

export async function adminRejectPendingPayment(
  payment: PaymentRecord,
  booking: Booking,
  reason: string
): Promise<void> {
  const cleanReason = reason.trim().slice(0, 300) || 'Payment proof could not be verified against bank settlement.';
  const restoredPaymentStatus: PaymentStatus =
    booking.amountPaid > 0 ? (booking.balanceDue === 0 ? 'Paid' : 'Partially Paid') : 'Failed';

  try {
    await runTransaction(db, async (tx) => {
      tx.update(doc(db, 'payments', payment.id), {
        status: 'Failed',
        verifiedByOwner: false,
        rejectionReason: cleanReason,
        reviewedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      tx.update(doc(db, 'bookings', booking.id), {
        paymentStatus: restoredPaymentStatus,
        updatedAt: serverTimestamp(),
      });
    });

    await writeAuditLog(
      'REJECT_GUEST_PAYMENT',
      'payments',
      payment.id,
      `Rejected manual payment ₹${payment.amount} (${payment.transactionId}) for ${booking.bookingCode}: ${cleanReason}`
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `payments/${payment.id}`);
  }
}

export async function adminUpdateBooking(params: {
  booking: Booking;
  updates: Partial<Booking>;
  auditSummary: string;
}): Promise<void> {
  try {
    await runTransaction(db, async (tx) => {
      const oldNights = enumerateDates(params.booking.checkIn, params.booking.checkOut);
      const nextCheckIn = params.updates.checkIn || params.booking.checkIn;
      const nextCheckOut = params.updates.checkOut || params.booking.checkOut;
      const nextPropertyId = params.updates.propertyId || params.booking.propertyId;
      const nextStatus = params.updates.bookingStatus || params.booking.bookingStatus;

      if (nextCheckIn !== params.booking.checkIn || nextCheckOut !== params.booking.checkOut || nextStatus === 'cancelled') {
        for (const d of oldNights) {
          tx.set(doc(db, 'availability', `${params.booking.propertyId}_${d}`), {
            id: `${params.booking.propertyId}_${d}`,
            propertyId: params.booking.propertyId,
            date: d,
            status: 'available',
            bookingId: '',
            userId: '',
            holdExpiresAt: 0,
            updatedAt: serverTimestamp(),
          });
        }
      }

      if (nextStatus !== 'cancelled' && nextStatus !== 'expired' && nextStatus !== 'requested') {
        const newNights = enumerateDates(nextCheckIn, nextCheckOut);
        for (const d of newNights) {
          tx.set(doc(db, 'availability', `${nextPropertyId}_${d}`), {
            id: `${nextPropertyId}_${d}`,
            propertyId: nextPropertyId,
            date: d,
            status: nextStatus === 'pending' ? 'pending' : 'reserved',
            bookingId: params.booking.id,
            userId: params.booking.userId,
            holdExpiresAt: 0,
            updatedAt: serverTimestamp(),
          });
        }
      }

      tx.update(doc(db, 'bookings', params.booking.id), {
        ...params.updates,
        updatedAt: serverTimestamp(),
      });
    });

    await writeAuditLog('UPDATE_BOOKING', 'bookings', params.booking.id, params.auditSummary);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `bookings/${params.booking.id}`);
  }
}

export async function adminCreateManualBooking(params: {
  property: Property;
  guestName: string;
  guestEmail: string;
  guestPhone: string;
  checkIn: string;
  checkOut: string;
  guestsCount: number;
  totalPayable: number;
  amountPaid: number;
  paymentOption: 'pre_booking' | 'full_payment';
  specialRequests?: string;
}): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error('Owner authentication required.');
  const nights = enumerateDates(params.checkIn, params.checkOut);
  if (nights.length === 0) throw new Error('Check-out must be after check-in.');

  const bookingId = makeId('bk');
  const bookingCode = `VNR-M${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  const balanceDue = Math.max(0, params.totalPayable - params.amountPaid);
  const paymentStatus: PaymentStatus =
    params.amountPaid <= 0 ? 'Unpaid' : balanceDue === 0 ? 'Paid' : 'Partially Paid';

  try {
    await runTransaction(db, async (tx) => {
      for (const d of nights) {
        const slotRef = doc(db, 'availability', `${params.property.id}_${d}`);
        const snap = await tx.get(slotRef);
        if (snap.exists() && snap.data().status !== 'available') {
          throw new Error(`Date ${d} is occupied (${snap.data().status}).`);
        }
      }

      const locSnap =
        paymentStatus === 'Paid' && balanceDue === 0
          ? await tx.get(doc(db, 'propertyLocations', params.property.id))
          : null;

      for (const d of nights) {
        tx.set(doc(db, 'availability', `${params.property.id}_${d}`), {
          id: `${params.property.id}_${d}`,
          propertyId: params.property.id,
          date: d,
          status: 'reserved',
          bookingId,
          userId: user.uid,
          holdExpiresAt: 0,
          updatedAt: serverTimestamp(),
        });
      }

      const locationPatch: Record<string, unknown> = {};
      if (paymentStatus === 'Paid' && balanceDue === 0 && locSnap?.exists()) {
        const loc = locSnap.data() as PropertyLocation;
        if (loc.exactAddress) {
          locationPatch.locationUnlocked = true;
          locationPatch.unlockedAddress = loc.exactAddress.slice(0, 500);
          locationPatch.arrivalInstructions = (loc.arrivalInstructions || '').slice(0, 1000);
          locationPatch.unlockedMapLink = (loc.mapLink || '').slice(0, 400);
        }
      }

      tx.set(doc(db, 'bookings', bookingId), {
        id: bookingId,
        bookingCode,
        userId: user.uid,
        propertyId: params.property.id,
        propertyName: params.property.name,
        guestName: params.guestName.trim(),
        guestEmail: params.guestEmail.trim(),
        guestPhone: params.guestPhone.trim(),
        checkIn: params.checkIn,
        checkOut: params.checkOut,
        nights: nights.length,
        guestsCount: params.guestsCount,
        adultsCount: params.guestsCount,
        childrenCount: 0,
        paymentOption: params.paymentOption,
        accommodationSubtotal: params.totalPayable,
        addonsTotal: 0,
        discountAmount: 0,
        totalPayable: params.totalPayable,
        tokenAmount: params.paymentOption === 'pre_booking' ? params.amountPaid : 0,
        amountPaid: params.amountPaid,
        balanceDue,
        bookingStatus: 'confirmed',
        paymentStatus,
        checkInClearance: balanceDue === 0,
        ...locationPatch,
        acceptedTokenNonRefundable: true,
        acceptedPolicies: true,
        specialRequests: params.specialRequests || '',
        source: 'owner_manual',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    await writeAuditLog(
      'CREATE_MANUAL_BOOKING',
      'bookings',
      bookingId,
      `Manual reservation ${bookingCode} for ${params.guestName} (${params.checkIn} to ${params.checkOut})`
    );
    return bookingId;
  } catch (err) {
    if (err instanceof Error && err.message.includes('occupied')) throw err;
    handleFirestoreError(err, OperationType.CREATE, `bookings/${bookingId}`);
  }
}

export async function adminUpdateRefundStatus(params: {
  refund: RefundRecord;
  booking: Booking;
  status: RefundStatus;
  refundedAmount: number;
  razorpayRefundId?: string;
}): Promise<void> {
  try {
    await runTransaction(db, async (tx) => {
      tx.update(doc(db, 'refunds', params.refund.id), {
        status: params.status,
        refundedAmount: params.refundedAmount,
        razorpayRefundId: params.razorpayRefundId || params.refund.razorpayRefundId || '',
        updatedAt: serverTimestamp(),
      });

      if (params.status === 'processed' || params.status === 'initiated') {
        const nextPayStatus: PaymentStatus =
          params.refundedAmount >= params.booking.amountPaid && params.booking.amountPaid > 0
            ? 'Refunded'
            : 'Partially Refunded';
        tx.update(doc(db, 'bookings', params.booking.id), {
          paymentStatus: nextPayStatus,
          updatedAt: serverTimestamp(),
        });
      }
    });

    await writeAuditLog(
      'UPDATE_REFUND',
      'refunds',
      params.refund.id,
      `Refund ${params.refund.id} marked ${params.status} (₹${params.refundedAmount})`
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `refunds/${params.refund.id}`);
  }
}

export async function adminUpdateAddonApproval(
  bookingAddonId: string,
  approvalStatus: 'approved' | 'declined'
): Promise<void> {
  try {
    await updateDoc(doc(db, 'bookingAddons', bookingAddonId), { approvalStatus });
    await writeAuditLog('UPDATE_ADDON_APPROVAL', 'bookingAddons', bookingAddonId, `Add-on ${bookingAddonId} marked ${approvalStatus}`);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `bookingAddons/${bookingAddonId}`);
  }
}

export async function adminUpdateEnquiryStatus(enquiryId: string, status: 'new' | 'in_progress' | 'resolved'): Promise<void> {
  try {
    await updateDoc(doc(db, 'enquiries', enquiryId), { status });
    await writeAuditLog('UPDATE_ENQUIRY', 'enquiries', enquiryId, `Enquiry ${enquiryId} set to ${status}`);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `enquiries/${enquiryId}`);
  }
}

export async function submitVerifiedGuestReview(params: {
  booking: Booking;
  rating: number;
  comment: string;
}): Promise<ReviewRecord> {
  const user = auth.currentUser;
  if (!user) throw new Error('Please sign in with Google to leave a verified review.');
  if (params.booking.userId !== user.uid) {
    throw new Error('Only the guest who completed this booking can leave a review.');
  }
  if (!isBookingEligibleForReview(params.booking)) {
    throw new Error('Only verified guests with a confirmed and paid stay can leave a review.');
  }

  const wholeRating = Math.round(params.rating);
  if (!Number.isInteger(wholeRating) || wholeRating < 1 || wholeRating > 5) {
    throw new Error('Please select a rating between 1 and 5 stars.');
  }

  const cleanComment = params.comment.trim().slice(0, 1200);
  if (cleanComment.length < 5) {
    throw new Error('Please write at least 5 characters sharing your stay experience.');
  }

  const reviewId = `rev-${params.booking.id}`;
  const ref = doc(db, 'reviews', reviewId);
  const guestName = (params.booking.guestName || user.displayName || 'Verified Guest').trim().slice(0, 120);
  const stayDate = `${params.booking.checkIn} to ${params.booking.checkOut}`.slice(0, 40);

  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      throw new Error('A verified review has already been submitted for this stay.');
    }

    await setDoc(ref, {
      id: reviewId,
      propertyId: params.booking.propertyId,
      bookingId: params.booking.id,
      bookingCode: params.booking.bookingCode.slice(0, 32),
      userId: user.uid,
      guestName,
      stayDate,
      rating: wholeRating,
      comment: cleanComment,
      isPublished: true,
      createdAt: serverTimestamp(),
    });

    return {
      id: reviewId,
      propertyId: params.booking.propertyId,
      bookingId: params.booking.id,
      bookingCode: params.booking.bookingCode.slice(0, 32),
      userId: user.uid,
      guestName,
      stayDate,
      rating: wholeRating,
      comment: cleanComment,
      isPublished: true,
    };
  } catch (err) {
    if (err instanceof Error && err.message.includes('already been submitted')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.CREATE, `reviews/${reviewId}`);
  }
}

export async function adminDeleteReview(review: ReviewRecord): Promise<void> {
  try {
    await deleteDoc(doc(db, 'reviews', review.id));
    await writeAuditLog(
      'DELETE_REVIEW',
      'reviews',
      review.id,
      `Removed review by ${review.guestName} (${review.rating}/5) on ${review.propertyId}`
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `reviews/${review.id}`);
  }
}

// ---------------------------------------------------------
// Owner-Only Private Exact Property Locations & Arrival Unlock
// ---------------------------------------------------------
export async function fetchAllPropertyLocationsAdmin(): Promise<PropertyLocation[]> {
  try {
    const snap = await getDocs(query(collection(db, 'propertyLocations'), limit(30)));
    return snap.docs.map((d) => d.data() as PropertyLocation);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'propertyLocations');
  }
}

export async function savePropertyLocation(loc: Omit<PropertyLocation, 'id' | 'updatedAt'>): Promise<void> {
  try {
    await setDoc(doc(db, 'propertyLocations', loc.propertyId), {
      id: loc.propertyId,
      propertyId: loc.propertyId,
      exactAddress: loc.exactAddress.trim().slice(0, 500),
      mapLink: (loc.mapLink || '').trim().slice(0, 400),
      arrivalInstructions: (loc.arrivalInstructions || '').trim().slice(0, 1000),
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog(
      'SAVE_PROPERTY_LOCATION',
      'propertyLocations',
      loc.propertyId,
      `Updated private arrival location for ${loc.propertyId}`
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `propertyLocations/${loc.propertyId}`);
  }
}

export async function adminUnlockBookingLocation(booking: Booking): Promise<void> {
  if (booking.paymentStatus !== 'Paid' || booking.balanceDue > 0) {
    throw new Error('Exact location can only be unlocked after 100% full payment is verified.');
  }
  try {
    const locSnap = await getDoc(doc(db, 'propertyLocations', booking.propertyId));
    if (!locSnap.exists() || !(locSnap.data() as PropertyLocation).exactAddress) {
      throw new Error('Configure the private exact address in Properties tab before unlocking.');
    }
    const loc = locSnap.data() as PropertyLocation;
    await updateDoc(doc(db, 'bookings', booking.id), {
      locationUnlocked: true,
      unlockedAddress: loc.exactAddress.slice(0, 500),
      arrivalInstructions: (loc.arrivalInstructions || '').slice(0, 1000),
      unlockedMapLink: (loc.mapLink || '').slice(0, 400),
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog(
      'UNLOCK_BOOKING_LOCATION',
      'bookings',
      booking.id,
      `Unlocked private arrival location for fully paid booking ${booking.bookingCode}`
    );
  } catch (err) {
    if (err instanceof Error && (err.message.includes('100% full payment') || err.message.includes('Configure the private'))) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, `bookings/${booking.id}`);
  }
}

// ---------------------------------------------------------
// Simple Fast Chat (40-Minute Reply SLA + Admin Fallback)
// ---------------------------------------------------------
export const CHAT_SLA_MINUTES = 40;

export async function getOrCreateGuestChatThread(params: {
  propertyId?: string;
  destination?: string;
}): Promise<ChatThread> {
  const user = auth.currentUser;
  if (!user) throw new Error('Please sign in with Google to start fast host chat.');

  const threadId = `chat-${user.uid}`;
  const ref = doc(db, 'chatThreads', threadId);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as ChatThread;
    }

    const newThread: ChatThread = {
      id: threadId,
      userId: user.uid,
      guestName: (user.displayName || 'Vanora Guest').slice(0, 120),
      guestEmail: (user.email || '').slice(0, 160),
      propertyId: params.propertyId || '',
      destination: params.destination || 'Dehradun',
      status: 'open',
      lastMessageText: '',
      lastSenderRole: 'guest',
      firstGuestMessageAtMs: 0,
      adminRepliedAtMs: 0,
      slaDeadlineAtMs: 0,
      slaMinutes: CHAT_SLA_MINUTES,
      escalatedToWhatsapp: false,
    };

    await setDoc(ref, {
      ...newThread,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return newThread;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `chatThreads/${threadId}`);
  }
}

export async function sendChatMessage(params: {
  threadId: string;
  senderRole: 'guest' | 'admin';
  text: string;
  propertyId?: string;
  destination?: string;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Authentication required.');
  const cleanText = params.text.trim().slice(0, 1200);
  if (!cleanText) return;

  const messageId = makeId('msg');
  const nowMs = Date.now();
  const threadRef = doc(db, 'chatThreads', params.threadId);
  const msgRef = doc(db, 'chatThreads', params.threadId, 'messages', messageId);

  try {
    await runTransaction(db, async (tx) => {
      const threadSnap = await tx.get(threadRef);
      if (!threadSnap.exists()) {
        throw new Error('Chat thread not found.');
      }
      const existingThread = threadSnap.data() as ChatThread;

      tx.set(msgRef, {
        id: messageId,
        threadId: params.threadId,
        senderUid: user.uid,
        senderRole: params.senderRole,
        senderName: (
          params.senderRole === 'admin' ? 'Vanora Stays Host' : user.displayName || existingThread.guestName || 'Guest'
        ).slice(0, 120),
        text: cleanText,
        createdAt: serverTimestamp(),
      });

      if (params.senderRole === 'guest') {
        const shouldStartNewSla =
          !existingThread.firstGuestMessageAtMs ||
          (existingThread.adminRepliedAtMs && existingThread.adminRepliedAtMs >= existingThread.firstGuestMessageAtMs) ||
          existingThread.status === 'resolved';

        const firstMs = shouldStartNewSla ? nowMs : existingThread.firstGuestMessageAtMs || nowMs;
        const deadlineMs = firstMs + CHAT_SLA_MINUTES * 60 * 1000;

        tx.update(threadRef, {
          propertyId: params.propertyId || existingThread.propertyId || '',
          destination: params.destination || existingThread.destination || '',
          status: 'open',
          lastMessageText: cleanText.slice(0, 1000),
          lastSenderRole: 'guest',
          firstGuestMessageAtMs: firstMs,
          slaDeadlineAtMs: deadlineMs,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.update(threadRef, {
          status: 'open',
          lastMessageText: cleanText.slice(0, 1000),
          lastSenderRole: 'admin',
          adminRepliedAtMs: nowMs,
          slaDeadlineAtMs: 0,
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `chatThreads/${params.threadId}/messages/${messageId}`);
  }
}

export async function markChatThreadFallback(threadId: string, escalatedToWhatsapp = true): Promise<void> {
  try {
    await updateDoc(doc(db, 'chatThreads', threadId), {
      status: 'needs_fallback',
      escalatedToWhatsapp,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `chatThreads/${threadId}`);
  }
}

export async function adminResolveChatThread(threadId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'chatThreads', threadId), {
      status: 'resolved',
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog('RESOLVE_CHAT', 'chatThreads', threadId, `Marked fast chat thread ${threadId} resolved`);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `chatThreads/${threadId}`);
  }
}

export function subscribeToChatThread(
  threadId: string,
  onData: (thread: ChatThread | null) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'chatThreads', threadId),
    (snap) => {
      onData(snap.exists() ? (snap.data() as ChatThread) : null);
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.GET, `chatThreads/${threadId}`);
    }
  );
}

export function subscribeToChatMessages(
  threadId: string,
  onData: (messages: ChatMessage[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const q = query(
    collection(db, 'chatThreads', threadId, 'messages'),
    orderBy('createdAt', 'asc'),
    limit(50)
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => d.data() as ChatMessage));
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, `chatThreads/${threadId}/messages`);
    }
  );
}

export async function fetchAdminChatThreads(): Promise<ChatThread[]> {
  try {
    const q = query(collection(db, 'chatThreads'), orderBy('updatedAt', 'desc'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as ChatThread);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'chatThreads');
  }
}

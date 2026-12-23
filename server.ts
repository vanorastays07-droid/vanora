import 'dotenv/config';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import express, { type NextFunction, type Request, type Response } from 'express';
import { cert, getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import Razorpay from 'razorpay';
import { createTeamPortalRouter } from './server/teamPortalRouter.ts';
import { teamPortalStore } from './server/teamPortalStore.ts';

const __serverDir = path.dirname(fileURLToPath(import.meta.url));

interface FirebaseAppletConfig {
  projectId: string;
  firestoreDatabaseId?: string;
}

function loadFirebaseConfig(): FirebaseAppletConfig {
  const candidates = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
    path.resolve(__serverDir, 'firebase-applet-config.json'),
    path.resolve(__serverDir, '..', 'firebase-applet-config.json'),
  ];
  for (const configPath of candidates) {
    if (fs.existsSync(configPath)) {
      return JSON.parse(fs.readFileSync(configPath, 'utf-8')) as FirebaseAppletConfig;
    }
  }
  return { projectId: process.env.FIREBASE_PROJECT_ID || '' };
}

const fbConfig = loadFirebaseConfig();
if (!getApps().length) {
  const serviceAccountRaw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (serviceAccountRaw) {
    try {
      const parsed = JSON.parse(serviceAccountRaw);
      initializeApp({
        credential: cert(parsed),
        projectId: fbConfig.projectId || parsed.project_id,
      });
    } catch {
      if (fbConfig.projectId) initializeApp({ projectId: fbConfig.projectId });
    }
  } else if (fbConfig.projectId) {
    initializeApp({ projectId: fbConfig.projectId });
  }
}

const OWNER_EMAIL = (process.env.OWNER_EMAIL || 'smathur072002@gmail.com').toLowerCase().trim();
const SIGNING_SECRET = process.env.BOOKING_SIGNING_SECRET || crypto.randomBytes(32).toString('hex');

const processedPaymentIds = new Set<string>();

function isRazorpayConfigured(): boolean {
  return Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);
}

function isLivePaymentsAllowed(): boolean {
  return process.env.ALLOW_LIVE_PAYMENTS === 'true';
}

function isRazorpayLiveKey(): boolean {
  return Boolean(process.env.RAZORPAY_KEY_ID?.startsWith('rzp_live_'));
}

function isRazorpayBlockedByTestMode(): boolean {
  return isRazorpayConfigured() && isRazorpayLiveKey() && !isLivePaymentsAllowed();
}

function isWhatsappConfigured(): boolean {
  return Boolean(process.env.WHATSAPP_API_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);
}

function isSmsConfigured(): boolean {
  return Boolean(process.env.SMS_PROVIDER_URL && process.env.SMS_API_KEY);
}

function isEmailConfigured(): boolean {
  return Boolean(process.env.EMAIL_API_URL && process.env.EMAIL_API_KEY);
}

interface AuthedRequest extends Request {
  user?: DecodedIdToken;
}

async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  if (!token) {
    res.status(401).json({ error: 'Missing bearer token.' });
    return;
  }
  try {
    const app = getApps().length ? getApp() : initializeApp({ projectId: fbConfig.projectId });
    const decoded = await getAuth(app).verifyIdToken(token);
    if (!decoded.email_verified) {
      res.status(403).json({ error: 'Verified email address required.' });
      return;
    }
    req.user = decoded;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired authentication token.' });
  }
}

function requireOwner(req: AuthedRequest, res: Response, next: NextFunction): void {
  const email = req.user?.email?.toLowerCase().trim();
  if (!email || email !== OWNER_EMAIL || !req.user?.email_verified) {
    res.status(403).json({ error: 'Owner authorization required.' });
    return;
  }
  next();
}

function parseDateIso(str: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(str)) return null;
  const d = new Date(`${str}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

function enumerateNights(checkIn: string, checkOut: string): string[] {
  const start = parseDateIso(checkIn);
  const end = parseDateIso(checkOut);
  if (!start || !end || end <= start) return [];
  const dates: string[] = [];
  const cursor = new Date(start);
  while (cursor < end && dates.length < 90) {
    dates.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return dates;
}

function signQuotePayload(payload: Record<string, unknown>): string {
  return crypto
    .createHmac('sha256', SIGNING_SECRET)
    .update(JSON.stringify(payload))
    .digest('hex');
}

function safeTimingEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Razorpay Webhook must receive raw body before express.json()
  app.post('/api/payments/webhook', express.raw({ type: 'application/json' }), (req: Request, res: Response) => {
    const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
    if (!webhookSecret) {
      res.status(503).json({
        code: 'WEBHOOK_NOT_CONFIGURED',
        message: 'RAZORPAY_WEBHOOK_SECRET is not configured on the server.',
      });
      return;
    }

    const signature = String(req.headers['x-razorpay-signature'] || '');
    const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from(JSON.stringify(req.body || {}));
    const expected = crypto.createHmac('sha256', webhookSecret).update(rawBody).digest('hex');

    if (!signature || !safeTimingEqual(signature, expected)) {
      res.status(400).json({ error: 'Invalid Razorpay webhook signature.' });
      return;
    }

    try {
      const event = JSON.parse(rawBody.toString('utf-8')) as {
        event?: string;
        payload?: { payment?: { entity?: { id?: string; order_id?: string; status?: string } } };
      };
      const paymentEntity = event.payload?.payment?.entity;
      if (event.event === 'payment.captured' && paymentEntity?.id) {
        processedPaymentIds.add(paymentEntity.id);
      }
      res.json({ received: true, event: event.event || 'unknown' });
    } catch {
      res.status(400).json({ error: 'Malformed webhook payload.' });
    }
  });

  app.use(express.json({ limit: '1mb' }));

  // Lightweight sliding-window rate limiter for API security
  const rateBuckets = new Map<string, { count: number; resetAt: number }>();
  app.use('/api', (req: Request, res: Response, next: NextFunction) => {
    const key = `${req.ip || 'unknown'}:${req.path.startsWith('/payments') ? 'pay' : 'gen'}`;
    const now = Date.now();
    const limitMax = req.path.startsWith('/payments') ? 25 : 90;
    const bucket = rateBuckets.get(key);
    if (!bucket || bucket.resetAt < now) {
      rateBuckets.set(key, { count: 1, resetAt: now + 60_000 });
      next();
      return;
    }
    if (bucket.count >= limitMax) {
      res.status(429).json({ error: 'Too many requests. Please try again in a minute.' });
      return;
    }
    bucket.count += 1;
    next();
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok', service: 'vanora-stays-api', timestamp: new Date().toISOString() });
  });

  app.get('/api/config/integrations', (_req: Request, res: Response) => {
    const blockedLive = isRazorpayBlockedByTestMode();
    const usableRazorpay = isRazorpayConfigured() && !blockedLive;
    res.json({
      razorpayConfigured: usableRazorpay,
      razorpayKeyId: usableRazorpay ? process.env.RAZORPAY_KEY_ID || null : null,
      paymentMode: isLivePaymentsAllowed() && isRazorpayLiveKey() ? 'live' : 'test_only',
      liveKeysBlocked: blockedLive,
      whatsappConfigured: isWhatsappConfigured(),
      smsConfigured: isSmsConfigured(),
      emailConfigured: isEmailConfigured(),
      ownerEmail: OWNER_EMAIL,
    });
  });

  // Owner-only backend registry of pending integration & configuration slots for later setup
  app.get('/api/admin/backend-checklist', requireAuth, requireOwner, (req: AuthedRequest, res: Response) => {
    const appBaseUrl = process.env.APP_URL || `${req.protocol}://${req.get('host')}`;
    const blockedLive = isRazorpayBlockedByTestMode();
    res.json({
      updatedAt: new Date().toISOString(),
      paymentMode: isLivePaymentsAllowed() && isRazorpayLiveKey() ? 'live' : 'test_only',
      slots: [
        {
          id: 'razorpay_gateway',
          name: 'Razorpay Payment Gateway (Test Mode Only)',
          status: blockedLive ? 'blocked_live_key' : isRazorpayConfigured() ? 'configured_test_mode' : 'deferred_for_later',
          requiredEnvVars: ['RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET'],
          notes:
            'Test payments only until manual and online verification are confirmed smoothly. Live rzp_live_ keys remain blocked unless ALLOW_LIVE_PAYMENTS="true".',
        },
        {
          id: 'razorpay_webhook',
          name: 'Razorpay Webhook Verification',
          status: Boolean(process.env.RAZORPAY_WEBHOOK_SECRET) ? 'configured' : 'deferred_for_later',
          requiredEnvVars: ['RAZORPAY_WEBHOOK_SECRET'],
          webhookEndpoint: `${appBaseUrl}/api/payments/webhook`,
          notes: 'Register this webhook URL in your Razorpay Dashboard once test keys are ready.',
        },
        {
          id: 'whatsapp_business',
          name: 'WhatsApp Business Cloud API (Primary Reminders)',
          status: isWhatsappConfigured() ? 'configured' : 'deferred_for_later',
          requiredEnvVars: ['WHATSAPP_API_TOKEN', 'WHATSAPP_PHONE_NUMBER_ID', 'WHATSAPP_API_VERSION'],
          notes: 'Used for automated booking confirmations and 2-day / 1-day balance reminders. Manual fallback is active.',
        },
        {
          id: 'backup_sms',
          name: 'Backup SMS Gateway',
          status: isSmsConfigured() ? 'configured' : 'deferred_for_later',
          requiredEnvVars: ['SMS_PROVIDER_URL', 'SMS_API_KEY'],
          notes: 'Optional backup channel when WhatsApp delivery is unavailable.',
        },
        {
          id: 'backup_email',
          name: 'Backup Email Gateway',
          status: isEmailConfigured() ? 'configured' : 'deferred_for_later',
          requiredEnvVars: ['EMAIL_API_URL', 'EMAIL_API_KEY', 'EMAIL_FROM'],
          notes: 'Optional transactional email receipt backup.',
        },
        {
          id: 'manual_upi_fallback',
          name: 'Manual UPI / Direct Enquiry Reservation Mode',
          status: isRazorpayConfigured() ? 'optional_fallback' : 'active_fallback',
          requiredEnvVars: [],
          notes: 'Active while Razorpay keys are deferred; guests submit reservation requests or optional UPI UTR references pending owner verification.',
        },
      ],
    });
  });

  // Authoritative server-side booking pricing calculation
  app.post('/api/bookings/quote', (req: Request, res: Response) => {
    const body = req.body as {
      property?: {
        id: string;
        baseNightlyRate: number;
        weekendNightlyRate?: number;
        cleaningFee?: number;
        maxGuests: number;
      };
      pricingRules?: { label: string; startDate: string; endDate: string; nightlyRate: number; isActive: boolean }[];
      addonsCatalog?: {
        id: string;
        name: string;
        price: number;
        pricingUnit: 'per_stay' | 'per_night' | 'per_person';
        requiresApproval: boolean;
        isAvailable: boolean;
      }[];
      selectedAddons?: { addonId: string; quantity: number; guestNote?: string }[];
      settings?: { preBookingTokenAmount?: number; fullPaymentDiscount?: number; holdExpiryMinutes?: number };
      checkIn?: string;
      checkOut?: string;
      guestsCount?: number;
      paymentOption?: 'pre_booking' | 'full_payment';
    };

    if (!body?.property?.id || !body.checkIn || !body.checkOut) {
      res.status(400).json({ error: 'Property, check-in date, and check-out date are required.' });
      return;
    }

    const nightsList = enumerateNights(body.checkIn, body.checkOut);
    if (nightsList.length === 0) {
      res.status(400).json({ error: 'Check-out date must be after check-in date.' });
      return;
    }

    const guestsCount = Math.max(1, Math.min(40, Number(body.guestsCount || 1)));
    if (guestsCount > Number(body.property.maxGuests || 1)) {
      res.status(400).json({ error: `Maximum capacity for this property is ${body.property.maxGuests} guests.` });
      return;
    }

    const baseRate = Math.max(0, Number(body.property.baseNightlyRate || 0));
    const weekendRate = Math.max(0, Number(body.property.weekendNightlyRate ?? baseRate));
    const cleaningFee = Math.max(0, Number(body.property.cleaningFee || 0));
    const activeRules = (body.pricingRules || []).filter((r) => r.isActive);

    const nightlyBreakdown = nightsList.map((dateStr) => {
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

    const catalogMap = new Map((body.addonsCatalog || []).map((a) => [a.id, a]));
    const addonLineItems: {
      addonId: string;
      name: string;
      unitPrice: number;
      quantity: number;
      lineTotal: number;
      requiresApproval: boolean;
      guestNote?: string;
    }[] = [];

    for (const sel of body.selectedAddons || []) {
      const addon = catalogMap.get(sel.addonId);
      if (!addon || !addon.isAvailable) continue;
      const qty = Math.max(1, Math.min(20, Number(sel.quantity || 1)));
      const unitPrice = Math.max(0, Number(addon.price || 0));
      let lineTotal = unitPrice * qty;
      if (addon.pricingUnit === 'per_night') {
        lineTotal = unitPrice * nightsList.length * qty;
      } else if (addon.pricingUnit === 'per_person') {
        lineTotal = unitPrice * guestsCount * qty;
      }
      addonLineItems.push({
        addonId: addon.id,
        name: addon.name,
        unitPrice,
        quantity: qty,
        lineTotal,
        requiresApproval: Boolean(addon.requiresApproval || unitPrice === 0),
        guestNote: sel.guestNote ? String(sel.guestNote).slice(0, 400) : undefined,
      });
    }

    const addonsSubtotal = addonLineItems.reduce((sum, item) => sum + item.lineTotal, 0);
    const hasPendingAddonPricing = addonLineItems.some((item) => item.unitPrice === 0);
    const paymentOption = body.paymentOption === 'full_payment' ? 'full_payment' : 'pre_booking';

    const configuredToken = Math.max(0, Number(body.settings?.preBookingTokenAmount ?? 999));
    const configuredDiscount = Math.max(0, Number(body.settings?.fullPaymentDiscount ?? 1000));
    const holdMinutes = Math.max(5, Math.min(60, Number(body.settings?.holdExpiryMinutes ?? 15)));

    const grossBeforeDiscount = accommodationSubtotal + cleaningFee + addonsSubtotal;
    const discountAmount =
      paymentOption === 'full_payment' ? Math.min(configuredDiscount, accommodationSubtotal) : 0;
    const totalPayable = Math.max(0, grossBeforeDiscount - discountAmount);

    const tokenAmount = paymentOption === 'pre_booking' ? Math.min(configuredToken, totalPayable) : 0;
    const dueNow = paymentOption === 'full_payment' ? totalPayable : tokenAmount;
    const balanceAtProperty = Math.max(0, totalPayable - dueNow);
    const expiresAt = Date.now() + holdMinutes * 60 * 1000;

    const quoteCore = {
      propertyId: body.property.id,
      checkIn: body.checkIn,
      checkOut: body.checkOut,
      nights: nightsList.length,
      guestsCount,
      paymentOption,
      totalPayable,
      dueNow,
      balanceAtProperty,
      tokenAmount,
      discountAmount,
      expiresAt,
    };

    const quoteSignature = signQuotePayload(quoteCore);

    res.json({
      ...quoteCore,
      nightlyBreakdown,
      accommodationSubtotal,
      cleaningFee,
      addonsSubtotal,
      hasPendingAddonPricing,
      addonLineItems,
      quoteSignature,
    });
  });

  // Create Razorpay Order (Test or Live depending on env credentials)
  app.post('/api/payments/create-order', requireAuth, async (req: AuthedRequest, res: Response) => {
    const body = req.body as {
      bookingId?: string;
      bookingCode?: string;
      quoteCore?: Record<string, unknown>;
      quoteSignature?: string;
    };

    if (!body.bookingId || !body.quoteCore || !body.quoteSignature) {
      res.status(400).json({ error: 'Booking ID, quote payload, and quote signature are required.' });
      return;
    }

    const expectedSig = signQuotePayload(body.quoteCore);
    if (!safeTimingEqual(body.quoteSignature, expectedSig)) {
      res.status(400).json({ error: 'Invalid pricing quote signature. Please recalculate your stay total.' });
      return;
    }

    const dueNow = Number(body.quoteCore.dueNow || 0);
    if (dueNow <= 0) {
      res.status(400).json({ error: 'Payable amount must be greater than zero.' });
      return;
    }

    if (!isRazorpayConfigured()) {
      res.status(503).json({
        code: 'RAZORPAY_NOT_CONFIGURED',
        message:
          'Razorpay test credentials (RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET) are not configured yet. Use Manual Payment with Screenshot Upload or add test keys in server Secrets.',
      });
      return;
    }

    if (isRazorpayBlockedByTestMode()) {
      res.status(403).json({
        code: 'TEST_PAYMENTS_ONLY',
        error:
          'Live transactions are blocked in test-only safety mode. Use Razorpay test keys (rzp_test_*) or Manual Payment + Screenshot Upload until verification is finalized.',
      });
      return;
    }

    try {
      const razorpay = new Razorpay({
        key_id: process.env.RAZORPAY_KEY_ID!,
        key_secret: process.env.RAZORPAY_KEY_SECRET!,
      });

      const receipt = `VNR-${String(body.bookingCode || body.bookingId).slice(0, 28)}-${Date.now().toString().slice(-6)}`;
      const order = await razorpay.orders.create({
        amount: Math.round(dueNow * 100),
        currency: 'INR',
        receipt,
        notes: {
          bookingId: body.bookingId,
          userId: req.user!.uid,
          paymentOption: String(body.quoteCore.paymentOption || 'pre_booking'),
        },
      });

      res.json({
        orderId: order.id,
        amount: order.amount,
        currency: order.currency,
        receipt: order.receipt,
        keyId: process.env.RAZORPAY_KEY_ID,
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Unable to create Razorpay order.',
      });
    }
  });

  // Verify Razorpay Payment Signature
  app.post('/api/payments/verify', requireAuth, (req: AuthedRequest, res: Response) => {
    const body = req.body as {
      bookingId?: string;
      razorpay_order_id?: string;
      razorpay_payment_id?: string;
      razorpay_signature?: string;
      amount?: number;
    };

    if (!isRazorpayConfigured()) {
      res.status(503).json({
        code: 'RAZORPAY_NOT_CONFIGURED',
        message: 'Razorpay credentials are not configured on the server.',
      });
      return;
    }

    if (isRazorpayBlockedByTestMode()) {
      res.status(403).json({
        code: 'TEST_PAYMENTS_ONLY',
        error: 'Live transactions are disabled in test-only mode.',
      });
      return;
    }

    const { razorpay_order_id, razorpay_payment_id, razorpay_signature, bookingId, amount } = body;
    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature || !bookingId) {
      res.status(400).json({ error: 'Incomplete Razorpay payment verification parameters.' });
      return;
    }

    if (processedPaymentIds.has(razorpay_payment_id)) {
      res.status(409).json({ error: 'Duplicate payment detected. This payment ID was already processed.' });
      return;
    }

    const expectedSignature = crypto
      .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET!)
      .update(`${razorpay_order_id}|${razorpay_payment_id}`)
      .digest('hex');

    if (!safeTimingEqual(razorpay_signature, expectedSignature)) {
      res.status(400).json({ error: 'Razorpay payment signature verification failed.' });
      return;
    }

    processedPaymentIds.add(razorpay_payment_id);
    const receiptNumber = `RCPT-${new Date().getFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    res.json({
      verified: true,
      transactionId: razorpay_payment_id,
      razorpayOrderId: razorpay_order_id,
      razorpayPaymentId: razorpay_payment_id,
      receiptNumber,
      amount: Number(amount || 0),
      currency: 'INR',
      verifiedAt: new Date().toISOString(),
    });
  });

  // Owner-only Razorpay refund initiation
  app.post('/api/refunds/initiate', requireAuth, requireOwner, async (req: AuthedRequest, res: Response) => {
    const { razorpayPaymentId, amountInr, reason } = req.body as {
      razorpayPaymentId?: string;
      amountInr?: number;
      reason?: string;
    };

    if (!amountInr || amountInr <= 0) {
      res.status(400).json({ error: 'Refund amount must be positive.' });
      return;
    }

    if (!razorpayPaymentId) {
      res.status(400).json({ error: 'Online Razorpay payment ID is required for gateway refund.' });
      return;
    }

    if (!isRazorpayConfigured()) {
      res.status(503).json({
        code: 'RAZORPAY_NOT_CONFIGURED',
        message: 'Razorpay credentials are not configured. Process refund manually via bank/UPI and record status.',
      });
      return;
    }

    if (isRazorpayBlockedByTestMode()) {
      res.status(403).json({
        code: 'TEST_PAYMENTS_ONLY',
        error: 'Live Razorpay refunds are blocked in test-only safety mode.',
      });
      return;
    }

    try {
      const razorpay = new Razorpay({
        key_id: process.env.RAZORPAY_KEY_ID!,
        key_secret: process.env.RAZORPAY_KEY_SECRET!,
      });
      const refund = await razorpay.payments.refund(razorpayPaymentId, {
        amount: Math.round(amountInr * 100),
        notes: { reason: reason || 'Vanora Stays cancellation refund' },
      });
      res.json({
        initiated: true,
        razorpayRefundId: refund.id,
        status: refund.status || 'initiated',
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Razorpay refund initiation failed.',
      });
    }
  });

  // Notification Dispatch (WhatsApp Business primary, SMS/Email backup, honest not_configured fallback)
  app.post('/api/notifications/dispatch', requireAuth, async (req: AuthedRequest, res: Response) => {
    const { channel, recipientPhone, recipientEmail, message, triggerType } = req.body as {
      channel?: 'whatsapp' | 'sms' | 'email';
      recipientPhone?: string;
      recipientEmail?: string;
      message?: string;
      triggerType?: string;
    };

    const chosenChannel = channel || 'whatsapp';
    const cleanPhone = String(recipientPhone || '').replace(/[^\d+]/g, '');
    const cleanMessage = String(message || '').slice(0, 1200);
    const waDigits = cleanPhone.replace(/^\+/, '');
    const waMeUrl = waDigits ? `https://wa.me/${waDigits}?text=${encodeURIComponent(cleanMessage)}` : '';

    if (chosenChannel === 'whatsapp') {
      if (!isWhatsappConfigured()) {
        res.json({
          status: 'not_configured',
          channel: 'whatsapp',
          triggerType,
          waMeUrl,
          manualFallbackText: cleanMessage,
          errorDetail: 'WhatsApp Business Cloud API credentials (WHATSAPP_API_TOKEN, WHATSAPP_PHONE_NUMBER_ID) are not configured.',
        });
        return;
      }

      try {
        const version = process.env.WHATSAPP_API_VERSION || 'v21.0';
        const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID!;
        const resp = await fetch(`https://graph.facebook.com/${version}/${phoneId}/messages`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${process.env.WHATSAPP_API_TOKEN}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            to: waDigits,
            type: 'text',
            text: { body: cleanMessage },
          }),
        });
        const data = (await resp.json()) as { messages?: { id?: string }[]; error?: { message?: string } };
        if (!resp.ok) {
          res.json({
            status: 'failed',
            channel: 'whatsapp',
            waMeUrl,
            errorDetail: data.error?.message || `WhatsApp API error ${resp.status}`,
          });
          return;
        }
        res.json({
          status: 'sent',
          channel: 'whatsapp',
          providerMessageId: data.messages?.[0]?.id || '',
        });
        return;
      } catch (err) {
        res.json({
          status: 'failed',
          channel: 'whatsapp',
          waMeUrl,
          errorDetail: err instanceof Error ? err.message : 'WhatsApp delivery request failed.',
        });
        return;
      }
    }

    if (chosenChannel === 'sms') {
      if (!isSmsConfigured()) {
        res.json({
          status: 'not_configured',
          channel: 'sms',
          manualFallbackText: cleanMessage,
          errorDetail: 'Backup SMS gateway credentials (SMS_PROVIDER_URL, SMS_API_KEY) are not configured.',
        });
        return;
      }
      try {
        const resp = await fetch(process.env.SMS_PROVIDER_URL!, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${process.env.SMS_API_KEY}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ to: cleanPhone, message: cleanMessage }),
        });
        res.json({
          status: resp.ok ? 'sent' : 'failed',
          channel: 'sms',
          errorDetail: resp.ok ? undefined : `SMS provider returned HTTP ${resp.status}`,
        });
        return;
      } catch (err) {
        res.json({
          status: 'failed',
          channel: 'sms',
          errorDetail: err instanceof Error ? err.message : 'SMS request failed.',
        });
        return;
      }
    }

    // Email backup channel
    if (!isEmailConfigured()) {
      res.json({
        status: 'not_configured',
        channel: 'email',
        manualFallbackText: cleanMessage,
        errorDetail: 'Backup Email gateway credentials (EMAIL_API_URL, EMAIL_API_KEY) are not configured.',
      });
      return;
    }

    try {
      const resp = await fetch(process.env.EMAIL_API_URL!, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.EMAIL_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: process.env.EMAIL_FROM || 'reservations@stayvanora.com',
          to: recipientEmail,
          subject: `Vanora Stays Update (${triggerType || 'Reservation'})`,
          text: cleanMessage,
        }),
      });
      res.json({
        status: resp.ok ? 'sent' : 'failed',
        channel: 'email',
        errorDetail: resp.ok ? undefined : `Email provider returned HTTP ${resp.status}`,
      });
    } catch (err) {
      res.json({
        status: 'failed',
        channel: 'email',
        errorDetail: err instanceof Error ? err.message : 'Email request failed.',
      });
    }
  });

  // Independent Team Admin Portal & Public Blog API
  app.use(createTeamPortalRouter());

  // SEO: Robots & Sitemap
  app.get('/robots.txt', (req: Request, res: Response) => {
    const rawBase = process.env.APP_URL || `${req.protocol}://${req.get('host')}` || 'https://stayvanora.com';
    const baseUrl = rawBase.replace(/\/+$/, '');
    res.type('text/plain').send(`User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /team-admin\nSitemap: ${baseUrl}/sitemap.xml\n`);
  });

  app.get('/sitemap.xml', (req: Request, res: Response) => {
    const rawBase = process.env.APP_URL || `${req.protocol}://${req.get('host')}` || 'https://stayvanora.com';
    const baseUrl = rawBase.replace(/\/+$/, '');
    const routes = [
      '/',
      '/properties',
      '/properties/dehradun',
      '/properties/gurgaon',
      '/book',
      '/experiences',
      '/offers',
      '/blog',
      '/banner',
      '/about',
      '/contact',
      '/policies/cancellation',
      '/policies/privacy',
      '/policies/terms',
      ...teamPortalStore.getPublishedSlugs().map((slug) => `/blog/${slug}`),
    ];
    const urls = routes
      .map(
        (route) =>
          `<url><loc>${baseUrl}${route}</loc><changefreq>weekly</changefreq><priority>${route === '/' ? '1.0' : route.startsWith('/blog/') ? '0.7' : '0.8'}</priority></url>`
      )
      .join('\n  ');
    res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  ${urls}
</urlset>`);
  });

  // Return clean JSON 404 for unknown API routes before SPA fallback
  app.all('/api/*', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Vite Dev Middleware (AI Studio / local dev) or Static Production Build (Hostinger / Cloud Run)
  const entryScript = path.basename(process.argv[1] || '');
  const isProduction =
    process.env.NODE_ENV === 'production' ||
    process.env.HOSTINGER === 'true' ||
    entryScript === 'server.js';

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    app.use((req, res, next) => {
      if (req.path !== '/@vite/client') return next();
      delete req.headers['if-none-match'];
      const chunks: Buffer[] = [];
      const origWrite = res.write.bind(res);
      const origEnd = res.end.bind(res);
      res.write = ((chunk: unknown, encoding?: unknown, cb?: unknown) => {
        if (chunk) {
          const enc = typeof encoding === 'string' ? (encoding as BufferEncoding) : 'utf8';
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), enc));
        }
        if (typeof encoding === 'function') (encoding as () => void)();
        else if (typeof cb === 'function') (cb as () => void)();
        return true;
      }) as typeof res.write;
      res.end = ((chunk?: unknown, encoding?: unknown, cb?: unknown) => {
        if (chunk && typeof chunk !== 'function') {
          const enc = typeof encoding === 'string' ? (encoding as BufferEncoding) : 'utf8';
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), enc));
        }
        const raw = Buffer.concat(chunks).toString('utf8');
        const patched = raw.replace(
          'transport.connect(createHMRHandler(handleMessage));',
          '/* HMR WebSocket disabled */'
        );
        res.removeHeader('Content-Length');
        res.removeHeader('ETag');
        res.write = origWrite;
        res.end = origEnd;
        const callback =
          typeof chunk === 'function'
            ? (chunk as () => void)
            : typeof encoding === 'function'
              ? (encoding as () => void)
              : typeof cb === 'function'
                ? (cb as () => void)
                : undefined;
        return origEnd(patched, 'utf8', callback);
      }) as typeof res.end;
      next();
    });
    app.use(vite.middlewares);
  } else {
    const distCandidates = [
      path.resolve(process.cwd(), 'dist'),
      __serverDir,
      path.resolve(process.cwd()),
    ];
    const distPath =
      distCandidates.find((dir) => fs.existsSync(path.join(dir, 'index.html'))) ||
      path.resolve(process.cwd(), 'dist');
    const indexHtmlPath = path.join(distPath, 'index.html');

    // Never expose bundled server code, sourcemaps, dotfiles, or local team data store publicly
    app.use((req: Request, res: Response, next: NextFunction) => {
      const p = req.path.toLowerCase();
      if (
        p === '/server.js' ||
        p === '/server.ts' ||
        p === '/data' ||
        p.startsWith('/data/') ||
        p.startsWith('/.') ||
        p.endsWith('.map')
      ) {
        res.status(404).send('Not found');
        return;
      }
      next();
    });

    app.use(
      express.static(distPath, {
        dotfiles: 'deny',
        maxAge: '7d',
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('.html')) {
            res.setHeader('Cache-Control', 'no-cache');
          } else if (filePath.includes(`${path.sep}assets${path.sep}`) && !filePath.includes('aistudio')) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      })
    );
    app.get('*', (_req: Request, res: Response) => {
      if (!fs.existsSync(indexHtmlPath)) {
        res.status(503).send('Application build not found. Run npm run build first.');
        return;
      }
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(indexHtmlPath);
    });
  }

  const port = Number(process.env.PORT || 3000);
  const httpServer = app.listen(port, '0.0.0.0', () => {
    console.log(`Vanora Stays server running on port ${port}`);
  });

  // Graceful shutdown for Hostinger Passenger / PM2 / container restarts
  const shutdown = (signal: string) => {
    console.log(`Received ${signal}, shutting down Vanora Stays server...`);
    httpServer.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 5000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

startServer();

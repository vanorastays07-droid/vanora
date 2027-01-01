export type OwnershipType = 'owned' | 'partner';
export type AvailabilityStatus = 'available' | 'reserved' | 'pending' | 'blocked' | 'maintenance';
export type BlockReasonType = 'owner_personal' | 'maintenance' | 'external_airbnb';
export type PaymentOption = 'pre_booking' | 'full_payment';
export type BookingStatus =
  | 'requested'
  | 'pending'
  | 'confirmed'
  | 'checked_in'
  | 'completed'
  | 'cancelled'
  | 'expired';

export type PaymentStatus =
  | 'Unpaid'
  | 'Pending'
  | 'Partially Paid'
  | 'Paid'
  | 'Failed'
  | 'Overdue'
  | 'Partially Refunded'
  | 'Refunded';

export type PaymentGateway =
  | 'razorpay'
  | 'offline_cash'
  | 'offline_upi'
  | 'offline_bank'
  | 'guest_manual_upi';

export type RefundStatus = 'requested' | 'approved' | 'initiated' | 'processed' | 'rejected';
export type NotificationChannel = 'whatsapp' | 'sms' | 'email';
export type NotificationTrigger =
  | 'booking_confirmation'
  | 'payment_receipt'
  | 'reminder_2_days'
  | 'reminder_1_day'
  | 'checkin_verification';
export type NotificationDeliveryStatus = 'sent' | 'pending_manual' | 'failed' | 'not_configured';

export interface Property {
  id: string;
  slug: string;
  name: string;
  city?: string;
  tagline?: string;
  ownershipType: OwnershipType;
  location: string;
  address?: string;
  description?: string;
  roomDetails?: string;
  bedrooms?: number;
  bathrooms?: number;
  maxGuests: number;
  baseNightlyRate: number;
  weekendNightlyRate?: number;
  cleaningFee?: number;
  checkInTime?: string;
  checkOutTime?: string;
  airbnbUrl?: string;
  heroImageUrl?: string;
  isActive: boolean;
  isFeatured?: boolean;
  configurationPending?: boolean;
  houseRules?: string[];
  facilities?: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PropertyImage {
  id: string;
  propertyId: string;
  url: string;
  caption?: string;
  sortOrder: number;
  isPrimary?: boolean;
}

export interface Amenity {
  id: string;
  propertyId: string;
  name: string;
  category: string;
  description?: string;
  isHighlighted?: boolean;
}

export interface PricingRule {
  id: string;
  propertyId: string;
  label: string;
  startDate: string;
  endDate: string;
  nightlyRate: number;
  minNights?: number;
  isActive: boolean;
  updatedAt?: unknown;
}

export interface AvailabilitySlot {
  id: string;
  propertyId: string;
  date: string;
  status: AvailabilityStatus;
  bookingId?: string;
  userId?: string;
  holdExpiresAt?: number;
  updatedAt?: unknown;
}

export interface BlockedDate {
  id: string;
  propertyId: string;
  startDate: string;
  endDate: string;
  reasonType: BlockReasonType;
  note?: string;
  createdByUid: string;
  createdAt?: unknown;
}

export interface GuestProfile {
  id: string;
  userId: string;
  fullName: string;
  email: string;
  phone: string;
  city?: string;
  idType?: string;
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AddonService {
  id: string;
  name: string;
  category: string;
  description: string;
  imageUrl?: string;
  bookingRequirements?: string;
  guestInstructions?: string;
  price: number;
  pricingUnit: 'per_stay' | 'per_night' | 'per_person';
  propertyIds?: string[];
  isAvailable: boolean;
  requiresApproval: boolean;
  updatedAt?: unknown;
}

export interface SelectedAddonInput {
  addonId: string;
  quantity: number;
  guestNote?: string;
  occasionType?: string;
  occasionDate?: string;
  referencePhotoUrl?: string;
  chefGuestCount?: number;
  mealPreferences?: string;
  dietaryNotes?: string;
}

export interface BookingAddon {
  id: string;
  bookingId: string;
  userId: string;
  addonId: string;
  name: string;
  price: number;
  quantity: number;
  requiresApproval?: boolean;
  approvalStatus: 'approved' | 'pending_approval' | 'declined';
  guestNote?: string;
  occasionType?: string;
  occasionDate?: string;
  referencePhotoUrl?: string;
  chefGuestCount?: number;
  mealPreferences?: string;
  dietaryNotes?: string;
  createdAt?: unknown;
}

export interface Booking {
  id: string;
  bookingCode: string;
  userId: string;
  propertyId: string;
  propertyName?: string;
  guestId?: string;
  guestName: string;
  guestEmail: string;
  guestPhone: string;
  checkIn: string;
  checkOut: string;
  nights: number;
  guestsCount: number;
  adultsCount?: number;
  childrenCount?: number;
  paymentOption: PaymentOption;
  accommodationSubtotal?: number;
  addonsTotal?: number;
  discountAmount?: number;
  totalPayable: number;
  tokenAmount?: number;
  amountPaid: number;
  balanceDue: number;
  bookingStatus: BookingStatus;
  paymentStatus: PaymentStatus;
  manualPaymentReference?: string;
  checkInClearance?: boolean;
  acceptedTokenNonRefundable?: boolean;
  acceptedPolicies: boolean;
  specialRequests?: string;
  holdExpiresAt?: number;
  quoteSignature?: string;
  cancellationReason?: string;
  source?: 'direct_web' | 'owner_manual';
  locationUnlocked?: boolean;
  unlockedAddress?: string;
  arrivalInstructions?: string;
  unlockedMapLink?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PropertyLocation {
  id: string;
  propertyId: string;
  exactAddress: string;
  mapLink?: string;
  arrivalInstructions?: string;
  updatedAt?: unknown;
}

export interface ChatThread {
  id: string;
  userId: string;
  guestName: string;
  guestEmail: string;
  propertyId?: string;
  destination?: string;
  status: 'open' | 'needs_fallback' | 'resolved';
  lastMessageText?: string;
  lastSenderRole: 'guest' | 'admin';
  firstGuestMessageAtMs?: number;
  adminRepliedAtMs?: number;
  slaDeadlineAtMs?: number;
  slaMinutes: number;
  escalatedToWhatsapp?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ChatMessage {
  id: string;
  threadId: string;
  senderUid: string;
  senderRole: 'guest' | 'admin';
  senderName: string;
  text: string;
  createdAt?: unknown;
}

export interface PaymentRecord {
  id: string;
  transactionId: string;
  bookingId: string;
  userId: string;
  gateway: PaymentGateway;
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  amount: number;
  currency: string;
  paymentType: 'token' | 'full' | 'balance' | 'addon';
  status: 'Pending' | 'Paid' | 'Failed';
  verifiedByOwner: boolean;
  receiptNumber?: string;
  referenceNote?: string;
  screenshotUrl?: string;
  rejectionReason?: string;
  reviewedAt?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface RefundRecord {
  id: string;
  bookingId: string;
  userId: string;
  reason: string;
  eligibleAmount: number;
  refundedAmount?: number;
  razorpayRefundId?: string;
  status: RefundStatus;
  policySummary?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CancellationPolicy {
  id: string;
  title: string;
  paymentType: PaymentOption;
  fullRefundHoursBeforeCheckIn?: number;
  partialRefundMinHours?: number;
  partialRefundPercent?: number;
  tokenNonRefundable: boolean;
  legalNotice?: string;
  isActive: boolean;
  updatedAt?: unknown;
}

export interface NotificationRecord {
  id: string;
  bookingId: string;
  channel: NotificationChannel;
  triggerType: NotificationTrigger;
  recipient: string;
  messagePreview?: string;
  status: NotificationDeliveryStatus;
  providerMessageId?: string;
  errorDetail?: string;
  createdAt?: unknown;
}

export interface EnquiryRecord {
  id: string;
  userId: string;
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
  status: 'new' | 'in_progress' | 'resolved';
  createdAt?: unknown;
}

export interface ReviewRecord {
  id: string;
  propertyId: string;
  bookingId: string;
  bookingCode?: string;
  userId: string;
  guestName: string;
  stayDate?: string;
  rating: number;
  comment: string;
  isPublished: boolean;
  createdAt?: unknown;
}

export interface AuditLogRecord {
  id: string;
  actorUid: string;
  actorEmail?: string;
  action: string;
  targetCollection: string;
  targetId: string;
  summary: string;
  createdAt?: unknown;
}

export interface PlatformSettings {
  id: string;
  preBookingTokenAmount: number;
  fullPaymentDiscount: number;
  holdExpiryMinutes: number;
  fullRefundHoursBeforeCheckIn?: number;
  partialRefundPercent?: number;
  whatsappNumber?: string;
  contactEmail?: string;
  ownerDisplayName?: string;
  enableManualPaymentInstructions?: boolean;
  upiId?: string;
  upiPayeeName?: string;
  upiQrCodeUrl?: string;
  manualPaymentInstructions?: string;
  googleAnalyticsId?: string;
  googleSiteVerification?: string;
  updatedAt?: unknown;
}

export interface IntegrationStatus {
  razorpayConfigured: boolean;
  razorpayKeyId: string | null;
  paymentMode?: 'test_only' | 'live';
  liveKeysBlocked?: boolean;
  whatsappConfigured: boolean;
  smsConfigured: boolean;
  emailConfigured: boolean;
  ownerEmail: string;
}

export interface ServerQuoteResponse {
  propertyId: string;
  checkIn: string;
  checkOut: string;
  nights: number;
  guestsCount: number;
  paymentOption: PaymentOption;
  nightlyBreakdown: { date: string; rate: number; ruleLabel: string }[];
  accommodationSubtotal: number;
  cleaningFee: number;
  addonsSubtotal: number;
  hasPendingAddonPricing?: boolean;
  addonLineItems: {
    addonId: string;
    name: string;
    unitPrice: number;
    quantity: number;
    lineTotal: number;
    requiresApproval: boolean;
    guestNote?: string;
  }[];
  discountAmount: number;
  totalPayable: number;
  dueNow: number;
  balanceAtProperty: number;
  tokenAmount: number;
  quoteSignature: string;
  expiresAt: number;
}

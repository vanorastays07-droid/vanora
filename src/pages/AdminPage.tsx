import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  Bell,
  Building2,
  Calendar,
  CheckCircle2,
  CreditCard,
  Database,
  FileText,
  ImagePlus,
  Lock,
  LogOut,
  Mail,
  MapPin,
  MessageSquare,
  Plus,
  RotateCcw,
  Settings,
  ShieldAlert,
  Sliders,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react';
import { AdminCalendarAndLocks } from '../components/admin/AdminCalendarAndLocks';
import { AdminChatInbox } from '../components/admin/AdminChatInbox';
import { AdminFinanceAndOps } from '../components/admin/AdminFinanceAndOps';
import { useAuth } from '../context/AuthContext';
import { useCatalog } from '../context/CatalogContext';
import { GENERATED_IMAGES } from '../lib/catalog';
import { OWNER_EMAIL, uploadFileToStorage } from '../lib/firebase';
import {
  adminCreateManualBooking,
  adminUnlockBookingLocation,
  adminUpdateBooking,
  deleteAmenity,
  deleteDeactivatedProperties,
  deleteProperty,
  deletePropertyImage,
  fetchAdminChatThreads,
  fetchAdminDashboardData,
  fetchAllPropertyLocationsAdmin,
  initializeDefaultCatalog,
  makeId,
  saveAmenity,
  saveProperty,
  savePropertyImage,
  savePropertyLocation,
  syncDehradunPhotosToFirestore,
} from '../lib/firestoreService';
import type {
  AuditLogRecord,
  AvailabilitySlot,
  BlockedDate,
  Booking,
  BookingAddon,
  BookingStatus,
  ChatThread,
  EnquiryRecord,
  NotificationRecord,
  OwnershipType,
  PaymentRecord,
  Property,
  PropertyLocation,
  RefundRecord,
  ReviewRecord,
} from '../types/vanora';

type AdminSection =
  | 'overview'
  | 'properties'
  | 'bookings'
  | 'calendar'
  | 'locks'
  | 'guests'
  | 'payments'
  | 'refunds'
  | 'addons'
  | 'pricing'
  | 'enquiries'
  | 'chat'
  | 'notifications'
  | 'reports'
  | 'settings'
  | 'logs';

const INACTIVITY_LIMIT_MS = 30 * 60 * 1000;
const WARNING_THRESHOLD_MS = 60 * 1000;

export function AdminPage() {
  const { user, authReady, isOwner, signInWithGoogle, logout } = useAuth();
  const {
    properties,
    images,
    amenities,
    addons,
    pricingRules,
    cancellationPolicies,
    settings,
    integrations,
    isSeededInFirestore,
    refreshCatalog,
  } = useCatalog();

  const [section, setSection] = useState<AdminSection>('overview');
  const [loading, setLoading] = useState(false);
  const [actionMsg, setActionMsg] = useState('');
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState('');

  // Idle auto-logout state (30 min timeout, 60s warning)
  const lastActivityRef = useRef<number>(Date.now());
  const [idleWarningSec, setIdleWarningSec] = useState<number | null>(null);

  const [bookings, setBookings] = useState<Booking[]>([]);
  const [guests, setGuests] = useState<Record<string, unknown>[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [refunds, setRefunds] = useState<RefundRecord[]>([]);
  const [bookingAddons, setBookingAddons] = useState<BookingAddon[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [enquiries, setEnquiries] = useState<EnquiryRecord[]>([]);
  const [reviews, setReviews] = useState<ReviewRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [blockedDates, setBlockedDates] = useState<BlockedDate[]>([]);
  const [availability, setAvailability] = useState<AvailabilitySlot[]>([]);
  const [propertyLocations, setPropertyLocations] = useState<PropertyLocation[]>([]);
  const [chatThreads, setChatThreads] = useState<ChatThread[]>([]);

  // Property Editor State
  const [editingProperty, setEditingProperty] = useState<Property | null>(null);
  const [propName, setPropName] = useState('');
  const [propSlug, setPropSlug] = useState('');
  const [propCity, setPropCity] = useState('Dehradun');
  const [propType, setPropType] = useState<OwnershipType>('owned');
  const [propLocation, setPropLocation] = useState('Sahastradhara, Dehradun, Uttarakhand, India');
  const [privExactAddress, setPrivExactAddress] = useState('');
  const [privMapLink, setPrivMapLink] = useState('');
  const [privArrivalInstructions, setPrivArrivalInstructions] = useState('');
  const [propDesc, setPropDesc] = useState('');
  const [propRooms, setPropRooms] = useState('');
  const [propRate, setPropRate] = useState('0');
  const [propWeekendRate, setPropWeekendRate] = useState('0');
  const [propCleaningFee, setPropCleaningFee] = useState('0');
  const [propMaxGuests, setPropMaxGuests] = useState('8');
  const [propBedrooms, setPropBedrooms] = useState('0');
  const [propBathrooms, setPropBathrooms] = useState('0');
  const [propCheckInTime, setPropCheckInTime] = useState('14:00');
  const [propCheckOutTime, setPropCheckOutTime] = useState('11:00');
  const [propFacilitiesText, setPropFacilitiesText] = useState('');
  const [propRulesText, setPropRulesText] = useState('');
  const [propAirbnb, setPropAirbnb] = useState('');
  const [propPending, setPropPending] = useState(true);

  // Gallery & Amenity Manager target property
  const [mediaPropId, setMediaPropId] = useState(properties[0]?.id || 'vanora-dehradun');
  const [newPhotoUrl, setNewPhotoUrl] = useState('');
  const [newPhotoCaption, setNewPhotoCaption] = useState('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  const [newAmenName, setNewAmenName] = useState('');
  const [newAmenCat, setNewAmenCat] = useState('Essentials');
  const [newAmenDesc, setNewAmenDesc] = useState('');
  const [newAmenHighlight, setNewAmenHighlight] = useState(true);

  // Manual Booking State
  const [showManualForm, setShowManualForm] = useState(false);
  const [manPropId, setManPropId] = useState(properties[0]?.id || 'vanora-dehradun');
  const [manName, setManName] = useState('');
  const [manEmail, setManEmail] = useState('');
  const [manPhone, setManPhone] = useState('');
  const [manCheckIn, setManCheckIn] = useState('');
  const [manCheckOut, setManCheckOut] = useState('');
  const [manGuests, setManGuests] = useState('2');
  const [manTotal, setManTotal] = useState('0');
  const [manPaid, setManPaid] = useState('999');

  // Booking Filters & Edit Dates State
  const [editingBookingId, setEditingBookingId] = useState<string | null>(null);
  const [editCheckIn, setEditCheckIn] = useState('');
  const [editCheckOut, setEditCheckOut] = useState('');
  const [bookingFilter, setBookingFilter] = useState('');
  const [bookingPropFilter, setBookingPropFilter] = useState('all');
  const [bookingStatusFilter, setBookingStatusFilter] = useState('all');

  // Deactivated property permanent removal state
  const [removingPropId, setRemovingPropId] = useState<string | null>(null);
  const [confirmDeletePropId, setConfirmDeletePropId] = useState<string | null>(null);
  const [removingAllDeactivated, setRemovingAllDeactivated] = useState(false);
  const [confirmDeleteAllDeactivated, setConfirmDeleteAllDeactivated] = useState(false);

  const activeProperties = properties.filter((p) => p.isActive);
  const deactivatedProperties = properties.filter((p) => !p.isActive);

  useEffect(() => {
    document.title = 'Owner Admin Portal – Vanora Stays';
  }, []);

  useEffect(() => {
    const manualPool = activeProperties.length > 0 ? activeProperties : properties;
    if (manualPool.length > 0 && !manualPool.some((p) => p.id === manPropId)) {
      setManPropId(manualPool[0].id);
    }
    if (properties.length > 0 && !properties.some((p) => p.id === mediaPropId)) {
      setMediaPropId(properties[0].id);
    }
  }, [properties, activeProperties, manPropId, mediaPropId]);

  // Automatic 30-minute inactivity logout for owner session security
  useEffect(() => {
    if (!authReady || !isOwner) {
      setIdleWarningSec(null);
      return;
    }

    const markActive = () => {
      lastActivityRef.current = Date.now();
      setIdleWarningSec(null);
    };

    const events: (keyof WindowEventMap)[] = ['mousemove', 'keydown', 'click', 'scroll', 'touchstart'];
    events.forEach((evt) => window.addEventListener(evt, markActive, { passive: true }));

    const timer = window.setInterval(() => {
      const elapsed = Date.now() - lastActivityRef.current;
      const remaining = INACTIVITY_LIMIT_MS - elapsed;
      if (remaining <= 0) {
        window.clearInterval(timer);
        logout();
      } else if (remaining <= WARNING_THRESHOLD_MS) {
        setIdleWarningSec(Math.ceil(remaining / 1000));
      } else {
        setIdleWarningSec(null);
      }
    }, 5000);

    return () => {
      window.clearInterval(timer);
      events.forEach((evt) => window.removeEventListener(evt, markActive));
    };
  }, [authReady, isOwner, logout]);

  const loadAdminData = useCallback(async () => {
    if (!isOwner) return;
    setLoading(true);
    try {
      const [data, locs, threads] = await Promise.all([
        fetchAdminDashboardData(),
        fetchAllPropertyLocationsAdmin(),
        fetchAdminChatThreads(),
      ]);
      setBookings(data.bookings);
      setGuests(data.guests);
      setPayments(data.payments);
      setRefunds(data.refunds);
      setBookingAddons(data.bookingAddons);
      setNotifications(data.notifications);
      setEnquiries(data.enquiries);
      setReviews(data.reviews);
      setAuditLogs(data.auditLogs);
      setBlockedDates(data.blockedDates);
      setAvailability(data.availability);
      setPropertyLocations(locs);
      setChatThreads(threads);
    } catch (err) {
      setActionMsg(err instanceof Error ? err.message : 'Unable to fetch admin records.');
    } finally {
      setLoading(false);
    }
  }, [isOwner]);

  useEffect(() => {
    if (authReady && isOwner) {
      loadAdminData();
    }
  }, [authReady, isOwner, loadAdminData]);

  async function refreshAll() {
    await Promise.all([refreshCatalog(), loadAdminData()]);
  }

  function startEditProperty(p: Property | null) {
    setEditingProperty(p);
    if (p) {
      const privLoc = propertyLocations.find((l) => l.propertyId === p.id);
      setMediaPropId(p.id);
      setPropName(p.name);
      setPropSlug(p.slug);
      setPropCity(p.city || '');
      setPropType(p.ownershipType);
      setPropLocation(p.location);
      setPrivExactAddress(privLoc?.exactAddress || '');
      setPrivMapLink(privLoc?.mapLink || '');
      setPrivArrivalInstructions(privLoc?.arrivalInstructions || '');
      setPropDesc(p.description || '');
      setPropRooms(p.roomDetails || '');
      setPropRate(String(p.baseNightlyRate));
      setPropWeekendRate(String(p.weekendNightlyRate ?? p.baseNightlyRate));
      setPropCleaningFee(String(p.cleaningFee ?? 0));
      setPropMaxGuests(String(p.maxGuests));
      setPropBedrooms(String(p.bedrooms ?? 0));
      setPropBathrooms(String(p.bathrooms ?? 0));
      setPropCheckInTime(p.checkInTime || '14:00');
      setPropCheckOutTime(p.checkOutTime || '11:00');
      setPropFacilitiesText((p.facilities || []).join(', '));
      setPropRulesText((p.houseRules || []).join('\n'));
      setPropAirbnb(p.airbnbUrl || '');
      setPropPending(Boolean(p.configurationPending));
    } else {
      setPropName('');
      setPropSlug('');
      setPropCity('');
      setPropType('owned');
      setPropLocation('');
      setPrivExactAddress('');
      setPrivMapLink('');
      setPrivArrivalInstructions('');
      setPropDesc('');
      setPropRooms('');
      setPropRate('0');
      setPropWeekendRate('0');
      setPropCleaningFee('0');
      setPropMaxGuests('8');
      setPropBedrooms('0');
      setPropBathrooms('0');
      setPropCheckInTime('14:00');
      setPropCheckOutTime('11:00');
      setPropFacilitiesText('');
      setPropRulesText('Valid government photo ID required at check-in.\nQuiet hours observed after 10:00 PM.');
      setPropAirbnb('');
      setPropPending(true);
    }
  }

  async function handleSaveProperty(e: FormEvent) {
    e.preventDefault();
    if (!propName.trim()) return;
    const cleanSlug = (propSlug || propName)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const id = editingProperty?.id || makeId('prop');
    const facilities = propFacilitiesText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const houseRules = propRulesText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);

    setActionMsg('');
    try {
      await saveProperty({
        id,
        slug: cleanSlug,
        name: propName.trim(),
        city: propCity.trim() || propLocation.split(',')[0]?.trim() || '',
        tagline: editingProperty?.tagline || `${propName.trim()} — ${propLocation}`,
        ownershipType: propType,
        location: propLocation.trim(),
        // Keep public catalog address empty so exact street details stay gated in propertyLocations
        address: '',
        description: propDesc.trim(),
        roomDetails: propRooms.trim(),
        bedrooms: Math.max(0, Number(propBedrooms || 0)),
        bathrooms: Math.max(0, Number(propBathrooms || 0)),
        maxGuests: Math.max(1, Math.min(40, Number(propMaxGuests || 4))),
        baseNightlyRate: Math.max(0, Number(propRate || 0)),
        weekendNightlyRate: Math.max(0, Number(propWeekendRate || propRate || 0)),
        cleaningFee: Math.max(0, Number(propCleaningFee || 0)),
        checkInTime: propCheckInTime.trim() || '14:00',
        checkOutTime: propCheckOutTime.trim() || '11:00',
        airbnbUrl: propAirbnb.trim(),
        heroImageUrl: editingProperty?.heroImageUrl || GENERATED_IMAGES.dehradunHero,
        isActive: editingProperty ? editingProperty.isActive : true,
        isFeatured: editingProperty ? editingProperty.isFeatured : true,
        configurationPending: propPending,
        facilities,
        houseRules,
      });

      if (privExactAddress.trim() || privMapLink.trim() || privArrivalInstructions.trim()) {
        await savePropertyLocation({
          propertyId: id,
          exactAddress: privExactAddress.trim() || propLocation.trim(),
          mapLink: privMapLink.trim(),
          arrivalInstructions: privArrivalInstructions.trim(),
        });
      }

      setActionMsg(`Saved ${propName} and updated private arrival location.`);
      setEditingProperty(null);
      setMediaPropId(id);
      await refreshAll();
    } catch (err) {
      setActionMsg(err instanceof Error ? err.message : 'Unable to save property.');
    }
  }

  async function handlePhotoFileUpload(file: File | undefined) {
    if (!file || !mediaPropId) return;
    setUploadingPhoto(true);
    setActionMsg('');
    try {
      const url = await uploadFileToStorage(`properties/${mediaPropId}`, file);
      const count = images.filter((i) => i.propertyId === mediaPropId).length;
      await savePropertyImage({
        id: makeId('img'),
        propertyId: mediaPropId,
        url,
        caption: newPhotoCaption.trim() || file.name.replace(/\.[^.]+$/, ''),
        sortOrder: count + 1,
        isPrimary: count === 0,
      });
      setNewPhotoCaption('');
      setActionMsg('Uploaded property photograph to Firebase Storage.');
      await refreshAll();
    } catch (err) {
      setActionMsg(err instanceof Error ? err.message : 'Photo upload failed. Paste an image URL instead.');
    } finally {
      setUploadingPhoto(false);
    }
  }

  async function handleAddPhotoByUrl(e: FormEvent) {
    e.preventDefault();
    if (!newPhotoUrl.trim() || !mediaPropId) return;
    setActionMsg('');
    try {
      const count = images.filter((i) => i.propertyId === mediaPropId).length;
      await savePropertyImage({
        id: makeId('img'),
        propertyId: mediaPropId,
        url: newPhotoUrl.trim(),
        caption: newPhotoCaption.trim() || 'Property photograph',
        sortOrder: count + 1,
        isPrimary: count === 0,
      });
      setNewPhotoUrl('');
      setNewPhotoCaption('');
      setActionMsg('Added property photograph URL.');
      await refreshAll();
    } catch (err) {
      setActionMsg(err instanceof Error ? err.message : 'Unable to add photograph.');
    }
  }

  async function handleAddAmenity(e: FormEvent) {
    e.preventDefault();
    if (!newAmenName.trim() || !mediaPropId) return;
    setActionMsg('');
    try {
      await saveAmenity({
        id: makeId('amen'),
        propertyId: mediaPropId,
        name: newAmenName.trim(),
        category: newAmenCat.trim() || 'Essentials',
        description: newAmenDesc.trim(),
        isHighlighted: newAmenHighlight,
      });
      setNewAmenName('');
      setNewAmenDesc('');
      setActionMsg('Added property amenity.');
      await refreshAll();
    } catch (err) {
      setActionMsg(err instanceof Error ? err.message : 'Unable to save amenity.');
    }
  }

  async function handleManualBooking(e: FormEvent) {
    e.preventDefault();
    const prop = properties.find((p) => p.id === manPropId);
    if (!prop) return;
    setActionMsg('');
    try {
      await adminCreateManualBooking({
        property: prop,
        guestName: manName,
        guestEmail: manEmail,
        guestPhone: manPhone,
        checkIn: manCheckIn,
        checkOut: manCheckOut,
        guestsCount: Number(manGuests),
        totalPayable: Number(manTotal),
        amountPaid: Number(manPaid),
        paymentOption: Number(manPaid) >= Number(manTotal) ? 'full_payment' : 'pre_booking',
      });
      setShowManualForm(false);
      setManName('');
      setManEmail('');
      setManPhone('');
      setActionMsg('Manual reservation created and calendar updated.');
      await refreshAll();
    } catch (err) {
      setActionMsg(err instanceof Error ? err.message : 'Manual booking failed.');
    }
  }

  async function handleOwnerSignIn() {
    setAuthError('');
    setSigningIn(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(
        err instanceof Error
          ? err.message
          : 'Unable to start Google Sign-In. Please allow popups and try again.'
      );
    } finally {
      setSigningIn(false);
    }
  }

  const serverOwnerEmail = (integrations.ownerEmail || '').toLowerCase().trim();
  const ownerEmailMismatch =
    Boolean(serverOwnerEmail) && serverOwnerEmail !== OWNER_EMAIL.toLowerCase().trim();

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F7F6F2] flex items-center justify-center p-8 text-sm text-[#525B54]">
        Verifying owner session...
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-[#F7F6F2] flex items-center justify-center px-4 py-16">
        <div className="max-w-md w-full bg-white border border-[#E2DDD3] rounded-xl p-8 space-y-5">
          <div>
            <p className="text-xs font-medium text-[#525B54] mb-1">Private Owner Portal</p>
            <h1 className="font-serif-display text-3xl text-[#1D231F]">Vanora Stays Admin</h1>
          </div>
          <p className="text-sm text-[#525B54] leading-relaxed">
            Access is restricted to the single allowlisted owner account (<strong>{OWNER_EMAIL}</strong>). Public registration and staff accounts are disabled.
          </p>
          {ownerEmailMismatch && (
            <div className="p-3 bg-[#EFECE6] border border-[#8C6D46]/40 rounded-lg text-xs text-[#1D231F] leading-relaxed">
              <strong className="text-[#8C6D46]">Owner email mismatch detected:</strong> The app allowlist expects{' '}
              <strong>{OWNER_EMAIL}</strong>, while the live server is configured with{' '}
              <strong>{integrations.ownerEmail}</strong>.
            </div>
          )}
          {authError && (
            <div
              role="alert"
              className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 leading-relaxed"
            >
              {authError}
            </div>
          )}
          <button
            type="button"
            disabled={signingIn}
            onClick={handleOwnerSignIn}
            className="w-full py-3 bg-[#234232] text-white text-sm font-medium rounded-lg hover:bg-[#1A3326] disabled:opacity-60"
          >
            {signingIn ? 'Opening Google Sign-In...' : 'Sign In with Owner Google Account'}
          </button>
          <p className="text-[11px] text-[#525B54] leading-relaxed">
            If the popup does not open inside an embedded preview, open this site directly in a browser tab and allow popups.
          </p>
          <div className="pt-3 border-t border-[#E2DDD3] flex items-center justify-between text-xs text-[#525B54]">
            <a
              href="https://accounts.google.com/signin/recovery"
              target="_blank"
              rel="noreferrer"
              className="underline hover:text-[#1D231F]"
            >
              Google Password Reset
            </a>
            <Link to="/" className="underline hover:text-[#1D231F]">
              Return to Website
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (!isOwner) {
    return (
      <div className="min-h-screen bg-[#F7F6F2] flex items-center justify-center px-4 py-16">
        <div className="max-w-md w-full bg-white border border-red-200 rounded-xl p-8 space-y-4">
          <div className="flex items-center gap-2 text-red-700">
            <ShieldAlert className="w-5 h-5" aria-hidden="true" />
            <h1 className="font-serif-display text-2xl">Owner Access Restricted</h1>
          </div>
          <p className="text-sm text-[#525B54]">
            Signed in as <strong>{user.email}</strong>
            {!user.emailVerified ? ' (email not verified)' : ''}, which is not on the single-owner allowlist (
            <strong>{OWNER_EMAIL}</strong>).
          </p>
          {ownerEmailMismatch && (
            <div className="p-3 bg-[#EFECE6] border border-[#8C6D46]/40 rounded-lg text-xs text-[#1D231F] leading-relaxed">
              Note: The live server environment currently uses <strong>{integrations.ownerEmail}</strong>, while the frontend and Firestore rules allowlist <strong>{OWNER_EMAIL}</strong>.
            </div>
          )}
          {authError && (
            <div
              role="alert"
              className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 leading-relaxed"
            >
              {authError}
            </div>
          )}
          <div className="flex flex-wrap gap-3 pt-2">
            <button
              type="button"
              disabled={signingIn}
              onClick={handleOwnerSignIn}
              className="px-4 py-2 bg-[#234232] text-white text-xs font-medium rounded-lg hover:bg-[#1A3326] disabled:opacity-60"
            >
              {signingIn ? 'Opening Google...' : 'Switch Google Account'}
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthError('');
                logout();
              }}
              className="px-4 py-2 bg-[#1D231F] text-white text-xs font-medium rounded-lg"
            >
              Sign Out
            </button>
            <Link to="/" className="px-4 py-2 border border-[#E2DDD3] text-xs font-medium rounded-lg">
              Back to Website
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const navItems: { id: AdminSection; label: string; icon: typeof BarChart3 }[] = [
    { id: 'overview', label: 'Overview', icon: BarChart3 },
    { id: 'properties', label: 'Properties', icon: Building2 },
    { id: 'bookings', label: 'Bookings', icon: FileText },
    { id: 'calendar', label: 'Booking Calendar', icon: Calendar },
    { id: 'locks', label: 'Date Locking', icon: Lock },
    { id: 'guests', label: 'Guests', icon: Users },
    { id: 'payments', label: 'Payments', icon: CreditCard },
    { id: 'refunds', label: 'Refunds & Policy', icon: RotateCcw },
    { id: 'addons', label: 'Add-on Services', icon: Sparkles },
    { id: 'pricing', label: 'Pricing Rules', icon: Sliders },
    { id: 'chat', label: 'Fast Chat (40m SLA)', icon: MessageSquare },
    { id: 'enquiries', label: 'Enquiries & Reviews', icon: Mail },
    { id: 'notifications', label: 'Notifications', icon: Bell },
    { id: 'reports', label: 'Reports', icon: BarChart3 },
    { id: 'settings', label: 'Settings & Backup', icon: Settings },
    { id: 'logs', label: 'Activity Logs', icon: Activity },
  ];

  // 11 Dashboard KPIs
  const todayIso = new Date().toISOString().slice(0, 10);
  const currentMonthPrefix = todayIso.slice(0, 7);
  const thirtyDaysLaterIso = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);

  const activePropertiesCount = properties.filter((p) => p.isActive).length;
  const totalBookingsCount = bookings.length;
  const upcomingCount = bookings.filter(
    (b) => b.checkIn >= todayIso && b.bookingStatus !== 'cancelled' && b.bookingStatus !== 'expired'
  ).length;
  const pendingOrRequestedCount = bookings.filter(
    (b) => b.bookingStatus === 'pending' || b.bookingStatus === 'requested'
  ).length;
  const confirmedCount = bookings.filter((b) => b.bookingStatus === 'confirmed').length;
  const cancelledCount = bookings.filter((b) => b.bookingStatus === 'cancelled').length;
  const totalCollected = bookings.reduce((s, b) => s + (b.amountPaid || 0), 0);
  const monthlyRevenue = bookings
    .filter((b) => {
      if (b.checkIn.startsWith(currentMonthPrefix)) return true;
      const ts = b.createdAt as { seconds?: number } | undefined;
      if (ts?.seconds) {
        return new Date(ts.seconds * 1000).toISOString().slice(0, 7) === currentMonthPrefix;
      }
      return false;
    })
    .reduce((s, b) => s + (b.amountPaid || 0), 0);
  const outstandingPayments = bookings
    .filter((b) => b.bookingStatus !== 'cancelled' && b.bookingStatus !== 'expired')
    .reduce((s, b) => s + (b.balanceDue || 0), 0);
  const reservedNightsNext30 = availability.filter(
    (slot) => slot.status === 'reserved' && slot.date >= todayIso && slot.date < thirtyDaysLaterIso
  ).length;
  const capacityNights30 = Math.max(1, activePropertiesCount) * 30;
  const occupancyRatePct = Math.min(100, Math.round((reservedNightsNext30 / capacityNights30) * 100));
  const addonRevenue = bookingAddons
    .filter((ba) => ba.approvalStatus !== 'declined')
    .reduce((s, ba) => s + (ba.price || 0), 0);

  const checkInsToday = bookings.filter((b) => b.checkIn === todayIso && b.bookingStatus !== 'cancelled');
  const pendingAddonsCount = bookingAddons.filter((a) => a.approvalStatus === 'pending_approval').length;
  const pendingManualPaymentsCount = payments.filter((p) => p.status === 'Pending' && !p.verifiedByOwner).length;

  const filteredBookings = bookings.filter((b) => {
    const matchesSearch =
      !bookingFilter.trim() ||
      b.bookingCode.toLowerCase().includes(bookingFilter.toLowerCase()) ||
      b.guestName.toLowerCase().includes(bookingFilter.toLowerCase()) ||
      b.guestPhone.toLowerCase().includes(bookingFilter.toLowerCase()) ||
      (b.propertyName || '').toLowerCase().includes(bookingFilter.toLowerCase());
    const matchesProp = bookingPropFilter === 'all' || b.propertyId === bookingPropFilter;
    const matchesStatus = bookingStatusFilter === 'all' || b.bookingStatus === bookingStatusFilter;
    return matchesSearch && matchesProp && matchesStatus;
  });

  const mediaProperty = properties.find((p) => p.id === mediaPropId) || properties[0];
  const propertyGallery = images.filter((img) => img.propertyId === mediaPropId);
  const propertyAmenities = amenities.filter((a) => a.propertyId === mediaPropId);

  return (
    <div className="min-h-screen bg-[#F7F6F2] flex flex-col lg:flex-row">
      {/* Sidebar */}
      <aside className="lg:w-64 bg-white border-b lg:border-b-0 lg:border-r border-[#E2DDD3] shrink-0">
        <div className="p-5 border-b border-[#E2DDD3] flex items-center justify-between">
          <div>
            <Link to="/" className="font-serif-display text-xl font-semibold text-[#1D231F]">
              Vanora Stays
            </Link>
            <p className="text-[11px] text-[#525B54]">Owner Console</p>
          </div>
          <button
            type="button"
            onClick={() => logout()}
            className="p-2 text-[#525B54] hover:text-[#1D231F]"
            title="Sign Out"
            aria-label="Sign Out"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>

        <nav className="p-3 flex lg:flex-col gap-1 overflow-x-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                  active ? 'bg-[#234232] text-white' : 'text-[#525B54] hover:bg-[#EFECE6] hover:text-[#1D231F]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Main Content */}
      <div className="flex-1 p-5 sm:p-8 max-w-6xl">
        {idleWarningSec !== null && (
          <div className="mb-5 p-3.5 bg-amber-50 border border-amber-300 rounded-lg flex flex-wrap items-center justify-between gap-3 text-xs text-amber-950">
            <span>
              Security notice: Owner session will sign out automatically in{' '}
              <strong className="tabular-nums">{idleWarningSec}s</strong> due to inactivity.
            </span>
            <button
              type="button"
              onClick={() => {
                lastActivityRef.current = Date.now();
                setIdleWarningSec(null);
              }}
              className="px-3 py-1 bg-[#234232] text-white font-medium rounded"
            >
              Extend Session
            </button>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-4 pb-5 mb-6 border-b border-[#E2DDD3]">
          <div>
            <p className="text-xs text-[#525B54]">stayvanora.com/admin · {user.email}</p>
            <h1 className="font-serif-display text-3xl text-[#1D231F] capitalize">
              {navItems.find((n) => n.id === section)?.label}
            </h1>
          </div>
          <div className="flex items-center gap-3">
            {!isSeededInFirestore && (
              <button
                type="button"
                onClick={async () => {
                  await initializeDefaultCatalog();
                  setActionMsg('Initialized Dehradun & Gurgaon listings and catalog in Cloud Firestore.');
                  await refreshAll();
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#234232] text-white text-xs font-medium rounded-lg"
              >
                <Database className="w-3.5 h-3.5" aria-hidden="true" />
                Initialize Firestore Catalog
              </button>
            )}
            <Link to="/" className="px-3.5 py-2 border border-[#E2DDD3] bg-white rounded-lg text-xs font-medium">
              Public Site
            </Link>
          </div>
        </div>

        {actionMsg && (
          <div className="mb-6 p-3.5 bg-[#EFECE6] border border-[#E2DDD3] rounded-lg text-xs text-[#1D231F]">
            {actionMsg}
          </div>
        )}

        {loading && <p className="text-xs text-[#525B54] mb-4">Syncing Firestore records...</p>}

        {/* SECTION: OVERVIEW */}
        {section === 'overview' && (
          <div className="space-y-6">
            {/* 11 Core KPIs */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 tabular-nums">
              <div className="bg-white border border-[#E2DDD3] rounded-xl p-5">
                <p className="text-xs text-[#525B54]">Active Properties</p>
                <p className="text-2xl font-semibold text-[#1D231F] mt-1">{activePropertiesCount}</p>
                {deactivatedProperties.length > 0 && (
                  <p className="text-[11px] text-[#8C6D46] mt-0.5">
                    {deactivatedProperties.length} deactivated
                  </p>
                )}
              </div>
              <div className="bg-white border border-[#E2DDD3] rounded-xl p-5">
                <p className="text-xs text-[#525B54]">Total Bookings</p>
                <p className="text-2xl font-semibold text-[#1D231F] mt-1">{totalBookingsCount}</p>
              </div>
              <div className="bg-white border border-[#E2DDD3] rounded-xl p-5">
                <p className="text-xs text-[#525B54]">Upcoming Stays</p>
                <p className="text-2xl font-semibold text-[#234232] mt-1">{upcomingCount}</p>
              </div>
              <div className="bg-white border border-[#E2DDD3] rounded-xl p-5">
                <p className="text-xs text-[#525B54]">Pending / Requested</p>
                <p className="text-2xl font-semibold text-[#8C6D46] mt-1">{pendingOrRequestedCount}</p>
              </div>
              <div className="bg-white border border-[#E2DDD3] rounded-xl p-5">
                <p className="text-xs text-[#525B54]">Confirmed Bookings</p>
                <p className="text-2xl font-semibold text-[#234232] mt-1">{confirmedCount}</p>
              </div>
              <div className="bg-white border border-[#E2DDD3] rounded-xl p-5">
                <p className="text-xs text-[#525B54]">Cancelled Bookings</p>
                <p className="text-2xl font-semibold text-[#525B54] mt-1">{cancelledCount}</p>
              </div>
              <div className="bg-white border border-[#E2DDD3] rounded-xl p-5">
                <p className="text-xs text-[#525B54]">Total Revenue Collected</p>
                <p className="text-2xl font-semibold text-[#234232] mt-1">
                  ₹{totalCollected.toLocaleString('en-IN')}
                </p>
              </div>
              <div className="bg-white border border-[#E2DDD3] rounded-xl p-5">
                <p className="text-xs text-[#525B54]">Monthly Revenue ({currentMonthPrefix})</p>
                <p className="text-2xl font-semibold text-[#234232] mt-1">
                  ₹{monthlyRevenue.toLocaleString('en-IN')}
                </p>
              </div>
              <div className="bg-white border border-[#E2DDD3] rounded-xl p-5">
                <p className="text-xs text-[#525B54]">Outstanding Payments</p>
                <p className="text-2xl font-semibold text-[#8C6D46] mt-1">
                  ₹{outstandingPayments.toLocaleString('en-IN')}
                </p>
              </div>
              <div className="bg-white border border-[#E2DDD3] rounded-xl p-5">
                <p className="text-xs text-[#525B54]">30-Day Occupancy Rate</p>
                <p className="text-2xl font-semibold text-[#1D231F] mt-1">{occupancyRatePct}%</p>
              </div>
              <div className="bg-white border border-[#E2DDD3] rounded-xl p-5">
                <p className="text-xs text-[#525B54]">Add-on Revenue</p>
                <p className="text-2xl font-semibold text-[#1D231F] mt-1">
                  ₹{addonRevenue.toLocaleString('en-IN')}
                </p>
              </div>
              <div className="bg-white border border-[#E2DDD3] rounded-xl p-5">
                <p className="text-xs text-[#525B54]">Pending Approvals</p>
                <p className="text-2xl font-semibold text-[#8C6D46] mt-1">
                  {pendingAddonsCount + pendingManualPaymentsCount}
                </p>
                <p className="text-[11px] text-[#525B54] mt-0.5">
                  {pendingAddonsCount} add-ons · {pendingManualPaymentsCount} UPI checks
                </p>
              </div>
            </div>

            {/* Active Properties Quick Snapshot */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {activeProperties.map((p) => {
                const pBookings = bookings.filter((b) => b.propertyId === p.id && b.bookingStatus !== 'cancelled');
                const pRev = pBookings.reduce((s, b) => s + (b.amountPaid || 0), 0);
                return (
                  <div key={p.id} className="bg-white border border-[#E2DDD3] rounded-xl p-5 flex items-center justify-between gap-4">
                    <div>
                      <p className="text-xs text-[#525B54]">{p.location}</p>
                      <h3 className="font-serif-display text-2xl text-[#1D231F]">{p.name}</h3>
                      <p className="text-xs text-[#525B54] mt-1 tabular-nums">
                        {pBookings.length} active bookings · ₹{pRev.toLocaleString('en-IN')} collected
                        {p.configurationPending ? ' · Config Pending' : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSection('properties');
                        startEditProperty(p);
                      }}
                      className="px-3 py-1.5 border border-[#E2DDD3] rounded-lg text-xs font-medium hover:bg-[#EFECE6]"
                    >
                      Configure
                    </button>
                  </div>
                );
              })}
            </div>

            {/* Check-in Day Payment Verification Status */}
            <div className="bg-white border border-[#E2DDD3] rounded-xl p-6 space-y-4">
              <h2 className="font-serif-display text-2xl text-[#1D231F]">
                Check-In Day Payment Verification ({todayIso})
              </h2>
              {checkInsToday.length === 0 ? (
                <p className="text-sm text-[#525B54]">No guest check-ins scheduled for today.</p>
              ) : (
                <div className="space-y-3">
                  {checkInsToday.map((b) => (
                    <div key={b.id} className="p-4 border border-[#E2DDD3] rounded-lg flex flex-wrap items-center justify-between gap-4 text-xs">
                      <div>
                        <p className="font-semibold text-[#1D231F]">
                          {b.bookingCode} · {b.guestName} · {b.propertyName}
                        </p>
                        <p className="text-[#525B54] tabular-nums">
                          Payment: {b.paymentStatus} · Balance Due: ₹{b.balanceDue.toLocaleString('en-IN')}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          await adminUpdateBooking({
                            booking: b,
                            updates: { checkInClearance: !b.checkInClearance },
                            auditSummary: `Toggled check-in clearance on ${b.bookingCode}`,
                          });
                          await refreshAll();
                        }}
                        className={`px-3 py-1.5 rounded-lg font-medium ${
                          b.checkInClearance
                            ? 'bg-[#234232] text-white'
                            : 'border border-[#8C6D46] text-[#8C6D46]'
                        }`}
                      >
                        {b.checkInClearance ? 'Check-In Cleared' : 'Verify Balance & Grant Clearance'}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* SECTION: PROPERTIES */}
        {section === 'properties' && (
          <div className="space-y-6">
            <div className="flex flex-wrap justify-between items-center gap-3">
              <p className="text-sm text-[#525B54]">
                Configure Vanora Stays Dehradun & Gurgaon listings, photos, amenities, and add new residences.
              </p>
              <button
                type="button"
                onClick={() => startEditProperty(null)}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#234232] text-white text-xs font-medium rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                Add Property
              </button>
            </div>

            <form onSubmit={handleSaveProperty} className="bg-white border border-[#E2DDD3] rounded-xl p-6 space-y-4">
              <h2 className="font-serif-display text-2xl text-[#1D231F]">
                {editingProperty ? `Edit ${editingProperty.name}` : 'Create New Property'}
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <input
                  type="text"
                  placeholder="Property Name"
                  value={propName}
                  onChange={(e) => setPropName(e.target.value)}
                  className="h-10 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg"
                />
                <input
                  type="text"
                  placeholder="URL Slug (e.g. dehradun / gurgaon)"
                  value={propSlug}
                  onChange={(e) => setPropSlug(e.target.value)}
                  className="h-10 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg"
                />
                <input
                  type="text"
                  placeholder="City (e.g. Dehradun / Gurgaon)"
                  value={propCity}
                  onChange={(e) => setPropCity(e.target.value)}
                  className="h-10 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg"
                />
                <select
                  value={propType}
                  onChange={(e) => setPropType(e.target.value as OwnershipType)}
                  className="h-10 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg"
                >
                  <option value="owned">Owned by Vanora Stays</option>
                  <option value="partner">Partner Property</option>
                </select>
                <input
                  type="text"
                  placeholder="Public General Area (e.g. Sahastradhara, Dehradun)"
                  value={propLocation}
                  onChange={(e) => setPropLocation(e.target.value)}
                  className="h-10 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg"
                />
                <input
                  type="text"
                  placeholder="Private Exact Address (unlocked after full payment)"
                  value={privExactAddress}
                  onChange={(e) => setPrivExactAddress(e.target.value)}
                  className="h-10 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg"
                />
                <div>
                  <label htmlFor="prop-rate" className="block text-[11px] font-medium text-[#525B54] mb-1">
                    Base Nightly Rate (₹)
                  </label>
                  <input
                    id="prop-rate"
                    type="number"
                    min={0}
                    placeholder="Base Nightly Rate (₹)"
                    value={propRate}
                    onChange={(e) => setPropRate(e.target.value)}
                    className="w-full h-10 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="prop-weekend-rate" className="block text-[11px] font-medium text-[#525B54] mb-1">
                    Weekend Nightly Rate (₹)
                  </label>
                  <input
                    id="prop-weekend-rate"
                    type="number"
                    min={0}
                    placeholder="Weekend Nightly Rate (₹)"
                    value={propWeekendRate}
                    onChange={(e) => setPropWeekendRate(e.target.value)}
                    className="w-full h-10 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="prop-cleaning-fee" className="block text-[11px] font-medium text-[#525B54] mb-1">
                    Cleaning / Prep Fee (₹)
                  </label>
                  <input
                    id="prop-cleaning-fee"
                    type="number"
                    min={0}
                    placeholder="Cleaning / Prep Fee (₹)"
                    value={propCleaningFee}
                    onChange={(e) => setPropCleaningFee(e.target.value)}
                    className="w-full h-10 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg tabular-nums"
                  />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label htmlFor="prop-max-guests" className="block text-[11px] font-medium text-[#525B54] mb-1">
                      Max Guests
                    </label>
                    <input
                      id="prop-max-guests"
                      type="number"
                      min={1}
                      max={40}
                      placeholder="Max Guests"
                      title="Max Guests (1–40)"
                      value={propMaxGuests}
                      onChange={(e) => setPropMaxGuests(e.target.value)}
                      className="w-full h-10 px-2.5 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg tabular-nums"
                    />
                  </div>
                  <div>
                    <label htmlFor="prop-beds" className="block text-[11px] font-medium text-[#525B54] mb-1">
                      Beds
                    </label>
                    <input
                      id="prop-beds"
                      type="number"
                      min={0}
                      placeholder="Beds"
                      title="Bedrooms"
                      value={propBedrooms}
                      onChange={(e) => setPropBedrooms(e.target.value)}
                      className="w-full h-10 px-2.5 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg tabular-nums"
                    />
                  </div>
                  <div>
                    <label htmlFor="prop-baths" className="block text-[11px] font-medium text-[#525B54] mb-1">
                      Baths
                    </label>
                    <input
                      id="prop-baths"
                      type="number"
                      min={0}
                      placeholder="Baths"
                      title="Bathrooms"
                      value={propBathrooms}
                      onChange={(e) => setPropBathrooms(e.target.value)}
                      className="w-full h-10 px-2.5 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg tabular-nums"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    placeholder="Check-in (14:00)"
                    value={propCheckInTime}
                    onChange={(e) => setPropCheckInTime(e.target.value)}
                    className="h-10 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg tabular-nums"
                  />
                  <input
                    type="text"
                    placeholder="Check-out (11:00)"
                    value={propCheckOutTime}
                    onChange={(e) => setPropCheckOutTime(e.target.value)}
                    className="h-10 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg tabular-nums"
                  />
                </div>
                <input
                  type="url"
                  placeholder="Internal reference URL (never shown publicly)"
                  value={propAirbnb}
                  onChange={(e) => setPropAirbnb(e.target.value)}
                  className="h-10 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg"
                />
              </div>
              <textarea
                rows={2}
                placeholder="Property description"
                value={propDesc}
                onChange={(e) => setPropDesc(e.target.value)}
                className="w-full p-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg text-xs"
              />
              <input
                type="text"
                placeholder="Room details"
                value={propRooms}
                onChange={(e) => setPropRooms(e.target.value)}
                className="w-full h-10 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg text-xs"
              />
              <input
                type="text"
                placeholder="Facilities (comma-separated, e.g. Private Lawn, Gated Parking, Courtyard)"
                value={propFacilitiesText}
                onChange={(e) => setPropFacilitiesText(e.target.value)}
                className="w-full h-10 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg text-xs"
              />
              <textarea
                rows={3}
                placeholder="House rules (one per line)"
                value={propRulesText}
                onChange={(e) => setPropRulesText(e.target.value)}
                className="w-full p-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg text-xs"
              />
              <div className="p-4 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg space-y-2.5 text-xs">
                <p className="font-semibold text-[#1D231F] flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-[#8C6D46]" aria-hidden="true" />
                  Private Arrival Vault (Hidden until 100% Full Payment)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="url"
                    placeholder="Private Google Maps Pin / Directions Link"
                    value={privMapLink}
                    onChange={(e) => setPrivMapLink(e.target.value)}
                    className="h-9 px-3 bg-white border border-[#E2DDD3] rounded-lg"
                  />
                  <input
                    type="text"
                    placeholder="Gate PIN, caretaker phone, or check-in instructions"
                    value={privArrivalInstructions}
                    onChange={(e) => setPrivArrivalInstructions(e.target.value)}
                    className="h-9 px-3 bg-white border border-[#E2DDD3] rounded-lg"
                  />
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs text-[#1D231F]">
                <input
                  type="checkbox"
                  checked={propPending}
                  onChange={(e) => setPropPending(e.target.checked)}
                  className="accent-[#234232]"
                />
                Mark property specifications/pricing as pending owner confirmation
              </label>
              <button type="submit" className="px-5 py-2.5 bg-[#234232] text-white text-xs font-medium rounded-lg">
                Save Property & Private Location
              </button>
            </form>

            {deactivatedProperties.length > 0 && (
              <div className="bg-[#EFECE6] border border-[#8C6D46]/40 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs">
                  <p className="font-semibold text-[#1D231F]">
                    {deactivatedProperties.length} deactivated{' '}
                    {deactivatedProperties.length === 1 ? 'property' : 'properties'} found
                  </p>
                  <p className="text-[#525B54] mt-0.5">
                    Deactivated properties are hidden from guests. Remove them permanently to clean up your catalog (past bookings and reviews remain preserved).
                  </p>
                </div>
                {!confirmDeleteAllDeactivated ? (
                  <button
                    type="button"
                    disabled={removingAllDeactivated}
                    onClick={() => setConfirmDeleteAllDeactivated(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-red-700 text-white rounded-lg text-xs font-medium hover:bg-red-800 disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    Remove All Deactivated ({deactivatedProperties.length})
                  </button>
                ) : (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={removingAllDeactivated}
                      onClick={async () => {
                        setRemovingAllDeactivated(true);
                        setActionMsg('');
                        try {
                          const count = await deleteDeactivatedProperties(properties);
                          setActionMsg(
                            `Permanently removed ${count} deactivated ${count === 1 ? 'property' : 'properties'} from Firestore.`
                          );
                          setConfirmDeleteAllDeactivated(false);
                          setEditingProperty((cur) => (cur && !cur.isActive ? null : cur));
                          await refreshAll();
                        } catch (err) {
                          setActionMsg(err instanceof Error ? err.message : 'Unable to remove deactivated properties.');
                        } finally {
                          setRemovingAllDeactivated(false);
                        }
                      }}
                      className="px-3.5 py-2 bg-red-700 text-white rounded-lg text-xs font-medium hover:bg-red-800 disabled:opacity-50"
                    >
                      {removingAllDeactivated ? 'Removing...' : 'Confirm Delete All'}
                    </button>
                    <button
                      type="button"
                      disabled={removingAllDeactivated}
                      onClick={() => setConfirmDeleteAllDeactivated(false)}
                      className="px-3 py-2 bg-white border border-[#E2DDD3] rounded-lg text-xs font-medium"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            )}

            <div className="space-y-3">
              {properties.map((p) => {
                const linkedBookingsCount = bookings.filter((b) => b.propertyId === p.id).length;
                const isConfirming = confirmDeletePropId === p.id;
                const isRemoving = removingPropId === p.id;
                return (
                  <div
                    key={p.id}
                    className={`border rounded-xl p-5 flex flex-wrap items-center justify-between gap-4 ${
                      p.isActive ? 'bg-white border-[#E2DDD3]' : 'bg-[#F7F6F2] border-[#8C6D46]/40'
                    }`}
                  >
                    <div>
                      <p className="text-xs text-[#525B54]">
                        {p.city || p.location} ·{' '}
                        <span className={p.isActive ? 'text-[#234232] font-medium' : 'text-[#8C6D46] font-medium'}>
                          {p.isActive ? 'Active' : 'Deactivated (Hidden)'}
                        </span>{' '}
                        · {p.configurationPending ? 'Pending Spec Confirmation' : 'Confirmed Listing'}
                      </p>
                      <h3 className="font-serif-display text-2xl text-[#1D231F]">{p.name}</h3>
                      <p className="text-xs text-[#525B54] tabular-nums">
                        {p.baseNightlyRate > 0 ? `₹${p.baseNightlyRate.toLocaleString('en-IN')}/night` : 'Rate on request'} ·{' '}
                        {p.bedrooms || 0} Beds · {p.bathrooms || 0} Baths · Max {p.maxGuests} guests
                        {linkedBookingsCount > 0 && ` · ${linkedBookingsCount} booking${linkedBookingsCount === 1 ? '' : 's'} recorded`}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => startEditProperty(p)}
                        className="px-3.5 py-2 border border-[#E2DDD3] bg-white rounded-lg text-xs font-medium hover:bg-[#EFECE6]"
                      >
                        Edit Details
                      </button>
                      <button
                        type="button"
                        onClick={() => setMediaPropId(p.id)}
                        className="px-3.5 py-2 border border-[#E2DDD3] bg-white rounded-lg text-xs font-medium hover:bg-[#EFECE6]"
                      >
                        Photos & Amenities
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await saveProperty({ ...p, isActive: !p.isActive });
                          await refreshAll();
                        }}
                        className="px-3.5 py-2 border border-[#E2DDD3] bg-white rounded-lg text-xs font-medium"
                      >
                        {p.isActive ? 'Deactivate' : 'Activate'}
                      </button>
                      {!p.isActive && !isConfirming && (
                        <button
                          type="button"
                          disabled={isRemoving}
                          onClick={() => setConfirmDeletePropId(p.id)}
                          className="inline-flex items-center gap-1 px-3.5 py-2 border border-red-200 bg-white text-red-700 rounded-lg text-xs font-medium hover:bg-red-50 disabled:opacity-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          Remove
                        </button>
                      )}
                      {!p.isActive && isConfirming && (
                        <>
                          <button
                            type="button"
                            disabled={isRemoving}
                            onClick={async () => {
                              setRemovingPropId(p.id);
                              setActionMsg('');
                              try {
                                await deleteProperty(p.id, p.name);
                                setActionMsg(`Permanently removed ${p.name} from Firestore.`);
                                setConfirmDeletePropId(null);
                                if (editingProperty?.id === p.id) setEditingProperty(null);
                                await refreshAll();
                              } catch (err) {
                                setActionMsg(err instanceof Error ? err.message : 'Unable to remove property.');
                              } finally {
                                setRemovingPropId(null);
                              }
                            }}
                            className="px-3.5 py-2 bg-red-700 text-white rounded-lg text-xs font-medium hover:bg-red-800 disabled:opacity-50"
                          >
                            {isRemoving ? 'Removing...' : 'Confirm Remove'}
                          </button>
                          <button
                            type="button"
                            disabled={isRemoving}
                            onClick={() => setConfirmDeletePropId(null)}
                            className="px-3 py-2 border border-[#E2DDD3] bg-white rounded-lg text-xs font-medium"
                          >
                            Cancel
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Gallery & Amenities Editor for Selected Property */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-white border border-[#E2DDD3] rounded-xl p-6 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-serif-display text-2xl text-[#1D231F]">
                    Photo Gallery ({mediaProperty?.name})
                  </h3>
                  <select
                    value={mediaPropId}
                    onChange={(e) => setMediaPropId(e.target.value)}
                    className="h-9 px-2.5 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg text-xs"
                  >
                    {properties.map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                </div>

                <div className="space-y-3 p-4 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg text-xs">
                  <input
                    type="text"
                    placeholder="Photo caption (optional)"
                    value={newPhotoCaption}
                    onChange={(e) => setNewPhotoCaption(e.target.value)}
                    className="w-full h-9 px-3 bg-white border border-[#E2DDD3] rounded-lg"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#234232] text-white rounded-lg cursor-pointer">
                      <ImagePlus className="w-3.5 h-3.5" aria-hidden="true" />
                      {uploadingPhoto ? 'Uploading...' : 'Upload Photo File'}
                      <input
                        type="file"
                        accept="image/*"
                        disabled={uploadingPhoto}
                        onChange={(e) => handlePhotoFileUpload(e.target.files?.[0])}
                        className="sr-only"
                      />
                    </label>
                    {mediaPropId === 'vanora-dehradun' && (
                      <button
                        type="button"
                        onClick={async () => {
                          setActionMsg('');
                          try {
                            await syncDehradunPhotosToFirestore();
                            setActionMsg('Synced all 6 uploaded Dehradun photographs to Cloud Firestore.');
                            await refreshAll();
                          } catch (err) {
                            setActionMsg(err instanceof Error ? err.message : 'Unable to sync Dehradun photos.');
                          }
                        }}
                        className="px-3 py-2 border border-[#234232] text-[#234232] bg-white rounded-lg font-medium hover:bg-[#EFECE6]"
                      >
                        Sync 6 Dehradun Photos
                      </button>
                    )}
                    <span className="text-[#525B54]">or paste image URL below</span>
                  </div>
                  <form onSubmit={handleAddPhotoByUrl} className="flex gap-2">
                    <input
                      type="url"
                      placeholder="https://... image URL"
                      value={newPhotoUrl}
                      onChange={(e) => setNewPhotoUrl(e.target.value)}
                      className="flex-1 h-9 px-3 bg-white border border-[#E2DDD3] rounded-lg"
                    />
                    <button type="submit" className="px-3.5 h-9 bg-[#1D231F] text-white rounded-lg">
                      Add URL
                    </button>
                  </form>
                </div>

                <div className="space-y-2.5">
                  {propertyGallery.map((img) => (
                    <div key={img.id} className="flex items-center justify-between gap-3 p-2.5 border border-[#E2DDD3] rounded-lg text-xs">
                      <div className="flex items-center gap-3 min-w-0">
                        <img src={img.url} alt={img.caption || 'Property'} className="w-16 h-12 object-cover rounded" />
                        <div className="truncate">
                          <p className="font-medium text-[#1D231F] truncate">{img.caption || 'Property Photo'}</p>
                          <p className="text-[11px] text-[#525B54]">
                            {mediaProperty?.heroImageUrl === img.url ? 'Primary Hero Image' : `Order #${img.sortOrder}`}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {mediaProperty && mediaProperty.heroImageUrl !== img.url && (
                          <button
                            type="button"
                            onClick={async () => {
                              await saveProperty({ ...mediaProperty, heroImageUrl: img.url });
                              await savePropertyImage({ ...img, isPrimary: true });
                              await refreshAll();
                            }}
                            className="px-2.5 py-1 border border-[#E2DDD3] rounded hover:bg-[#EFECE6]"
                          >
                            Set Hero
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={async () => {
                            await deletePropertyImage(img.id);
                            await refreshAll();
                          }}
                          className="p-1.5 text-red-700 hover:bg-red-50 rounded"
                          aria-label="Delete photograph"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-white border border-[#E2DDD3] rounded-xl p-6 space-y-4">
                <h3 className="font-serif-display text-2xl text-[#1D231F]">
                  Property Amenities ({mediaProperty?.name})
                </h3>
                <form onSubmit={handleAddAmenity} className="space-y-3 p-4 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      placeholder="Amenity Name"
                      value={newAmenName}
                      onChange={(e) => setNewAmenName(e.target.value)}
                      className="h-9 px-3 bg-white border border-[#E2DDD3] rounded-lg"
                    />
                    <input
                      type="text"
                      placeholder="Category (Outdoor, Essentials...)"
                      value={newAmenCat}
                      onChange={(e) => setNewAmenCat(e.target.value)}
                      className="h-9 px-3 bg-white border border-[#E2DDD3] rounded-lg"
                    />
                  </div>
                  <input
                    type="text"
                    placeholder="Brief note"
                    value={newAmenDesc}
                    onChange={(e) => setNewAmenDesc(e.target.value)}
                    className="w-full h-9 px-3 bg-white border border-[#E2DDD3] rounded-lg"
                  />
                  <div className="flex items-center justify-between">
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={newAmenHighlight}
                        onChange={(e) => setNewAmenHighlight(e.target.checked)}
                        className="accent-[#234232]"
                      />
                      Highlight on property card
                    </label>
                    <button type="submit" className="px-4 py-1.5 bg-[#234232] text-white rounded-lg">
                      Add Amenity
                    </button>
                  </div>
                </form>

                <div className="space-y-2">
                  {propertyAmenities.map((a) => (
                    <div key={a.id} className="flex items-center justify-between gap-3 p-3 border border-[#E2DDD3] rounded-lg text-xs">
                      <div>
                        <p className="font-medium text-[#1D231F]">
                          {a.name} · <span className="text-[#525B54]">{a.category}</span>
                        </p>
                        {a.description && <p className="text-[#525B54]">{a.description}</p>}
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteAmenity(a.id);
                          await refreshAll();
                        }}
                        className="p-1.5 text-red-700 hover:bg-red-50 rounded"
                        aria-label="Delete amenity"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* SECTION: BOOKINGS */}
        {section === 'bookings' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="search"
                  placeholder="Filter by code, guest, phone..."
                  value={bookingFilter}
                  onChange={(e) => setBookingFilter(e.target.value)}
                  className="h-10 px-3 w-full sm:w-64 bg-white border border-[#E2DDD3] rounded-lg text-xs"
                />
                <select
                  value={bookingPropFilter}
                  onChange={(e) => setBookingPropFilter(e.target.value)}
                  className="h-10 px-3 bg-white border border-[#E2DDD3] rounded-lg text-xs"
                >
                  <option value="all">All Properties</option>
                  {properties.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.city || p.name}{!p.isActive ? ' (Deactivated)' : ''}
                    </option>
                  ))}
                </select>
                <select
                  value={bookingStatusFilter}
                  onChange={(e) => setBookingStatusFilter(e.target.value)}
                  className="h-10 px-3 bg-white border border-[#E2DDD3] rounded-lg text-xs"
                >
                  <option value="all">All Statuses</option>
                  <option value="requested">Requested</option>
                  <option value="pending">Pending Hold</option>
                  <option value="confirmed">Confirmed</option>
                  <option value="checked_in">Checked In</option>
                  <option value="completed">Completed</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </div>
              <button
                type="button"
                onClick={() => setShowManualForm((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#234232] text-white text-xs font-medium rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                Manual Reservation
              </button>
            </div>

            {showManualForm && (
              <form onSubmit={handleManualBooking} className="bg-white border border-[#E2DDD3] rounded-xl p-6 space-y-4">
                <h2 className="font-serif-display text-2xl text-[#1D231F]">Create Manual Reservation</h2>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <select
                    value={manPropId}
                    onChange={(e) => setManPropId(e.target.value)}
                    className="h-10 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg"
                  >
                    {(activeProperties.length > 0 ? activeProperties : properties).map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    placeholder="Guest Name"
                    value={manName}
                    onChange={(e) => setManName(e.target.value)}
                    required
                    className="h-10 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg"
                  />
                  <input
                    type="email"
                    placeholder="Guest Email"
                    value={manEmail}
                    onChange={(e) => setManEmail(e.target.value)}
                    required
                    className="h-10 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg"
                  />
                  <input
                    type="tel"
                    placeholder="Guest Phone"
                    value={manPhone}
                    onChange={(e) => setManPhone(e.target.value)}
                    required
                    className="h-10 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg tabular-nums"
                  />
                  <input
                    type="date"
                    value={manCheckIn}
                    onChange={(e) => setManCheckIn(e.target.value)}
                    required
                    className="h-10 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg tabular-nums"
                  />
                  <input
                    type="date"
                    value={manCheckOut}
                    onChange={(e) => setManCheckOut(e.target.value)}
                    required
                    className="h-10 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg tabular-nums"
                  />
                  <input
                    type="number"
                    min={1}
                    max={40}
                    placeholder="Guests"
                    title="Number of guests"
                    aria-label="Number of guests"
                    value={manGuests}
                    onChange={(e) => setManGuests(e.target.value)}
                    className="h-10 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg tabular-nums"
                  />
                  <input
                    type="number"
                    placeholder="Total Stay Cost (₹)"
                    value={manTotal}
                    onChange={(e) => setManTotal(e.target.value)}
                    className="h-10 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg tabular-nums"
                  />
                  <input
                    type="number"
                    placeholder="Amount Already Paid (₹)"
                    value={manPaid}
                    onChange={(e) => setManPaid(e.target.value)}
                    className="h-10 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg tabular-nums"
                  />
                </div>
                <button type="submit" className="px-5 py-2.5 bg-[#234232] text-white text-xs font-medium rounded-lg">
                  Confirm Manual Reservation
                </button>
              </form>
            )}

            <div className="space-y-3">
              {filteredBookings.map((b) => (
                <div key={b.id} className="bg-white border border-[#E2DDD3] rounded-xl p-5 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <p className="text-xs font-mono text-[#525B54]">
                        {b.bookingCode} · {b.source || 'direct_web'}
                        {b.manualPaymentReference ? ` · UTR: ${b.manualPaymentReference}` : ''}
                      </p>
                      <h3 className="font-serif-display text-2xl text-[#1D231F]">
                        {b.guestName} — {b.propertyName}
                      </h3>
                      <p className="text-xs text-[#525B54] tabular-nums mt-1">
                        {b.checkIn} to {b.checkOut} ({b.nights} nights · {b.guestsCount} guests
                        {typeof b.adultsCount === 'number'
                          ? ` [${b.adultsCount} Adults, ${b.childrenCount ?? 0} Children]`
                          : ''}
                        ) · {b.guestPhone}
                      </p>
                    </div>

                    <div className="text-right text-xs tabular-nums">
                      <p className="font-semibold text-[#1D231F]">
                        Total: ₹{b.totalPayable.toLocaleString('en-IN')} · Paid: ₹{b.amountPaid.toLocaleString('en-IN')}
                      </p>
                      <p className="text-[#8C6D46]">Balance Due: ₹{b.balanceDue.toLocaleString('en-IN')}</p>
                      <p className="mt-1">
                        Stay: <strong>{b.bookingStatus}</strong> · Pay: <strong>{b.paymentStatus}</strong>
                      </p>
                    </div>
                  </div>

                  {editingBookingId === b.id ? (
                    <div className="pt-3 border-t border-[#E2DDD3] flex flex-wrap items-center gap-2 text-xs">
                      <input
                        type="date"
                        value={editCheckIn}
                        onChange={(e) => setEditCheckIn(e.target.value)}
                        className="h-9 px-2 border border-[#E2DDD3] rounded tabular-nums"
                      />
                      <input
                        type="date"
                        value={editCheckOut}
                        onChange={(e) => setEditCheckOut(e.target.value)}
                        className="h-9 px-2 border border-[#E2DDD3] rounded tabular-nums"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          await adminUpdateBooking({
                            booking: b,
                            updates: { checkIn: editCheckIn, checkOut: editCheckOut },
                            auditSummary: `Rescheduled ${b.bookingCode} to ${editCheckIn} - ${editCheckOut}`,
                          });
                          setEditingBookingId(null);
                          await refreshAll();
                        }}
                        className="px-3 py-1.5 bg-[#234232] text-white rounded"
                      >
                        Save Dates
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingBookingId(null)}
                        className="px-3 py-1.5 border border-[#E2DDD3] rounded"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <div className="pt-3 border-t border-[#E2DDD3] flex flex-wrap items-center gap-2 text-xs">
                      <select
                        value={b.bookingStatus}
                        onChange={async (e) => {
                          const next = e.target.value as BookingStatus;
                          await adminUpdateBooking({
                            booking: b,
                            updates: { bookingStatus: next },
                            auditSummary: `Changed ${b.bookingCode} status to ${next}`,
                          });
                          await refreshAll();
                        }}
                        className="h-8 px-2 border border-[#E2DDD3] rounded bg-[#F7F6F2]"
                      >
                        <option value="requested">Requested</option>
                        <option value="pending">Pending Hold</option>
                        <option value="confirmed">Confirmed</option>
                        <option value="checked_in">Checked In</option>
                        <option value="completed">Completed</option>
                        <option value="cancelled">Cancelled</option>
                      </select>

                      <button
                        type="button"
                        onClick={() => {
                          setEditingBookingId(b.id);
                          setEditCheckIn(b.checkIn);
                          setEditCheckOut(b.checkOut);
                        }}
                        className="px-3 py-1.5 border border-[#E2DDD3] rounded-lg"
                      >
                        Change Dates
                      </button>

                      <button
                        type="button"
                        onClick={async () => {
                          await adminUpdateBooking({
                            booking: b,
                            updates: { checkInClearance: !b.checkInClearance },
                            auditSummary: `Updated check-in clearance on ${b.bookingCode}`,
                          });
                          await refreshAll();
                        }}
                        className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg ${
                          b.checkInClearance ? 'bg-[#234232] text-white' : 'border border-[#E2DDD3]'
                        }`}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        {b.checkInClearance ? 'Clearance Granted' : 'Grant Check-in Clearance'}
                      </button>

                      {b.paymentStatus === 'Paid' && b.balanceDue === 0 && !b.locationUnlocked && (
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await adminUnlockBookingLocation(b);
                              setActionMsg(`Unlocked exact arrival location for ${b.bookingCode}.`);
                              await refreshAll();
                            } catch (err) {
                              setActionMsg(err instanceof Error ? err.message : 'Unable to unlock location.');
                            }
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#8C6D46] text-white rounded-lg"
                        >
                          <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                          Unlock Exact Address
                        </button>
                      )}

                      {b.locationUnlocked && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#EFECE6] text-[#234232] rounded-lg font-medium">
                          <MapPin className="w-3 h-3" aria-hidden="true" />
                          Location Unlocked
                        </span>
                      )}
                    </div>
                  )}
                </div>
              ))}
              {filteredBookings.length === 0 && (
                <div className="bg-white border border-[#E2DDD3] rounded-xl p-8 text-center text-sm text-[#525B54]">
                  No bookings match this filter yet.
                </div>
              )}
            </div>
          </div>
        )}

        {/* SECTION: CALENDAR & DATE LOCKS */}
        {(section === 'calendar' || section === 'locks') && (
          <AdminCalendarAndLocks
            mode={section}
            properties={properties}
            availability={availability}
            blockedDates={blockedDates}
            onRefresh={refreshAll}
          />
        )}

        {/* SECTION: GUESTS */}
        {section === 'guests' && (
          <div className="bg-white border border-[#E2DDD3] rounded-xl overflow-x-auto">
            <div className="p-5 border-b border-[#E2DDD3]">
              <h2 className="font-serif-display text-2xl text-[#1D231F]">Guest Directory</h2>
            </div>
            <table className="w-full text-left text-xs">
              <thead className="bg-[#EFECE6] text-[#525B54]">
                <tr>
                  <th className="p-3">Full Name</th>
                  <th className="p-3">Email</th>
                  <th className="p-3">Phone</th>
                  <th className="p-3">City</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2DDD3]">
                {guests.map((g, idx) => (
                  <tr key={String(g.id || idx)}>
                    <td className="p-3 font-medium">{String(g.fullName || '')}</td>
                    <td className="p-3">{String(g.email || '')}</td>
                    <td className="p-3 tabular-nums">{String(g.phone || '')}</td>
                    <td className="p-3">{String(g.city || '—')}</td>
                  </tr>
                ))}
                {guests.length === 0 && (
                  <tr>
                    <td colSpan={4} className="p-6 text-center text-[#525B54]">No guest records yet.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* SECTION: FAST CHAT (40M SLA) */}
        {section === 'chat' && (
          <AdminChatInbox
            threads={chatThreads}
            properties={properties}
            whatsappNumber={settings.whatsappNumber || ''}
            onRefresh={refreshAll}
          />
        )}

        {/* SECTIONS: FINANCE, OPS, LOGS */}
        {['payments', 'refunds', 'addons', 'pricing', 'enquiries', 'notifications', 'reports', 'settings', 'logs'].includes(
          section
        ) && (
          <AdminFinanceAndOps
            section={section}
            properties={properties}
            images={images}
            amenities={amenities}
            bookings={bookings}
            payments={payments}
            refunds={refunds}
            addons={addons}
            bookingAddons={bookingAddons}
            pricingRules={pricingRules}
            cancellationPolicies={cancellationPolicies}
            notifications={notifications}
            enquiries={enquiries}
            reviews={reviews}
            auditLogs={auditLogs}
            settings={settings}
            integrations={integrations}
            onRefresh={refreshAll}
          />
        )}
      </div>
    </div>
  );
}

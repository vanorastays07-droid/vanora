import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Download, ExternalLink, ImagePlus, Phone, Send, ShieldCheck, Star, Trash2, XCircle } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { uploadFileToStorage } from '../../lib/firebase';
import {
  adminDeleteReview,
  adminRejectPendingPayment,
  adminUpdateAddonApproval,
  adminUpdateEnquiryStatus,
  adminUpdateRefundStatus,
  adminVerifyPendingPayment,
  deletePricingRule,
  logNotificationAttempt,
  makeId,
  recordVerifiedOfflinePayment,
  saveAddonService,
  saveCancellationPolicy,
  savePlatformSettings,
  savePricingRule,
} from '../../lib/firestoreService';
import { calculateAverageRating } from '../../lib/reviews';
import type {
  AddonService,
  Amenity,
  AuditLogRecord,
  Booking,
  BookingAddon,
  CancellationPolicy,
  EnquiryRecord,
  IntegrationStatus,
  NotificationChannel,
  NotificationRecord,
  NotificationTrigger,
  PaymentGateway,
  PaymentRecord,
  PlatformSettings,
  PricingRule,
  Property,
  PropertyImage,
  RefundRecord,
  ReviewRecord,
} from '../../types/vanora';

interface Props {
  section: string;
  properties: Property[];
  images: PropertyImage[];
  amenities: Amenity[];
  bookings: Booking[];
  payments: PaymentRecord[];
  refunds: RefundRecord[];
  addons: AddonService[];
  bookingAddons: BookingAddon[];
  pricingRules: PricingRule[];
  cancellationPolicies: CancellationPolicy[];
  notifications: NotificationRecord[];
  enquiries: EnquiryRecord[];
  reviews: ReviewRecord[];
  auditLogs: AuditLogRecord[];
  settings: PlatformSettings;
  integrations: IntegrationStatus;
  onRefresh: () => Promise<void>;
}

export function AdminFinanceAndOps({
  section,
  properties,
  images,
  amenities,
  bookings,
  payments,
  refunds,
  addons,
  bookingAddons,
  pricingRules,
  cancellationPolicies,
  notifications,
  enquiries,
  reviews,
  auditLogs,
  settings,
  integrations,
  onRefresh,
}: Props) {
  const { getIdToken } = useAuth();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [confirmDeleteReviewId, setConfirmDeleteReviewId] = useState<string | null>(null);

  // Offline Payment & Manual Verification Form
  const [payBookingId, setPayBookingId] = useState(bookings[0]?.id || '');
  const [payAmount, setPayAmount] = useState('');
  const [payGateway, setPayGateway] = useState<Exclude<PaymentGateway, 'razorpay' | 'guest_manual_upi'>>('offline_upi');
  const [payNote, setPayNote] = useState('');
  const [rejectingPayId, setRejectingPayId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  // Addon Editor
  const [editingAddon, setEditingAddon] = useState<AddonService | null>(null);
  const [newAddonName, setNewAddonName] = useState('');
  const [newAddonCat, setNewAddonCat] = useState('Celebration');
  const [newAddonPrice, setNewAddonPrice] = useState('0');
  const [newAddonUnit, setNewAddonUnit] = useState<'per_stay' | 'per_night' | 'per_person'>('per_stay');
  const [newAddonImage, setNewAddonImage] = useState('');
  const [newAddonDesc, setNewAddonDesc] = useState('');
  const [newAddonReqs, setNewAddonReqs] = useState('');
  const [newAddonInstr, setNewAddonInstr] = useState('');
  const [newAddonReqApproval, setNewAddonReqApproval] = useState(true);
  const [uploadingAddonPhoto, setUploadingAddonPhoto] = useState(false);

  // Pricing Rule Form
  const activeProperties = properties.filter((p) => p.isActive);
  const selectableProperties = activeProperties.length > 0 ? activeProperties : properties;
  const [rulePropId, setRulePropId] = useState(selectableProperties[0]?.id || 'vanora-dehradun');
  const [ruleLabel, setRuleLabel] = useState('');
  const [ruleStart, setRuleStart] = useState('');
  const [ruleEnd, setRuleEnd] = useState('');
  const [ruleRate, setRuleRate] = useState('8500');

  // Cancellation Policy Editor
  const [editingPolicy, setEditingPolicy] = useState<CancellationPolicy | null>(null);
  const [polTitle, setPolTitle] = useState('');
  const [polFullHours, setPolFullHours] = useState('72');
  const [polPartialHours, setPolPartialHours] = useState('24');
  const [polPartialPct, setPolPartialPct] = useState('50');
  const [polTokenNonRef, setPolTokenNonRef] = useState(false);
  const [polNotice, setPolNotice] = useState('');

  // Settings Form
  const [tokenAmt, setTokenAmt] = useState(String(settings.preBookingTokenAmount));
  const [discountAmt, setDiscountAmt] = useState(String(settings.fullPaymentDiscount));
  const [holdMins, setHoldMins] = useState(String(settings.holdExpiryMinutes));
  const [refundHours, setRefundHours] = useState(String(settings.fullRefundHoursBeforeCheckIn ?? 72));
  const [partialPct, setPartialPct] = useState(String(settings.partialRefundPercent ?? 50));
  const [waNumber, setWaNumber] = useState(settings.whatsappNumber || '');
  const [contactEmail, setContactEmail] = useState(settings.contactEmail || 'hello@stayvanora.com');
  const [enableManualUpi, setEnableManualUpi] = useState(Boolean(settings.enableManualPaymentInstructions));
  const [upiId, setUpiId] = useState(settings.upiId || '');
  const [upiPayeeName, setUpiPayeeName] = useState(settings.upiPayeeName || 'Vanora Stays');
  const [upiQrCodeUrl, setUpiQrCodeUrl] = useState(settings.upiQrCodeUrl || '');
  const [uploadingQr, setUploadingQr] = useState(false);
  const [manualInstructions, setManualInstructions] = useState(settings.manualPaymentInstructions || '');
  const [gaId, setGaId] = useState(settings.googleAnalyticsId || '');
  const [gscVerification, setGscVerification] = useState(settings.googleSiteVerification || '');

  // Manual Notification Fallback Output
  const [manualFallback, setManualFallback] = useState<{ text: string; waUrl: string; error?: string } | null>(null);

  useEffect(() => {
    setTokenAmt(String(settings.preBookingTokenAmount));
    setDiscountAmt(String(settings.fullPaymentDiscount));
    setHoldMins(String(settings.holdExpiryMinutes));
    setRefundHours(String(settings.fullRefundHoursBeforeCheckIn ?? 72));
    setPartialPct(String(settings.partialRefundPercent ?? 50));
    setWaNumber(settings.whatsappNumber || '');
    setContactEmail(settings.contactEmail || 'hello@stayvanora.com');
    setEnableManualUpi(Boolean(settings.enableManualPaymentInstructions));
    setUpiId(settings.upiId || '');
    setUpiPayeeName(settings.upiPayeeName || 'Vanora Stays');
    setUpiQrCodeUrl(settings.upiQrCodeUrl || '');
    setManualInstructions(settings.manualPaymentInstructions || '');
    setGaId(settings.googleAnalyticsId || '');
    setGscVerification(settings.googleSiteVerification || '');
  }, [settings]);

  useEffect(() => {
    if (selectableProperties.length > 0 && !selectableProperties.some((p) => p.id === rulePropId)) {
      setRulePropId(selectableProperties[0].id);
    }
  }, [selectableProperties, rulePropId]);

  async function handleOfflinePayment(e: FormEvent) {
    e.preventDefault();
    const bk = bookings.find((b) => b.id === payBookingId);
    if (!bk) return;
    setBusy(true);
    setMsg('');
    try {
      await recordVerifiedOfflinePayment({
        booking: bk,
        amount: Number(payAmount),
        gateway: payGateway,
        referenceNote: payNote,
      });
      setPayAmount('');
      setPayNote('');
      setMsg('Offline payment recorded and verified.');
      await onRefresh();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Failed to record offline payment.');
    } finally {
      setBusy(false);
    }
  }

  async function handleGatewayRefund(ref: RefundRecord) {
    const bk = bookings.find((b) => b.id === ref.bookingId);
    if (!bk) return;
    const onlinePay = payments.find((p) => p.bookingId === bk.id && p.gateway === 'razorpay' && p.status === 'Paid');

    setBusy(true);
    setMsg('');
    try {
      if (onlinePay?.razorpayPaymentId && integrations.razorpayConfigured) {
        const idToken = await getIdToken();
        const resp = await fetch('/api/refunds/initiate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
          body: JSON.stringify({
            razorpayPaymentId: onlinePay.razorpayPaymentId,
            amountInr: ref.eligibleAmount,
            reason: ref.reason,
          }),
        });
        const data = await resp.json();
        if (!resp.ok) throw new Error(data.error || data.message || 'Refund API failed.');
        await adminUpdateRefundStatus({
          refund: ref,
          booking: bk,
          status: 'initiated',
          refundedAmount: ref.eligibleAmount,
          razorpayRefundId: data.razorpayRefundId,
        });
        setMsg(`Razorpay refund initiated (${data.razorpayRefundId}).`);
      } else {
        await adminUpdateRefundStatus({
          refund: ref,
          booking: bk,
          status: 'processed',
          refundedAmount: ref.eligibleAmount,
        });
        setMsg('Refund marked as processed in ledger (manual settlement).');
      }
      await onRefresh();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Refund processing failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveSettings(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg('');
    try {
      await savePlatformSettings({
        id: 'public',
        preBookingTokenAmount: Math.max(0, Number(tokenAmt)),
        fullPaymentDiscount: Math.max(0, Number(discountAmt)),
        holdExpiryMinutes: Math.max(5, Math.min(60, Number(holdMins))),
        fullRefundHoursBeforeCheckIn: Math.max(0, Number(refundHours)),
        partialRefundPercent: Math.max(0, Math.min(100, Number(partialPct))),
        whatsappNumber: waNumber.trim(),
        contactEmail: contactEmail.trim(),
        ownerDisplayName: settings.ownerDisplayName || 'Vanora Stays Host',
        enableManualPaymentInstructions: enableManualUpi,
        upiId: upiId.trim(),
        upiPayeeName: upiPayeeName.trim() || 'Vanora Stays',
        upiQrCodeUrl: upiQrCodeUrl.trim(),
        manualPaymentInstructions: manualInstructions.trim(),
        googleAnalyticsId: gaId.trim(),
        googleSiteVerification: gscVerification.trim(),
      });
      setMsg('Platform pricing, UPI/QR payment details, SEO, and contact settings saved.');
      await onRefresh();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Unable to save settings.');
    } finally {
      setBusy(false);
    }
  }

  async function handleQrCodeUpload(file: File | undefined) {
    if (!file) return;
    setUploadingQr(true);
    setMsg('');
    try {
      const url = await uploadFileToStorage('payment-qr', file);
      setUpiQrCodeUrl(url);
      setMsg('Payment QR / barcode uploaded. Click "Save Configuration" to publish it to guests.');
    } catch (err) {
      const detail = err instanceof Error ? err.message : 'Upload failed';
      setMsg(`QR upload failed (${detail}). You can paste a direct image URL below instead.`);
    } finally {
      setUploadingQr(false);
    }
  }

  async function handleAddAddon(e: FormEvent) {
    e.preventDefault();
    if (!newAddonName.trim()) return;
    setBusy(true);
    setMsg('');
    try {
      await saveAddonService({
        id: editingAddon?.id || makeId('addon'),
        name: newAddonName.trim(),
        category: newAddonCat.trim() || 'Celebration',
        description: newAddonDesc.trim() || 'Curated Vanora Stays guest service.',
        imageUrl: newAddonImage.trim() || editingAddon?.imageUrl || '',
        bookingRequirements: newAddonReqs.trim(),
        guestInstructions: newAddonInstr.trim(),
        price: Math.max(0, Number(newAddonPrice || 0)),
        pricingUnit: newAddonUnit,
        propertyIds: properties.map((p) => p.id),
        isAvailable: editingAddon ? editingAddon.isAvailable : true,
        requiresApproval: newAddonReqApproval,
      });
      setEditingAddon(null);
      setNewAddonName('');
      setNewAddonDesc('');
      setNewAddonImage('');
      setNewAddonReqs('');
      setNewAddonInstr('');
      setNewAddonPrice('0');
      setMsg('Add-on service saved.');
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleAddonPhotoUpload(file: File | undefined) {
    if (!file) return;
    setUploadingAddonPhoto(true);
    try {
      const url = await uploadFileToStorage('addons', file);
      setNewAddonImage(url);
      setMsg('Uploaded add-on image to Firebase Storage.');
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Image upload failed. Paste URL instead.');
    } finally {
      setUploadingAddonPhoto(false);
    }
  }

  async function handleSavePolicy(e: FormEvent) {
    e.preventDefault();
    if (!editingPolicy) return;
    setBusy(true);
    setMsg('');
    try {
      await saveCancellationPolicy({
        ...editingPolicy,
        title: polTitle.trim() || editingPolicy.title,
        fullRefundHoursBeforeCheckIn: Math.max(0, Number(polFullHours || 0)),
        partialRefundMinHours: Math.max(0, Number(polPartialHours || 0)),
        partialRefundPercent: Math.max(0, Math.min(100, Number(polPartialPct || 0))),
        tokenNonRefundable: polTokenNonRef,
        legalNotice: polNotice.trim(),
      });
      setEditingPolicy(null);
      setMsg('Cancellation policy updated.');
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleDispatchReminder(bk: Booking, triggerType: NotificationTrigger, channel: NotificationChannel) {
    setBusy(true);
    setManualFallback(null);
    const message =
      triggerType === 'reminder_2_days'
        ? `Vanora Stays Reminder (2 days to check-in): Booking ${bk.bookingCode} at ${bk.propertyName}. Outstanding balance: ₹${bk.balanceDue}.`
        : triggerType === 'reminder_1_day'
        ? `Final Reminder (1 day to check-in): Booking ${bk.bookingCode} tomorrow (${bk.checkIn}). Balance payable: ₹${bk.balanceDue}.`
        : triggerType === 'checkin_verification'
        ? `Welcome to Vanora Stays (${bk.propertyName}) today! Booking ${bk.bookingCode}: Balance due before key handover is ₹${bk.balanceDue}.`
        : `Booking ${bk.bookingCode} confirmation & payment receipt: Paid ₹${bk.amountPaid}, Balance ₹${bk.balanceDue}.`;

    const waDigits = (bk.guestPhone || '').replace(/\D/g, '');
    const fallbackWaUrl = waDigits ? `https://wa.me/${waDigits}?text=${encodeURIComponent(message)}` : '';

    try {
      const idToken = await getIdToken();
      const resp = await fetch('/api/notifications/dispatch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
        body: JSON.stringify({
          channel,
          triggerType,
          recipientPhone: bk.guestPhone,
          recipientEmail: bk.guestEmail,
          message,
        }),
      });
      const isJson = resp.headers.get('content-type')?.includes('application/json');
      const data = isJson
        ? await resp.json()
        : {
            status: 'not_configured',
            manualFallbackText: message,
            waMeUrl: fallbackWaUrl,
            errorDetail: 'Automated notification server endpoint is unavailable on static hosting; using manual fallback.',
          };

      await logNotificationAttempt({
        bookingId: bk.id,
        channel,
        triggerType,
        recipient: channel === 'email' ? bk.guestEmail : bk.guestPhone,
        messagePreview: message,
        status: data.status,
        providerMessageId: data.providerMessageId,
        errorDetail: data.errorDetail,
      });
      if (data.status !== 'sent') {
        setManualFallback({
          text: data.manualFallbackText || message,
          waUrl: data.waMeUrl || fallbackWaUrl,
          error: data.errorDetail,
        });
      } else {
        setMsg(`Notification sent via ${channel}.`);
      }
      await onRefresh();
    } catch {
      setManualFallback({
        text: message,
        waUrl: fallbackWaUrl,
        error: 'Unable to reach notification API; use WhatsApp Web or manual copy below.',
      });
    } finally {
      setBusy(false);
    }
  }

  function exportReportsCsv() {
    const header =
      'BookingCode,Property,Guest,CheckIn,CheckOut,TotalPayable,AmountPaid,BalanceDue,BookingStatus,PaymentStatus\n';
    const rows = bookings
      .map(
        (b) =>
          `"${b.bookingCode}","${b.propertyName || b.propertyId}","${b.guestName}",${b.checkIn},${b.checkOut},${b.totalPayable},${b.amountPaid},${b.balanceDue},${b.bookingStatus},${b.paymentStatus}`
      )
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vanora-stays-bookings-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function exportFullJsonBackup() {
    const payload = {
      exportedAt: new Date().toISOString(),
      properties,
      images,
      amenities,
      addons,
      pricingRules,
      cancellationPolicies,
      settings,
      bookings,
      payments,
      refunds,
      bookingAddons,
      enquiries,
      reviews,
      notifications,
      auditLogs,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vanora-stays-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (section === 'payments') {
    const pendingGuestPayments = payments.filter((p) => p.status === 'Pending' && !p.verifiedByOwner);

    return (
      <div className="space-y-6">
        {/* Pending Manual UPI Verification Queue */}
        <div className="bg-white border border-[#E2DDD3] rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-serif-display text-2xl text-[#1D231F]">
                Pending Manual UPI / Bank Verifications
              </h2>
              <p className="text-xs text-[#525B54] mt-0.5">
                Guest-submitted UTR references remain pending until verified by the owner against bank settlement.
              </p>
            </div>
            <span className="text-xs font-medium text-[#8C6D46] tabular-nums">
              {pendingGuestPayments.length} pending
            </span>
          </div>

          {pendingGuestPayments.length === 0 ? (
            <p className="text-xs text-[#525B54]">No guest manual payments or screenshots awaiting owner approval.</p>
          ) : (
            <div className="space-y-3">
              {pendingGuestPayments.map((pay) => {
                const bk = bookings.find((b) => b.id === pay.bookingId);
                const isRejecting = rejectingPayId === pay.id;
                return (
                  <div
                    key={pay.id}
                    className="p-4 border border-[#8C6D46]/40 bg-[#F7F6F2] rounded-lg space-y-3 text-xs"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div className="space-y-1">
                        <p className="font-semibold text-[#1D231F] tabular-nums">
                          Ref: <span className="font-mono">{pay.transactionId}</span> · ₹
                          {pay.amount.toLocaleString('en-IN')} · {pay.gateway} ({pay.paymentType})
                        </p>
                        <p className="text-[#525B54]">
                          {bk ? `${bk.bookingCode} · ${bk.guestName} · ${bk.propertyName}` : `Booking ${pay.bookingId}`}
                        </p>
                        {pay.referenceNote && <p className="text-[#525B54]">{pay.referenceNote}</p>}
                        {pay.screenshotUrl && (
                          <div className="pt-1 flex items-center gap-3">
                            <img
                              src={pay.screenshotUrl}
                              alt={`Payment proof ${pay.transactionId}`}
                              className="w-20 h-14 object-cover rounded border border-[#E2DDD3] bg-white"
                            />
                            <a
                              href={pay.screenshotUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-[#234232] font-medium underline"
                            >
                              Open Full Screenshot
                              <ExternalLink className="w-3 h-3" aria-hidden="true" />
                            </a>
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={busy || !bk}
                          onClick={async () => {
                            if (!bk) return;
                            setBusy(true);
                            setMsg('');
                            try {
                              await adminVerifyPendingPayment(pay, bk);
                              setMsg(
                                `Approved payment ${pay.transactionId} and confirmed stay ${bk.bookingCode}.`
                              );
                              await onRefresh();
                            } catch (err) {
                              setMsg(err instanceof Error ? err.message : 'Verification failed.');
                            } finally {
                              setBusy(false);
                            }
                          }}
                          className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#234232] text-white font-medium rounded-lg hover:bg-[#1A3326] disabled:opacity-50"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                          Approve & Confirm Stay
                        </button>

                        <button
                          type="button"
                          disabled={busy || !bk}
                          onClick={() => {
                            setRejectingPayId(isRejecting ? null : pay.id);
                            setRejectReason('');
                          }}
                          className="inline-flex items-center gap-1 px-3 py-2 border border-red-300 text-red-700 bg-white font-medium rounded-lg hover:bg-red-50"
                        >
                          <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                          Reject
                        </button>
                      </div>
                    </div>

                    {isRejecting && (
                      <div className="pt-2 border-t border-[#E2DDD3] flex flex-wrap gap-2">
                        <input
                          type="text"
                          value={rejectReason}
                          onChange={(e) => setRejectReason(e.target.value)}
                          placeholder="Reason for rejection (e.g. UTR not received in bank)..."
                          className="flex-1 min-w-[220px] h-9 px-3 bg-white border border-[#E2DDD3] rounded-lg"
                        />
                        <button
                          type="button"
                          disabled={busy || !bk}
                          onClick={async () => {
                            if (!bk) return;
                            setBusy(true);
                            setMsg('');
                            try {
                              await adminRejectPendingPayment(pay, bk, rejectReason);
                              setRejectingPayId(null);
                              setRejectReason('');
                              setMsg(`Rejected payment ${pay.transactionId} on ${bk.bookingCode}.`);
                              await onRefresh();
                            } catch (err) {
                              setMsg(err instanceof Error ? err.message : 'Rejection failed.');
                            } finally {
                              setBusy(false);
                            }
                          }}
                          className="px-4 h-9 bg-red-700 text-white rounded-lg font-medium disabled:opacity-50"
                        >
                          Confirm Rejection
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <form onSubmit={handleOfflinePayment} className="bg-white border border-[#E2DDD3] rounded-xl p-6 space-y-4">
          <h2 className="font-serif-display text-2xl text-[#1D231F]">Record Verified Offline Payment</h2>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <select
              value={payBookingId}
              onChange={(e) => setPayBookingId(e.target.value)}
              className="h-10 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg text-xs"
            >
              <option value="">Select Booking</option>
              {bookings.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.bookingCode} · {b.guestName} (Due ₹{b.balanceDue})
                </option>
              ))}
            </select>
            <input
              type="number"
              placeholder="Amount (INR)"
              value={payAmount}
              onChange={(e) => setPayAmount(e.target.value)}
              className="h-10 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg text-xs tabular-nums"
            />
            <select
              value={payGateway}
              onChange={(e) => setPayGateway(e.target.value as Exclude<PaymentGateway, 'razorpay' | 'guest_manual_upi'>)}
              className="h-10 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg text-xs"
            >
              <option value="offline_upi">Verified UPI Transfer</option>
              <option value="offline_cash">Verified Cash at Property</option>
              <option value="offline_bank">Verified Bank NEFT/IMPS</option>
            </select>
            <input
              type="text"
              placeholder="UTR / Receipt Note"
              value={payNote}
              onChange={(e) => setPayNote(e.target.value)}
              className="h-10 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg text-xs"
            />
          </div>
          {msg && <p className="text-xs text-[#234232] font-medium">{msg}</p>}
          <button
            type="submit"
            disabled={busy || !payBookingId || !payAmount}
            className="px-4 py-2 bg-[#234232] text-white text-xs font-medium rounded-lg disabled:opacity-50"
          >
            Record Payment
          </button>
        </form>

        <div className="bg-white border border-[#E2DDD3] rounded-xl overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#EFECE6] text-[#525B54]">
              <tr>
                <th className="p-3">Receipt / UTR</th>
                <th className="p-3">Booking</th>
                <th className="p-3">Guest</th>
                <th className="p-3">Property</th>
                <th className="p-3 text-right">Total Stay</th>
                <th className="p-3 text-right">Received</th>
                <th className="p-3 text-right">Balance Due</th>
                <th className="p-3">Gateway</th>
                <th className="p-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2DDD3] tabular-nums">
              {payments.map((p) => {
                const bk = bookings.find((b) => b.id === p.bookingId);
                return (
                  <tr key={p.id}>
                    <td className="p-3 font-mono">
                      <div>{p.receiptNumber || p.transactionId}</div>
                      {p.screenshotUrl && (
                        <a
                          href={p.screenshotUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="font-sans text-[11px] text-[#234232] underline inline-flex items-center gap-0.5 mt-0.5"
                        >
                          Proof
                          <ExternalLink className="w-2.5 h-2.5" aria-hidden="true" />
                        </a>
                      )}
                    </td>
                    <td className="p-3 font-mono">{bk?.bookingCode || p.bookingId}</td>
                    <td className="p-3">{bk?.guestName || '—'}</td>
                    <td className="p-3">{bk?.propertyName || '—'}</td>
                    <td className="p-3 text-right">
                      {bk ? `₹${bk.totalPayable.toLocaleString('en-IN')}` : '—'}
                    </td>
                    <td className="p-3 text-right font-medium text-[#234232]">
                      ₹{p.amount.toLocaleString('en-IN')}
                    </td>
                    <td className="p-3 text-right text-[#8C6D46]">
                      {bk ? `₹${bk.balanceDue.toLocaleString('en-IN')}` : '—'}
                    </td>
                    <td className="p-3">{p.gateway}</td>
                    <td className="p-3">
                      <span
                        className={
                          p.status === 'Paid'
                            ? 'text-[#234232] font-medium'
                            : p.status === 'Failed'
                            ? 'text-red-700 font-medium'
                            : 'text-[#8C6D46]'
                        }
                      >
                        {p.status} ·{' '}
                        {p.status === 'Failed'
                          ? p.rejectionReason || 'Rejected'
                          : p.verifiedByOwner
                          ? 'Owner Verified'
                          : p.gateway === 'razorpay'
                          ? 'Gateway'
                          : 'Pending Check'}
                      </span>
                    </td>
                  </tr>
                );
              })}
              {payments.length === 0 && (
                <tr>
                  <td colSpan={9} className="p-6 text-center text-[#525B54]">No payment records yet.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (section === 'refunds') {
    return (
      <div className="space-y-6">
        <div className="bg-white border border-[#E2DDD3] rounded-xl p-6 space-y-4">
          <h2 className="font-serif-display text-2xl text-[#1D231F]">Cancellation & Refund Queue</h2>
          {msg && <p className="text-xs text-[#234232] font-medium">{msg}</p>}
          {refunds.length === 0 ? (
            <p className="text-sm text-[#525B54]">No cancellation or refund requests logged.</p>
          ) : (
            <div className="space-y-3">
              {refunds.map((ref) => {
                const bk = bookings.find((b) => b.id === ref.bookingId);
                return (
                  <div key={ref.id} className="p-4 border border-[#E2DDD3] rounded-lg flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-medium text-[#1D231F] tabular-nums">
                        {bk ? `${bk.bookingCode} (${bk.guestName})` : ref.bookingId} · Eligible ₹
                        {ref.eligibleAmount.toLocaleString('en-IN')} · Status: {ref.status}
                      </p>
                      <p className="text-xs text-[#525B54] mt-1">Reason: {ref.reason}</p>
                      {ref.policySummary && <p className="text-xs text-[#8C6D46] mt-0.5">{ref.policySummary}</p>}
                    </div>
                    {(ref.status === 'requested' || ref.status === 'approved') && (
                      <div className="flex flex-wrap gap-2">
                        {ref.status === 'requested' && (
                          <button
                            type="button"
                            disabled={busy || !bk}
                            onClick={async () => {
                              if (!bk) return;
                              await adminUpdateRefundStatus({
                                refund: ref,
                                booking: bk,
                                status: 'approved',
                                refundedAmount: 0,
                              });
                              setMsg('Refund request marked approved.');
                              await onRefresh();
                            }}
                            className="px-3 py-1.5 border border-[#234232] text-[#234232] text-xs rounded-lg"
                          >
                            Approve
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleGatewayRefund(ref)}
                          className="px-3 py-1.5 bg-[#234232] text-white text-xs rounded-lg"
                        >
                          Initiate Refund
                        </button>
                        <button
                          type="button"
                          disabled={busy || !bk}
                          onClick={async () => {
                            if (!bk) return;
                            await adminUpdateRefundStatus({ refund: ref, booking: bk, status: 'rejected', refundedAmount: 0 });
                            await onRefresh();
                          }}
                          className="px-3 py-1.5 border border-[#E2DDD3] text-xs rounded-lg"
                        >
                          Reject
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Editable Cancellation Policies */}
        <div className="bg-white border border-[#E2DDD3] rounded-xl p-6 space-y-4">
          <h3 className="font-serif-display text-2xl text-[#1D231F]">Cancellation Policies</h3>
          <div className="space-y-3">
            {cancellationPolicies.map((pol) => (
              <div key={pol.id} className="p-4 border border-[#E2DDD3] rounded-lg flex flex-wrap items-start justify-between gap-4 text-xs">
                <div className="max-w-2xl space-y-1">
                  <p className="font-semibold text-[#1D231F]">
                    {pol.title} ({pol.paymentType === 'pre_booking' ? 'Pre-Booking Token' : 'Full Payment'})
                  </p>
                  <p className="text-[#525B54]">{pol.legalNotice}</p>
                  <p className="text-[#525B54] tabular-nums">
                    Full refund window: {pol.fullRefundHoursBeforeCheckIn ?? 0}h · Partial: {pol.partialRefundPercent ?? 0}% (
                    {pol.partialRefundMinHours ?? 0}h) · Token non-refundable: {pol.tokenNonRefundable ? 'Yes' : 'No'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setEditingPolicy(pol);
                    setPolTitle(pol.title);
                    setPolFullHours(String(pol.fullRefundHoursBeforeCheckIn ?? 72));
                    setPolPartialHours(String(pol.partialRefundMinHours ?? 24));
                    setPolPartialPct(String(pol.partialRefundPercent ?? 50));
                    setPolTokenNonRef(pol.tokenNonRefundable);
                    setPolNotice(pol.legalNotice || '');
                  }}
                  className="px-3 py-1.5 border border-[#E2DDD3] rounded-lg hover:bg-[#EFECE6]"
                >
                  Edit Policy
                </button>
              </div>
            ))}
          </div>

          {editingPolicy && (
            <form onSubmit={handleSavePolicy} className="p-4 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg space-y-3 text-xs">
              <p className="font-semibold text-[#1D231F]">Editing: {editingPolicy.title}</p>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <input
                  type="text"
                  placeholder="Policy Title"
                  value={polTitle}
                  onChange={(e) => setPolTitle(e.target.value)}
                  className="h-9 px-3 bg-white border border-[#E2DDD3] rounded-lg sm:col-span-2"
                />
                <input
                  type="number"
                  placeholder="Full refund hrs"
                  value={polFullHours}
                  onChange={(e) => setPolFullHours(e.target.value)}
                  className="h-9 px-3 bg-white border border-[#E2DDD3] rounded-lg tabular-nums"
                />
                <input
                  type="number"
                  placeholder="Partial refund %"
                  value={polPartialPct}
                  onChange={(e) => setPolPartialPct(e.target.value)}
                  className="h-9 px-3 bg-white border border-[#E2DDD3] rounded-lg tabular-nums"
                />
              </div>
              <textarea
                rows={2}
                placeholder="Legal policy notice shown to guests"
                value={polNotice}
                onChange={(e) => setPolNotice(e.target.value)}
                className="w-full p-2.5 bg-white border border-[#E2DDD3] rounded-lg"
              />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={polTokenNonRef}
                    onChange={(e) => setPolTokenNonRef(e.target.checked)}
                    className="accent-[#234232]"
                  />
                  Token non-refundable on voluntary cancellation
                </label>
                <div className="flex gap-2">
                  <button type="button" onClick={() => setEditingPolicy(null)} className="px-3 py-1.5 border border-[#E2DDD3] rounded-lg bg-white">
                    Cancel
                  </button>
                  <button type="submit" disabled={busy} className="px-4 py-1.5 bg-[#234232] text-white rounded-lg">
                    Save Policy
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>
      </div>
    );
  }

  if (section === 'addons') {
    const pendingRequests = bookingAddons.filter((b) => b.approvalStatus === 'pending_approval');

    return (
      <div className="space-y-6">
        <form onSubmit={handleAddAddon} className="bg-white border border-[#E2DDD3] rounded-xl p-6 space-y-4">
          <h2 className="font-serif-display text-2xl text-[#1D231F]">
            {editingAddon ? `Edit ${editingAddon.name}` : 'Add / Edit Add-on Service'}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
            <input
              type="text"
              placeholder="Service name"
              value={newAddonName}
              onChange={(e) => setNewAddonName(e.target.value)}
              className="h-10 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg"
            />
            <input
              type="text"
              placeholder="Category"
              value={newAddonCat}
              onChange={(e) => setNewAddonCat(e.target.value)}
              className="h-10 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg"
            />
            <input
              type="number"
              placeholder="Price (INR, 0 = Owner confirms)"
              value={newAddonPrice}
              onChange={(e) => setNewAddonPrice(e.target.value)}
              className="h-10 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg tabular-nums"
            />
            <select
              value={newAddonUnit}
              onChange={(e) => setNewAddonUnit(e.target.value as 'per_stay' | 'per_night' | 'per_person')}
              className="h-10 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg"
            >
              <option value="per_stay">Per Stay</option>
              <option value="per_night">Per Night</option>
              <option value="per_person">Per Guest</option>
            </select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <input
              type="text"
              placeholder="Service description"
              value={newAddonDesc}
              onChange={(e) => setNewAddonDesc(e.target.value)}
              className="h-10 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg"
            />
            <div className="flex gap-2 items-center">
              <input
                type="url"
                placeholder="Image URL"
                value={newAddonImage}
                onChange={(e) => setNewAddonImage(e.target.value)}
                className="flex-1 h-10 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg"
              />
              <label className="inline-flex items-center gap-1 px-3 h-10 bg-[#EFECE6] border border-[#E2DDD3] rounded-lg cursor-pointer shrink-0">
                <ImagePlus className="w-3.5 h-3.5" aria-hidden="true" />
                {uploadingAddonPhoto ? '...' : 'Upload'}
                <input
                  type="file"
                  accept="image/*"
                  disabled={uploadingAddonPhoto}
                  onChange={(e) => handleAddonPhotoUpload(e.target.files?.[0])}
                  className="sr-only"
                />
              </label>
            </div>
            <input
              type="text"
              placeholder="Booking requirements (e.g. 48h advance notice)"
              value={newAddonReqs}
              onChange={(e) => setNewAddonReqs(e.target.value)}
              className="h-10 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg"
            />
            <input
              type="text"
              placeholder="Guest instructions"
              value={newAddonInstr}
              onChange={(e) => setNewAddonInstr(e.target.value)}
              className="h-10 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg"
            />
          </div>
          <label className="flex items-center gap-2 text-xs text-[#1D231F]">
            <input
              type="checkbox"
              checked={newAddonReqApproval}
              onChange={(e) => setNewAddonReqApproval(e.target.checked)}
              className="accent-[#234232]"
            />
            Requires manual owner approval before confirmation
          </label>
          {msg && <p className="text-xs text-[#234232] font-medium">{msg}</p>}
          <div className="flex gap-2">
            <button type="submit" disabled={busy} className="px-4 py-2 bg-[#234232] text-white text-xs rounded-lg">
              Save Add-on Service
            </button>
            {editingAddon && (
              <button
                type="button"
                onClick={() => {
                  setEditingAddon(null);
                  setNewAddonName('');
                  setNewAddonDesc('');
                  setNewAddonImage('');
                  setNewAddonReqs('');
                  setNewAddonInstr('');
                  setNewAddonPrice('0');
                }}
                className="px-4 py-2 border border-[#E2DDD3] text-xs rounded-lg"
              >
                Clear
              </button>
            )}
          </div>
        </form>

        <div className="bg-white border border-[#E2DDD3] rounded-xl p-6 space-y-3">
          <h3 className="font-serif-display text-2xl text-[#1D231F]">Catalog Services ({addons.length})</h3>
          {addons.map((a) => (
            <div key={a.id} className="flex flex-wrap items-center justify-between gap-4 p-3 border border-[#E2DDD3] rounded-lg text-xs">
              <div className="flex items-center gap-3">
                {a.imageUrl && (
                  <img src={a.imageUrl} alt={a.name} className="w-14 h-12 object-cover rounded border border-[#E2DDD3]" />
                )}
                <div>
                  <p className="font-medium text-[#1D231F] tabular-nums">
                    {a.name} · {a.price > 0 ? `₹${a.price.toLocaleString('en-IN')} (${a.pricingUnit})` : 'Owner confirms rate'}
                  </p>
                  <p className="text-[#525B54]">{a.description}</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditingAddon(a);
                    setNewAddonName(a.name);
                    setNewAddonCat(a.category);
                    setNewAddonPrice(String(a.price));
                    setNewAddonUnit(a.pricingUnit);
                    setNewAddonImage(a.imageUrl || '');
                    setNewAddonDesc(a.description);
                    setNewAddonReqs(a.bookingRequirements || '');
                    setNewAddonInstr(a.guestInstructions || '');
                    setNewAddonReqApproval(a.requiresApproval);
                  }}
                  className="px-3 py-1.5 border border-[#E2DDD3] rounded-lg"
                >
                  Edit
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await saveAddonService({ ...a, isAvailable: !a.isAvailable });
                    await onRefresh();
                  }}
                  className="px-3 py-1.5 border border-[#E2DDD3] rounded-lg"
                >
                  {a.isAvailable ? 'Disable' : 'Enable'}
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="bg-white border border-[#E2DDD3] rounded-xl p-6 space-y-3">
          <h3 className="font-serif-display text-2xl text-[#1D231F]">Guest Add-on Approval Requests</h3>
          {pendingRequests.length === 0 ? (
            <p className="text-xs text-[#525B54]">No add-on requests awaiting approval.</p>
          ) : (
            pendingRequests.map((item) => {
              const bk = bookings.find((b) => b.id === item.bookingId);
              return (
                <div key={item.id} className="flex flex-wrap items-start justify-between gap-4 p-4 border border-[#E2DDD3] rounded-lg text-xs">
                  <div className="space-y-1.5">
                    <p className="font-semibold text-[#1D231F]">
                      {item.name} × {item.quantity} · {bk ? `${bk.bookingCode} (${bk.guestName})` : item.bookingId}
                    </p>
                    {item.occasionType && (
                      <p className="text-[#525B54]">
                        Occasion: {item.occasionType} {item.occasionDate ? `on ${item.occasionDate}` : ''}
                      </p>
                    )}
                    {(item.chefGuestCount || item.mealPreferences || item.dietaryNotes) && (
                      <p className="text-[#525B54]">
                        Private Chef Details: {item.chefGuestCount ? `${item.chefGuestCount} guests` : ''}{' '}
                        {item.mealPreferences ? `· Meals: ${item.mealPreferences}` : ''}{' '}
                        {item.dietaryNotes ? `· Dietary: ${item.dietaryNotes}` : ''}
                      </p>
                    )}
                    {item.guestNote && <p className="text-[#525B54]">Guest Note: {item.guestNote}</p>}
                    {item.referencePhotoUrl && (
                      <div className="pt-1 flex items-center gap-3">
                        <img
                          src={item.referencePhotoUrl}
                          alt={`${item.name} reference`}
                          className="w-20 h-16 object-cover rounded border border-[#E2DDD3]"
                        />
                        <a
                          href={item.referencePhotoUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 underline text-[#234232]"
                        >
                          View Decoration Reference Photo
                          <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        </a>
                      </div>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        await adminUpdateAddonApproval(item.id, 'approved');
                        await onRefresh();
                      }}
                      className="px-3 py-1.5 bg-[#234232] text-white rounded-lg"
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await adminUpdateAddonApproval(item.id, 'declined');
                        await onRefresh();
                      }}
                      className="px-3 py-1.5 border border-red-300 text-red-700 rounded-lg"
                    >
                      Decline
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    );
  }

  if (section === 'pricing' || section === 'settings') {
    return (
      <div className="space-y-6">
        <form onSubmit={handleSaveSettings} className="bg-white border border-[#E2DDD3] rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <h2 className="font-serif-display text-2xl text-[#1D231F]">
              Pricing, Manual UPI Fallback, SEO & Contact Settings
            </h2>
            <button
              type="button"
              onClick={exportFullJsonBackup}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[#E2DDD3] rounded-lg text-xs font-medium hover:bg-[#EFECE6]"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              Download Full JSON Backup
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <div>
              <label className="block text-[#525B54] mb-1">Pre-Booking Token Amount (₹)</label>
              <input
                type="number"
                value={tokenAmt}
                onChange={(e) => setTokenAmt(e.target.value)}
                className="w-full h-10 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[#525B54] mb-1">Full Payment Flat Discount (₹)</label>
              <input
                type="number"
                value={discountAmt}
                onChange={(e) => setDiscountAmt(e.target.value)}
                className="w-full h-10 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[#525B54] mb-1">Checkout Hold Expiry (Minutes)</label>
              <input
                type="number"
                value={holdMins}
                onChange={(e) => setHoldMins(e.target.value)}
                className="w-full h-10 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[#525B54] mb-1">Full Refund Window (Hours before check-in)</label>
              <input
                type="number"
                value={refundHours}
                onChange={(e) => setRefundHours(e.target.value)}
                className="w-full h-10 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[#525B54] mb-1">Partial Refund (%)</label>
              <input
                type="number"
                value={partialPct}
                onChange={(e) => setPartialPct(e.target.value)}
                className="w-full h-10 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[#525B54] mb-1">WhatsApp CTA Number (with country code)</label>
              <input
                type="text"
                placeholder="+9198XXXXXXXX"
                value={waNumber}
                onChange={(e) => setWaNumber(e.target.value)}
                className="w-full h-10 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg tabular-nums"
              />
            </div>
            <div className="sm:col-span-3">
              <label className="block text-[#525B54] mb-1">Public Contact Email</label>
              <input
                type="email"
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                className="w-full h-10 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg"
              />
            </div>
          </div>

          {/* Manual UPI & Payment QR / Barcode */}
          <div className="p-4 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg space-y-3 text-xs">
            <label className="flex items-center gap-2 font-medium text-[#1D231F]">
              <input
                type="checkbox"
                checked={enableManualUpi}
                onChange={(e) => setEnableManualUpi(e.target.checked)}
                className="accent-[#234232]"
              />
              Enable Manual UPI / QR Code Payment Instructions (shown on booking & confirmation pages)
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                placeholder="UPI ID (e.g. stayvanora@okaxis)"
                value={upiId}
                onChange={(e) => setUpiId(e.target.value)}
                className="h-9 px-3 bg-white border border-[#E2DDD3] rounded-lg"
              />
              <input
                type="text"
                placeholder="Payee Name"
                value={upiPayeeName}
                onChange={(e) => setUpiPayeeName(e.target.value)}
                className="h-9 px-3 bg-white border border-[#E2DDD3] rounded-lg"
              />
            </div>

            <div className="p-3 bg-white border border-[#E2DDD3] rounded-lg flex flex-col sm:flex-row sm:items-center gap-4">
              {upiQrCodeUrl.trim() ? (
                <div className="w-28 h-28 shrink-0 bg-white border border-[#E2DDD3] rounded-lg p-1.5 flex items-center justify-center">
                  <img
                    src={upiQrCodeUrl.trim()}
                    alt="Payment QR / Barcode preview"
                    className="w-full h-full object-contain"
                  />
                </div>
              ) : (
                <div className="w-28 h-28 shrink-0 bg-[#F7F6F2] border border-dashed border-[#E2DDD3] rounded-lg flex items-center justify-center text-center text-[11px] text-[#525B54] p-2">
                  No QR / Barcode uploaded
                </div>
              )}
              <div className="flex-1 space-y-2 min-w-0">
                <p className="font-semibold text-[#1D231F]">Payment QR Code / Barcode</p>
                <p className="text-[11px] text-[#525B54]">
                  Upload your GPay, PhonePe, Paytm, or bank UPI QR code image. Guests will see it during checkout and on their booking page. Remember to click <strong>Save Configuration</strong> afterwards.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 h-9 px-3 bg-[#234232] text-white rounded-lg cursor-pointer hover:opacity-95 font-medium">
                    <ImagePlus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{uploadingQr ? 'Uploading...' : upiQrCodeUrl.trim() ? 'Replace QR / Barcode' : 'Upload QR / Barcode'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      disabled={uploadingQr}
                      onChange={(e) => {
                        handleQrCodeUpload(e.target.files?.[0]);
                        e.target.value = '';
                      }}
                      className="sr-only"
                    />
                  </label>
                  {upiQrCodeUrl.trim() && (
                    <button
                      type="button"
                      onClick={() => setUpiQrCodeUrl('')}
                      className="inline-flex items-center gap-1 h-9 px-3 border border-red-200 bg-white text-red-700 rounded-lg font-medium hover:bg-red-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      Remove
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  placeholder="Or paste direct QR / barcode image URL (https://... or /assets/...)"
                  value={upiQrCodeUrl}
                  onChange={(e) => setUpiQrCodeUrl(e.target.value)}
                  className="w-full h-9 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg font-mono text-[11px]"
                />
              </div>
            </div>

            <textarea
              rows={2}
              placeholder="Manual UPI / bank settlement instructions shown to guests"
              value={manualInstructions}
              onChange={(e) => setManualInstructions(e.target.value)}
              className="w-full p-2.5 bg-white border border-[#E2DDD3] rounded-lg"
            />
          </div>

          {/* Google Analytics & Search Console */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block text-[#525B54] mb-1">Google Analytics 4 Measurement ID</label>
              <input
                type="text"
                placeholder="G-XXXXXXXXXX"
                value={gaId}
                onChange={(e) => setGaId(e.target.value)}
                className="w-full h-10 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block text-[#525B54] mb-1">Google Search Console Verification Code</label>
              <input
                type="text"
                placeholder="Verification token content"
                value={gscVerification}
                onChange={(e) => setGscVerification(e.target.value)}
                className="w-full h-10 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg font-mono"
              />
            </div>
          </div>

          {msg && <p className="text-xs text-[#234232] font-medium">{msg}</p>}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button type="submit" disabled={busy} className="px-5 py-2.5 bg-[#234232] text-white text-xs font-medium rounded-lg">
              Save Configuration
            </button>
            <Link
              to="/banner"
              className="inline-flex items-center gap-1.5 px-4 py-2 border border-[#E2DDD3] rounded-lg text-xs font-medium text-[#1D231F] hover:bg-[#EFECE6]"
            >
              Open 728×90 Brand Banner
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            </Link>
          </div>
        </form>

        {/* Seasonal Pricing Rules */}
        <div className="bg-white border border-[#E2DDD3] rounded-xl p-6 space-y-4">
          <h3 className="font-serif-display text-2xl text-[#1D231F]">Seasonal Pricing Rules</h3>
          <div className="grid grid-cols-1 sm:grid-cols-5 gap-3 text-xs">
            <select
              value={rulePropId}
              onChange={(e) => setRulePropId(e.target.value)}
              className="h-10 px-2.5 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg"
            >
              {selectableProperties.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <input
              type="text"
              placeholder="Rule Label (e.g. Winter Peak)"
              value={ruleLabel}
              onChange={(e) => setRuleLabel(e.target.value)}
              className="h-10 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg"
            />
            <input
              type="date"
              value={ruleStart}
              onChange={(e) => setRuleStart(e.target.value)}
              className="h-10 px-2.5 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg tabular-nums"
            />
            <input
              type="date"
              value={ruleEnd}
              onChange={(e) => setRuleEnd(e.target.value)}
              className="h-10 px-2.5 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg tabular-nums"
            />
            <div className="flex gap-2">
              <input
                type="number"
                placeholder="Rate"
                value={ruleRate}
                onChange={(e) => setRuleRate(e.target.value)}
                className="w-full h-10 px-2.5 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg tabular-nums"
              />
              <button
                type="button"
                onClick={async () => {
                  if (!ruleLabel || !ruleStart || !ruleEnd) return;
                  await savePricingRule({
                    id: makeId('rule'),
                    propertyId: rulePropId,
                    label: ruleLabel,
                    startDate: ruleStart,
                    endDate: ruleEnd,
                    nightlyRate: Number(ruleRate),
                    isActive: true,
                  });
                  setRuleLabel('');
                  await onRefresh();
                }}
                className="px-3 bg-[#234232] text-white rounded-lg shrink-0"
              >
                Add
              </button>
            </div>
          </div>

          <div className="space-y-2 pt-2">
            {pricingRules.map((r) => (
              <div key={r.id} className="flex items-center justify-between p-3 border border-[#E2DDD3] rounded-lg text-xs tabular-nums">
                <span>
                  {r.label} · {r.propertyId} · {r.startDate} to {r.endDate} · ₹{r.nightlyRate.toLocaleString('en-IN')}/night
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    await deletePricingRule(r.id);
                    await onRefresh();
                  }}
                  className="text-red-700 hover:underline"
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Integration Credentials Status */}
        <div className="bg-white border border-[#E2DDD3] rounded-xl p-6 space-y-4 text-xs">
          <div>
            <h3 className="font-serif-display text-2xl text-[#1D231F]">Backend Integration Slots</h3>
            <p className="text-[#525B54] mt-1">
              External API credentials live securely in backend Secrets (<span className="font-mono">.env.example</span>).
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div className="p-4 border border-[#E2DDD3] rounded-lg space-y-1">
              <div className="flex items-center justify-between gap-2">
                <p className="font-semibold text-[#1D231F]">Razorpay Gateway (Test-Only Enforcement)</p>
                <span className={integrations.paymentMode === 'live' ? 'text-[#234232] font-medium' : 'text-[#8C6D46] font-medium'}>
                  {integrations.paymentMode === 'live'
                    ? 'Live Mode Active'
                    : integrations.razorpayConfigured
                    ? 'Test Payments Only (Active)'
                    : 'Test Mode · Keys Pending'}
                </span>
              </div>
              {integrations.liveKeysBlocked && (
                <p className="text-red-700 font-medium">
                  Live Razorpay keys detected and blocked safely until ALLOW_LIVE_PAYMENTS="true".
                </p>
              )}
              <p className="text-[#525B54] font-mono text-[11px]">
                RAZORPAY_KEY_ID · RAZORPAY_KEY_SECRET · ALLOW_LIVE_PAYMENTS
              </p>
              <p className="text-[#525B54]">
                Webhook endpoint: <span className="font-mono">/api/payments/webhook</span>
              </p>
            </div>
            <div className="p-4 border border-[#E2DDD3] rounded-lg space-y-1">
              <div className="flex items-center justify-between gap-2">
                <p className="font-semibold text-[#1D231F]">WhatsApp Business Cloud API</p>
                <span className={integrations.whatsappConfigured ? 'text-[#234232] font-medium' : 'text-[#8C6D46] font-medium'}>
                  {integrations.whatsappConfigured ? 'Configured' : 'Queued for Later'}
                </span>
              </div>
              <p className="text-[#525B54] font-mono text-[11px]">
                WHATSAPP_API_TOKEN · WHATSAPP_PHONE_NUMBER_ID
              </p>
              <p className="text-[#525B54]">Manual WhatsApp Web fallback stays active meanwhile.</p>
            </div>
            <div className="p-4 border border-[#E2DDD3] rounded-lg space-y-1">
              <div className="flex items-center justify-between gap-2">
                <p className="font-semibold text-[#1D231F]">Backup SMS Gateway</p>
                <span className={integrations.smsConfigured ? 'text-[#234232] font-medium' : 'text-[#8C6D46] font-medium'}>
                  {integrations.smsConfigured ? 'Configured' : 'Queued for Later'}
                </span>
              </div>
              <p className="text-[#525B54] font-mono text-[11px]">SMS_PROVIDER_URL · SMS_API_KEY</p>
            </div>
            <div className="p-4 border border-[#E2DDD3] rounded-lg space-y-1">
              <div className="flex items-center justify-between gap-2">
                <p className="font-semibold text-[#1D231F]">Backup Email Gateway</p>
                <span className={integrations.emailConfigured ? 'text-[#234232] font-medium' : 'text-[#8C6D46] font-medium'}>
                  {integrations.emailConfigured ? 'Configured' : 'Queued for Later'}
                </span>
              </div>
              <p className="text-[#525B54] font-mono text-[11px]">EMAIL_API_URL · EMAIL_API_KEY · EMAIL_FROM</p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (section === 'notifications') {
    const todayIso = new Date().toISOString().slice(0, 10);
    const inOneDayIso = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    const inTwoDaysIso = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);

    const activeStays = bookings.filter(
      (b) => b.bookingStatus === 'confirmed' || b.bookingStatus === 'pending' || b.bookingStatus === 'requested'
    );

    const dueReminders = activeStays
      .filter((b) => b.checkIn === todayIso || b.checkIn === inOneDayIso || b.checkIn === inTwoDaysIso)
      .map((b) => {
        const trigger: NotificationTrigger =
          b.checkIn === todayIso
            ? 'checkin_verification'
            : b.checkIn === inOneDayIso
            ? 'reminder_1_day'
            : 'reminder_2_days';
        const label =
          b.checkIn === todayIso
            ? 'Check-In Today — Verify Balance'
            : b.checkIn === inOneDayIso
            ? '1 Day Before Check-In'
            : '2 Days Before Check-In';
        return { booking: b, trigger, label };
      });

    return (
      <div className="space-y-6">
        {/* Automated Due Queue */}
        <div className="bg-white border border-[#E2DDD3] rounded-xl p-6 space-y-4">
          <h2 className="font-serif-display text-2xl text-[#1D231F]">
            Due Today & Upcoming Payment Reminder Queue
          </h2>
          {dueReminders.length === 0 ? (
            <p className="text-xs text-[#525B54]">
              No stays checking in today, tomorrow, or in 2 days requiring immediate payment reminders.
            </p>
          ) : (
            <div className="space-y-3">
              {dueReminders.map(({ booking: b, trigger, label }) => (
                <div key={b.id} className="p-4 border border-[#8C6D46]/40 bg-[#F7F6F2] rounded-lg flex flex-wrap items-center justify-between gap-4 text-xs">
                  <div>
                    <p className="text-[11px] font-medium text-[#8C6D46]">{label}</p>
                    <p className="font-semibold text-[#1D231F] tabular-nums">
                      {b.bookingCode} · {b.guestName} · Balance ₹{b.balanceDue.toLocaleString('en-IN')}
                    </p>
                    <p className="text-[#525B54]">{b.propertyName} · Check-in {b.checkIn}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleDispatchReminder(b, trigger, 'whatsapp')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#234232] text-white rounded-lg"
                    >
                      <Send className="w-3 h-3" aria-hidden="true" />
                      Send WhatsApp
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleDispatchReminder(b, trigger, 'sms')}
                      className="px-3 py-1.5 border border-[#E2DDD3] bg-white rounded-lg"
                    >
                      SMS
                    </button>
                    <a
                      href={`tel:${b.guestPhone}`}
                      className="inline-flex items-center gap-1 px-3 py-1.5 border border-[#E2DDD3] bg-white rounded-lg"
                    >
                      <Phone className="w-3 h-3" aria-hidden="true" />
                      Call
                    </a>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white border border-[#E2DDD3] rounded-xl p-6 space-y-4">
          <h2 className="font-serif-display text-2xl text-[#1D231F]">
            All Upcoming Stays & Manual Reminder Dispatch
          </h2>
          <p className="text-xs text-[#525B54]">
            Primary channel: WhatsApp Business API ({integrations.whatsappConfigured ? 'Configured' : 'Manual Fallback Ready'}). Backup: SMS & Email.
          </p>

          {manualFallback && (
            <div className="p-4 bg-[#EFECE6] border border-[#8C6D46]/40 rounded-lg text-xs space-y-2">
              <p className="font-semibold text-[#1D231F]">
                Automated Delivery Not Configured — Manual Fallback Ready
              </p>
              {manualFallback.error && <p className="text-[#525B54]">{manualFallback.error}</p>}
              <p className="bg-white p-2.5 border border-[#E2DDD3] rounded font-mono text-[11px]">
                {manualFallback.text}
              </p>
              {manualFallback.waUrl && (
                <a
                  href={manualFallback.waUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#234232] text-white rounded-lg"
                >
                  Open in WhatsApp Web
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              )}
            </div>
          )}

          <div className="space-y-3">
            {activeStays.map((b) => (
              <div key={b.id} className="p-4 border border-[#E2DDD3] rounded-lg flex flex-wrap items-center justify-between gap-4 text-xs">
                <div>
                  <p className="font-medium text-[#1D231F] tabular-nums">
                    {b.bookingCode} · {b.guestName} · Check-in {b.checkIn}
                  </p>
                  <p className="text-[#525B54] tabular-nums">
                    Payment: {b.paymentStatus} · Balance Due: ₹{b.balanceDue.toLocaleString('en-IN')} · Clearance:{' '}
                    {b.checkInClearance ? 'Granted' : 'Pending Owner Verification'}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleDispatchReminder(b, 'reminder_2_days', 'whatsapp')}
                    className="inline-flex items-center gap-1 px-3 py-1.5 border border-[#E2DDD3] rounded-lg hover:bg-[#EFECE6]"
                  >
                    <Send className="w-3 h-3" aria-hidden="true" />
                    2-Day WhatsApp
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleDispatchReminder(b, 'reminder_1_day', 'whatsapp')}
                    className="inline-flex items-center gap-1 px-3 py-1.5 border border-[#E2DDD3] rounded-lg hover:bg-[#EFECE6]"
                  >
                    1-Day Final
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleDispatchReminder(b, 'payment_receipt', 'email')}
                    className="inline-flex items-center gap-1 px-3 py-1.5 border border-[#E2DDD3] rounded-lg hover:bg-[#EFECE6]"
                  >
                    Backup Email
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white border border-[#E2DDD3] rounded-xl overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#EFECE6] text-[#525B54]">
              <tr>
                <th className="p-3">Booking</th>
                <th className="p-3">Channel</th>
                <th className="p-3">Trigger</th>
                <th className="p-3">Recipient</th>
                <th className="p-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2DDD3]">
              {notifications.map((n) => (
                <tr key={n.id}>
                  <td className="p-3 font-mono">{n.bookingId}</td>
                  <td className="p-3">{n.channel}</td>
                  <td className="p-3">{n.triggerType}</td>
                  <td className="p-3">{n.recipient}</td>
                  <td className="p-3">{n.status}</td>
                </tr>
              ))}
              {notifications.length === 0 && (
                <tr>
                  <td colSpan={5} className="p-6 text-center text-[#525B54]">No notification logs yet.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (section === 'enquiries') {
    return (
      <div className="space-y-6">
        <div className="bg-white border border-[#E2DDD3] rounded-xl p-6 space-y-4">
          <h2 className="font-serif-display text-2xl text-[#1D231F]">Guest Enquiries</h2>
          {enquiries.length === 0 ? (
            <p className="text-xs text-[#525B54]">No enquiries received yet.</p>
          ) : (
            <div className="space-y-3">
              {enquiries.map((enq) => {
                const digits = (enq.phone || '').replace(/\D/g, '');
                const replyUrl = digits
                  ? `https://wa.me/${digits}?text=${encodeURIComponent(
                      `Hello ${enq.name}, thank you for contacting Vanora Stays regarding ${enq.destination || 'your stay'}.`
                    )}`
                  : '';
                return (
                  <div key={enq.id} className="p-4 border border-[#E2DDD3] rounded-lg space-y-2 text-xs">
                    <div className="flex flex-wrap justify-between gap-2">
                      <div>
                        <span className="font-semibold text-[#1D231F]">
                          {enq.name} ({enq.email}) {enq.phone ? `· ${enq.phone}` : ''}
                        </span>
                        {(enq.destination || enq.checkIn || enq.guestsCount) && (
                          <p className="text-[#234232] font-medium mt-0.5 tabular-nums">
                            {enq.destination || 'General'} ·{' '}
                            {enq.checkIn && enq.checkOut ? `${enq.checkIn} to ${enq.checkOut}` : 'Dates flexible'} ·{' '}
                            {enq.guestsCount ?? 0} Guests
                            {typeof enq.adultsCount === 'number'
                              ? ` (${enq.adultsCount} Adults, ${enq.childrenCount ?? 0} Children)`
                              : ''}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        {replyUrl && (
                          <a
                            href={replyUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1 border border-[#E2DDD3] rounded bg-[#F7F6F2] hover:bg-[#EFECE6]"
                          >
                            WhatsApp Reply
                            <ExternalLink className="w-3 h-3" aria-hidden="true" />
                          </a>
                        )}
                        <select
                          value={enq.status}
                          onChange={async (e) => {
                            await adminUpdateEnquiryStatus(enq.id, e.target.value as 'new' | 'in_progress' | 'resolved');
                            await onRefresh();
                          }}
                          className="h-8 px-2 border border-[#E2DDD3] rounded bg-[#F7F6F2]"
                        >
                          <option value="new">New</option>
                          <option value="in_progress">In Progress</option>
                          <option value="resolved">Resolved</option>
                        </select>
                      </div>
                    </div>
                    <p className="text-[#525B54]">{enq.message}</p>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="bg-white border border-[#E2DDD3] rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h3 className="font-serif-display text-2xl text-[#1D231F]">Verified Guest Reviews Moderation</h3>
              <p className="text-xs text-[#525B54] mt-1">
                Overall ratings are calculated automatically as an exact average of verified guest reviews (manual +/- adjustment disabled). Reviews can be removed only from this panel.
              </p>
            </div>
          </div>

          {(() => {
            const overall = calculateAverageRating(reviews);
            const dehradunSummary = calculateAverageRating(reviews, 'vanora-dehradun');
            const gurgaonSummary = calculateAverageRating(reviews, 'vanora-gurgaon');
            return (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs tabular-nums">
                <div className="p-3.5 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg">
                  <p className="text-[#525B54]">Overall Automatic Rating</p>
                  <p className="text-lg font-semibold text-[#1D231F] mt-1 inline-flex items-center gap-1.5">
                    <Star className="w-4 h-4 fill-[#8C6D46] text-[#8C6D46]" aria-hidden="true" />
                    {overall.average !== null ? `${overall.average.toFixed(1)} / 5 (${overall.count})` : 'No reviews yet'}
                  </p>
                </div>
                <div className="p-3.5 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg">
                  <p className="text-[#525B54]">Dehradun Average</p>
                  <p className="text-lg font-semibold text-[#1D231F] mt-1">
                    {dehradunSummary.average !== null
                      ? `${dehradunSummary.average.toFixed(1)} / 5 (${dehradunSummary.count})`
                      : 'No reviews yet'}
                  </p>
                </div>
                <div className="p-3.5 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg">
                  <p className="text-[#525B54]">Gurgaon Average</p>
                  <p className="text-lg font-semibold text-[#1D231F] mt-1">
                    {gurgaonSummary.average !== null
                      ? `${gurgaonSummary.average.toFixed(1)} / 5 (${gurgaonSummary.count})`
                      : 'No reviews yet'}
                  </p>
                </div>
              </div>
            );
          })()}

          {reviews.length === 0 ? (
            <p className="text-xs text-[#525B54]">No verified guest reviews submitted yet.</p>
          ) : (
            <div className="space-y-3">
              {reviews.map((rev) => {
                const propName =
                  properties.find((p) => p.id === rev.propertyId)?.name || rev.propertyId;
                const isConfirming = confirmDeleteReviewId === rev.id;
                return (
                  <div
                    key={rev.id}
                    className="flex flex-wrap items-start justify-between gap-4 p-4 border border-[#E2DDD3] rounded-lg text-xs"
                  >
                    <div className="space-y-1 max-w-2xl">
                      <div className="flex flex-wrap items-center gap-2 font-medium text-[#1D231F] tabular-nums">
                        <span className="inline-flex items-center gap-1 text-[#8C6D46]">
                          <Star className="w-3.5 h-3.5 fill-[#8C6D46] text-[#8C6D46]" aria-hidden="true" />
                          {rev.rating} / 5
                        </span>
                        <span>· {rev.guestName}</span>
                        <span className="text-[#525B54]">· {propName}</span>
                        {rev.bookingCode && (
                          <span className="font-mono text-[11px] text-[#234232]">
                            [{rev.bookingCode}]
                          </span>
                        )}
                        {rev.stayDate && <span className="text-[#525B54]">({rev.stayDate})</span>}
                      </div>
                      <p className="text-[#525B54] leading-relaxed">“{rev.comment}”</p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {isConfirming ? (
                        <>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              try {
                                await adminDeleteReview(rev);
                                setConfirmDeleteReviewId(null);
                                await onRefresh();
                              } finally {
                                setBusy(false);
                              }
                            }}
                            className="inline-flex items-center gap-1 px-3 py-1.5 bg-red-700 text-white rounded-lg font-medium disabled:opacity-50"
                          >
                            Confirm Remove
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteReviewId(null)}
                            className="px-3 py-1.5 border border-[#E2DDD3] rounded-lg text-[#525B54] hover:bg-[#EFECE6]"
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteReviewId(rev.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-red-300 text-red-700 rounded-lg hover:bg-red-50 font-medium"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          Remove Review
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  if (section === 'reports') {
    const totalRev = bookings.reduce((s, b) => s + (b.amountPaid || 0), 0);
    const totalPending = bookings.reduce((s, b) => s + (b.bookingStatus !== 'cancelled' ? b.balanceDue || 0 : 0), 0);
    return (
      <div className="bg-white border border-[#E2DDD3] rounded-xl p-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 className="font-serif-display text-2xl text-[#1D231F]">Financial & Property Reports</h2>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={exportReportsCsv}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#234232] text-white text-xs font-medium rounded-lg"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              Download CSV
            </button>
            <button
              type="button"
              onClick={exportFullJsonBackup}
              className="inline-flex items-center gap-2 px-4 py-2 border border-[#E2DDD3] text-xs font-medium rounded-lg hover:bg-[#EFECE6]"
            >
              JSON Backup
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm tabular-nums">
          <div className="p-4 border border-[#E2DDD3] rounded-lg">
            <p className="text-xs text-[#525B54]">Total Collected Revenue</p>
            <p className="text-2xl font-semibold text-[#1D231F] mt-1">₹{totalRev.toLocaleString('en-IN')}</p>
          </div>
          <div className="p-4 border border-[#E2DDD3] rounded-lg">
            <p className="text-xs text-[#525B54]">Outstanding Check-in Balance</p>
            <p className="text-2xl font-semibold text-[#8C6D46] mt-1">₹{totalPending.toLocaleString('en-IN')}</p>
          </div>
          <div className="p-4 border border-[#E2DDD3] rounded-lg">
            <p className="text-xs text-[#525B54]">Total Reservations</p>
            <p className="text-2xl font-semibold text-[#1D231F] mt-1">{bookings.length}</p>
          </div>
        </div>

        <div className="space-y-2">
          {properties
            .filter((prop) => prop.isActive || bookings.some((b) => b.propertyId === prop.id))
            .map((prop) => {
              const pBookings = bookings.filter((b) => b.propertyId === prop.id && b.bookingStatus !== 'cancelled');
              const rev = pBookings.reduce((s, b) => s + (b.amountPaid || 0), 0);
              const nights = pBookings.reduce((s, b) => s + (b.nights || 0), 0);
              return (
                <div key={prop.id} className="flex flex-wrap justify-between p-4 border border-[#E2DDD3] rounded-lg text-xs tabular-nums">
                  <span className="font-medium text-[#1D231F]">
                    {prop.name}
                    {!prop.isActive ? ' (Deactivated)' : ''}
                  </span>
                  <span className="text-[#525B54]">
                    {pBookings.length} bookings · {nights} nights · ₹{rev.toLocaleString('en-IN')} collected
                  </span>
                </div>
              );
            })}
        </div>
      </div>
    );
  }

  // Activity Logs
  return (
    <div className="bg-white border border-[#E2DDD3] rounded-xl overflow-x-auto">
      <div className="p-5 border-b border-[#E2DDD3]">
        <h2 className="font-serif-display text-2xl text-[#1D231F]">Owner Audit Trail</h2>
      </div>
      <table className="w-full text-left text-xs">
        <thead className="bg-[#EFECE6] text-[#525B54]">
          <tr>
            <th className="p-3">Action</th>
            <th className="p-3">Collection</th>
            <th className="p-3">Target</th>
            <th className="p-3">Summary</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[#E2DDD3]">
          {auditLogs.map((log) => (
            <tr key={log.id}>
              <td className="p-3 font-mono">{log.action}</td>
              <td className="p-3">{log.targetCollection}</td>
              <td className="p-3 font-mono">{log.targetId}</td>
              <td className="p-3">{log.summary}</td>
            </tr>
          ))}
          {auditLogs.length === 0 && (
            <tr>
              <td colSpan={4} className="p-6 text-center text-[#525B54]">No audit activity logged yet.</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

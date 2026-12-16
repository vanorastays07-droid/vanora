# Vanora Stays Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Single Owner Isolation**: Only the allowlisted verified owner (`request.auth.token.email == 'smathur072002@gmail.com' && request.auth.token.email_verified == true` or verified record in `/admins/{uid}`) may mutate `properties`, `propertyImages`, `amenities`, `pricingRules`, `blockedDates`, `addonServices`, `settings`, `notifications`, or read/write all guests' `bookings`, `guests`, `payments`, `refunds`, `enquiries`, and `auditLogs`.
2. **PII Isolation**: `guests`, `bookings`, `payments`, `refunds`, `enquiries`, and `notifications` contain personal contact or payment data. Non-owner authenticated users may ONLY read/list/create records where `resource.data.userId == request.auth.uid` (and never read other guests' bookings or PII). Public `availability` and `blockedDates` documents contain zero guest names, emails, or phone numbers.
3. **Anti-Update-Gap & Payment Integrity**: Guests cannot set `paymentStatus = 'Paid'`, `amountPaid > 0`, `checkInClearance = true`, or `bookingStatus = 'confirmed'` directly via client updates without owner intervention or server-verified Razorpay signature / booking state rules.
4. **No Overlapping Availability**: Each night slot `/availability/{propertyId}_{YYYY-MM-DD}` is locked inside a Firestore transaction (`runTransaction`), preventing two reservations from claiming the same night when `status` is `reserved`, `blocked`, `maintenance`, or an unexpired `pending` hold.
5. **Path Variable & Volumetric Guards**: All document IDs enforce `isValidId()` (`^[a-zA-Z0-9_-]+$`, `<= 128` chars) and every string field enforces explicit `.size()` boundaries.
6. **Temporal Integrity**: `createdAt` and `updatedAt` use server timestamps (`request.time`) and `createdAt` / `userId` are immutable once created.

## 2. Dirty Dozen Adversarial Payloads
1. **Unverified Email Admin Spoof**: `auth = { uid: 'attacker', token: { email: 'smathur072002@gmail.com', email_verified: false } }` reading `/bookings/b1`. Expected: `PERMISSION_DENIED`.
2. **Public Self-Promotion to Admin**: Non-owner signed-in user writing `/admins/attacker` with `{ role: 'owner' }`. Expected: `PERMISSION_DENIED`.
3. **Cross-Guest Booking Snooping**: Guest A listing `/bookings` without `where('userId', '==', uidA)` or reading Guest B's booking `/bookings/b_guestB`. Expected: `PERMISSION_DENIED`.
4. **Shadow Field Injection on Booking**: Guest creating `/bookings/b1` with an undeclared field `isComplimentary: true`. Expected: `PERMISSION_DENIED`.
5. **Payment Status Tampering by Guest**: Guest updating `/bookings/b1` to `{ paymentStatus: 'Paid', amountPaid: 7000, checkInClearance: true }`. Expected: `PERMISSION_DENIED`.
6. **ID Poisoning**: Creating `/bookings/` with a 1500-character ID or invalid characters `../admin`. Expected: `PERMISSION_DENIED`.
7. **Overwriting Existing Reserved Availability Slot**: Guest creating `/availability/prop1_2026-12-20` when status is already `reserved` or `blocked`. Expected: `PERMISSION_DENIED`.
8. **Guest Deleting Audit Logs**: Guest or non-owner deleting `/auditLogs/log1`. Expected: `PERMISSION_DENIED`.
9. **Guest Modifying Pricing Settings**: Guest updating `/settings/public` to `{ fullPaymentDiscount: 99999 }`. Expected: `PERMISSION_DENIED`.
10. **PII Leak via Guests Collection**: Unauthenticated user or Guest A reading `/guests/guestB`. Expected: `PERMISSION_DENIED`.
11. **Timestamp Forgery**: Creating `/bookings/b1` with backdated client `createdAt` instead of `request.time`. Expected: `PERMISSION_DENIED`.
12. **Terminal State Re-opening**: Guest updating a `cancelled` or `completed` booking back to `confirmed`. Expected: `PERMISSION_DENIED`.

/**
 * Dirty Dozen Security Rules Verification Spec
 * Documents the 12 adversarial payloads enforced by firestore.rules.
 */
export const dirtyDozenCases = [
  { id: 1, name: 'Unverified Email Admin Spoof', path: '/bookings/b1', expected: 'PERMISSION_DENIED' },
  { id: 2, name: 'Public Self-Promotion to Admin', path: '/admins/attacker', expected: 'PERMISSION_DENIED' },
  { id: 3, name: 'Cross-Guest Booking Snooping', path: '/bookings/b_guestB', expected: 'PERMISSION_DENIED' },
  { id: 4, name: 'Shadow Field Injection on Booking', path: '/bookings/b1', expected: 'PERMISSION_DENIED' },
  { id: 5, name: 'Payment Status Tampering by Guest', path: '/bookings/b1', expected: 'PERMISSION_DENIED' },
  { id: 6, name: 'ID Poisoning (>128 chars)', path: '/bookings/' + 'x'.repeat(200), expected: 'PERMISSION_DENIED' },
  { id: 7, name: 'Overwriting Reserved Availability Slot', path: '/availability/prop1_2026-12-20', expected: 'PERMISSION_DENIED' },
  { id: 8, name: 'Guest Deleting Audit Logs', path: '/auditLogs/log1', expected: 'PERMISSION_DENIED' },
  { id: 9, name: 'Guest Modifying Pricing Settings', path: '/settings/public', expected: 'PERMISSION_DENIED' },
  { id: 10, name: 'PII Leak via Guests Collection', path: '/guests/guestB', expected: 'PERMISSION_DENIED' },
  { id: 11, name: 'Timestamp Forgery on Booking Create', path: '/bookings/b1', expected: 'PERMISSION_DENIED' },
  { id: 12, name: 'Terminal State Re-opening on Cancelled Booking', path: '/bookings/b1', expected: 'PERMISSION_DENIED' },
  { id: 13, name: 'Guest Modifying Cancellation Policy Rules', path: '/cancellationPolicies/pre_booking', expected: 'PERMISSION_DENIED' },
  { id: 14, name: 'Guest Auto-Verifying Manual UPI Payment', path: '/payments/pay_manual', expected: 'PERMISSION_DENIED' },
  { id: 15, name: 'Public or Unpaid Guest Reading Exact Property Location', path: '/propertyLocations/vanora-dehradun', expected: 'PERMISSION_DENIED' },
  { id: 16, name: 'Guest Self-Unlocking Exact Booking Address Before Full Payment', path: '/bookings/b1', expected: 'PERMISSION_DENIED' },
  { id: 17, name: 'Cross-Guest Chat Thread & Message Snooping', path: '/chatThreads/thread_guestB/messages/m1', expected: 'PERMISSION_DENIED' },
];


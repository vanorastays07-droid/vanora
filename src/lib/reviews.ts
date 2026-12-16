import type { Booking, ReviewRecord } from '../types/vanora';

export interface RatingSummary {
  average: number | null;
  count: number;
}

/**
 * Pure automatic arithmetic average over published verified guest reviews.
 * Zero manual plus-minus adjustments or overrides.
 */
export function calculateAverageRating(reviews: ReviewRecord[], propertyId?: string): RatingSummary {
  const relevant = reviews.filter(
    (r) =>
      r.isPublished &&
      typeof r.rating === 'number' &&
      Number.isFinite(r.rating) &&
      r.rating >= 1 &&
      r.rating <= 5 &&
      (!propertyId || r.propertyId === propertyId)
  );
  if (relevant.length === 0) {
    return { average: null, count: 0 };
  }
  const total = relevant.reduce((sum, r) => sum + r.rating, 0);
  const average = Math.round((total / relevant.length) * 10) / 10;
  return { average, count: relevant.length };
}

/**
 * A guest is verified to leave a review only when their booking is confirmed,
 * checked in, or completed AND has verified payment (Partially Paid or Paid).
 */
export function isBookingEligibleForReview(booking: Booking): boolean {
  const validStatus =
    booking.bookingStatus === 'confirmed' ||
    booking.bookingStatus === 'checked_in' ||
    booking.bookingStatus === 'completed';
  const validPayment = booking.paymentStatus === 'Paid' || booking.paymentStatus === 'Partially Paid';
  return validStatus && validPayment;
}

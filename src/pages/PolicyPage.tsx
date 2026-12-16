import { useEffect } from 'react';
import { useCatalog } from '../context/CatalogContext';

interface PolicyPageProps {
  type: 'cancellation' | 'privacy' | 'terms';
}

export function PolicyPage({ type }: PolicyPageProps) {
  const { settings, cancellationPolicies } = useCatalog();

  const titles: Record<PolicyPageProps['type'], string> = {
    cancellation: 'Cancellation and Refund Policy',
    privacy: 'Privacy Policy',
    terms: 'Terms and Conditions',
  };

  useEffect(() => {
    document.title = `${titles[type]} – Vanora Stays`;
  }, [type]);

  const prePolicy = cancellationPolicies.find((p) => p.paymentType === 'pre_booking');
  const fullPolicy = cancellationPolicies.find((p) => p.paymentType === 'full_payment');

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-16">
      <div className="bg-white border border-[#E2DDD3] rounded-xl p-8 sm:p-12 space-y-6">
        <div>
          <p className="text-xs font-medium text-[#525B54] mb-2">Vanora Stays · stayvanora.com</p>
          <h1 className="font-serif-display text-4xl text-[#1D231F]">{titles[type]}</h1>
        </div>

        {type === 'cancellation' && (
          <div className="space-y-4 text-sm text-[#525B54] leading-relaxed">
            <p>
              Vanora Stays keeps booking and refund policies clear prior to reservation submission. Refund eligibility depends on your selected payment option and timing prior to check-in.
            </p>
            <h2 className="text-base font-semibold text-[#1D231F] pt-2">
              1. {prePolicy?.title || 'Pre-Booking Token Reservations'}
            </h2>
            <p>
              {prePolicy?.legalNotice ||
                `The ₹${settings.preBookingTokenAmount.toLocaleString('en-IN')} pre-booking token locks your stay dates exclusively for your reservation and is adjusted toward your total tariff. For voluntary customer cancellations, the pre-booking token is ordinarily non-refundable, subject to applicable consumer protection law and extraordinary force majeure events.`}
            </p>
            <h2 className="text-base font-semibold text-[#1D231F] pt-2">
              2. {fullPolicy?.title || 'Full-Payment Reservations'}
            </h2>
            <p>
              {fullPolicy?.legalNotice ||
                `Full-payment bookings cancelled at least ${settings.fullRefundHoursBeforeCheckIn ?? 72} hours before check-in qualify for a full refund of the paid accommodation amount. Cancellations received between 24 and ${settings.fullRefundHoursBeforeCheckIn ?? 72} hours prior qualify for a ${settings.partialRefundPercent ?? 50}% refund. Cancellations within 24 hours of check-in are non-refundable unless required by law.`}
            </p>
            <h2 className="text-base font-semibold text-[#1D231F] pt-2">3. Host-Initiated Exceptions & Processing</h2>
            <p>
              If a reservation cannot be fulfilled due to verified property maintenance emergencies, government travel restrictions, or host-initiated cancellation, 100% of paid amounts (including pre-booking tokens) are refunded. Approved refunds are processed back to the original payment method within 5–7 business days.
            </p>
          </div>
        )}

        {type === 'privacy' && (
          <div className="space-y-4 text-sm text-[#525B54] leading-relaxed">
            <p>
              Vanora Stays collects only the personal information required to confirm stays in Dehradun and Gurgaon, verify guest identity upon arrival as required by local Indian hospitality guidelines, and dispatch booking receipts or check-in reminders.
            </p>
            <h2 className="text-base font-semibold text-[#1D231F] pt-2">1. Information Collected</h2>
            <p>
              We store your name, verified Google account identifier, email address, mobile number, stay dates, and optional celebration or dietary notes in access-restricted Cloud Firestore records accessible solely to you and the single authorized Vanora Stays owner.
            </p>
            <h2 className="text-base font-semibold text-[#1D231F] pt-2">2. Payment Security</h2>
            <p>
              Online transactions are processed via Razorpay or verified directly against bank/UPI UTR receipts. Vanora Stays never collects or stores card numbers, CVV codes, or UPI PINs on its servers.
            </p>
            <h2 className="text-base font-semibold text-[#1D231F] pt-2">3. Communications & Contact</h2>
            <p>
              Reservation updates and balance reminders are sent via WhatsApp, SMS, or email solely regarding your active stay. Contact {settings.contactEmail || 'hello@stayvanora.com'} for data access or deletion requests.
            </p>
          </div>
        )}

        {type === 'terms' && (
          <div className="space-y-4 text-sm text-[#525B54] leading-relaxed">
            <p>
              By completing a direct booking or submitting an enquiry on stayvanora.com, you agree to the residence guidelines and reservation conditions outlined below.
            </p>
            <h2 className="text-base font-semibold text-[#1D231F] pt-2">1. Independent Properties</h2>
            <p>
              Vanora Stays independently operates residences in Sahastradhara, Dehradun and Gurgaon, Haryana. Each property maintains specific capacity limits, check-in hours, and house rules listed on its dedicated property page.
            </p>
            <h2 className="text-base font-semibold text-[#1D231F] pt-2">2. Requested, Reserved & Confirmed Bookings</h2>
            <p>
              Reservation requests await host review; reserved date holds lock dates pending payment confirmation; confirmed reservations guarantee your stay dates after payment verification. Valid government photo identification is mandatory for all adult guests at check-in.
            </p>
            <h2 className="text-base font-semibold text-[#1D231F] pt-2">3. Add-On Services & Quiet Hours</h2>
            <p>
              Optional services marked as requiring host approval are confirmed separately based on availability and local municipal noise regulations. Guests are responsible for respectful care of property interiors and gardens during their stay.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

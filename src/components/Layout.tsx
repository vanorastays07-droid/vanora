import { useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { useCatalog } from '../context/CatalogContext';
import { FastHostChatBar } from './FastHostChatWidget';

function VanoraMark() {
  return (
    <svg
      width="26"
      height="26"
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect x="2" y="2" width="28" height="28" rx="6" stroke="#234232" strokeWidth="1.5" />
      <path d="M9 10L16 23L23 10" stroke="#234232" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M16 7C17.5 9.5 17.5 12 16 14C14.5 12 14.5 9.5 16 7Z" fill="#8C6D46" />
    </svg>
  );
}

export function Layout({ children }: { children: ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { pathname } = useLocation();
  const { settings } = useCatalog();

  const navLinks = [
    { label: 'Properties', to: '/properties' },
    { label: 'Experiences', to: '/experiences' },
    { label: 'Offers', to: '/offers' },
    { label: 'Journal', to: '/blog' },
    { label: 'About', to: '/about' },
    { label: 'Contact', to: '/contact' },
  ];

  const cleanWa = (settings.whatsappNumber || '').replace(/[^\d]/g, '');

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F6F2] text-[#1D231F]">
      <header className="sticky top-0 z-40 bg-[#F7F6F2]/95 backdrop-blur-sm border-b border-[#E2DDD3]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          <Link
            to="/"
            className="inline-flex items-center gap-2.5 font-serif-display text-2xl font-semibold tracking-tight text-[#1D231F] whitespace-nowrap shrink-0"
          >
            <VanoraMark />
            <span>Vanora Stays</span>
          </Link>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#525B54]" aria-label="Main navigation">
            {navLinks.map((link) => {
              const active = pathname === link.to || (link.to !== '/' && pathname.startsWith(link.to));
              return (
                <Link
                  key={link.to}
                  to={link.to}
                  className={`whitespace-nowrap shrink-0 transition-colors hover:text-[#1D231F] pb-0.5 ${
                    active ? 'text-[#1D231F] border-b border-[#234232]' : ''
                  }`}
                >
                  {link.label}
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <Link
              to="/book"
              className="hidden sm:inline-flex items-center justify-center px-5 py-2.5 text-sm font-medium text-white bg-[#234232] rounded-lg hover:bg-[#1A3326] transition-colors whitespace-nowrap shrink-0"
            >
              Book a Stay
            </Link>
            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              className="md:hidden p-2 rounded-lg border border-[#E2DDD3] text-[#1D231F] hover:bg-[#EFECE6]"
              aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            >
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {mobileOpen && (
          <div className="md:hidden border-t border-[#E2DDD3] bg-[#F7F6F2] px-4 py-4 space-y-3">
            {navLinks.map((link) => (
              <Link
                key={link.to}
                to={link.to}
                onClick={() => setMobileOpen(false)}
                className="block py-2 text-sm font-medium text-[#1D231F] border-b border-[#E2DDD3]/60"
              >
                {link.label}
              </Link>
            ))}
            <div className="pt-2 flex items-center gap-3">
              <Link
                to="/book"
                onClick={() => setMobileOpen(false)}
                className="flex-1 text-center px-4 py-2.5 text-sm font-medium text-white bg-[#234232] rounded-lg"
              >
                Book a Stay
              </Link>
              <Link
                to="/my-bookings"
                onClick={() => setMobileOpen(false)}
                className="px-4 py-2.5 text-sm font-medium border border-[#E2DDD3] rounded-lg text-[#1D231F]"
              >
                My Stays
              </Link>
            </div>
          </div>
        )}
      </header>

      <main className="flex-1">{children}</main>

      <footer className="bg-[#EFECE6] border-t border-[#E2DDD3] mt-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-10">
            <div className="md:col-span-1">
              <div className="inline-flex items-center gap-2">
                <VanoraMark />
                <p className="font-serif-display text-2xl font-semibold text-[#1D231F]">Vanora Stays</p>
              </div>
              <p className="text-sm text-[#525B54] mt-2">Stay Close to Nature.</p>
              <p className="text-xs text-[#525B54] mt-4 leading-relaxed">
                Sahastradhara, Dehradun · Gurgaon, Haryana · stayvanora.com
              </p>
              {cleanWa ? (
                <a
                  href={`https://wa.me/${cleanWa}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center mt-4 text-xs font-medium text-[#234232] underline underline-offset-4 hover:text-[#1A3326]"
                >
                  Message Host on WhatsApp
                </a>
              ) : (
                <Link
                  to="/contact"
                  className="inline-flex items-center mt-4 text-xs font-medium text-[#234232] underline underline-offset-4 hover:text-[#1A3326]"
                >
                  Send Stay Enquiry
                </Link>
              )}
            </div>

            <div>
              <h3 className="text-xs font-semibold tracking-wider text-[#1D231F] mb-4">Destinations</h3>
              <ul className="space-y-2.5 text-sm text-[#525B54]">
                <li><Link to="/properties" className="hover:text-[#1D231F]">Explore All Stays</Link></li>
                <li><Link to="/properties/dehradun" className="hover:text-[#1D231F]">Vanora Stays, Dehradun</Link></li>
                <li><Link to="/properties/gurgaon" className="hover:text-[#1D231F]">Vanora Stays, Gurgaon</Link></li>
                <li><Link to="/book" className="hover:text-[#1D231F]">Booking & Availability</Link></li>
                <li><Link to="/experiences" className="hover:text-[#1D231F]">Add-on Experiences</Link></li>
                <li><Link to="/offers" className="hover:text-[#1D231F]">Special Offers</Link></li>
              </ul>
            </div>

            <div>
              <h3 className="text-xs font-semibold tracking-wider text-[#1D231F] mb-4">Guest Support</h3>
              <ul className="space-y-2.5 text-sm text-[#525B54]">
                <li><Link to="/my-bookings" className="hover:text-[#1D231F]">My Reservations & Receipts</Link></li>
                <li><Link to="/about" className="hover:text-[#1D231F]">About Vanora Stays</Link></li>
                <li><Link to="/contact" className="hover:text-[#1D231F]">Contact Us</Link></li>
                <li><Link to="/banner" className="hover:text-[#1D231F]">728×90 Brand Banner</Link></li>
                <li><Link to="/blog" className="hover:text-[#1D231F]">Journal &amp; Travel Guides</Link></li>
                <li><Link to="/admin" className="hover:text-[#1D231F]">Owner Portal</Link></li>
                <li><Link to="/team-admin/login" className="hover:text-[#1D231F]">Team Portal</Link></li>
              </ul>
            </div>

            <div>
              <h3 className="text-xs font-semibold tracking-wider text-[#1D231F] mb-4">Policies</h3>
              <ul className="space-y-2.5 text-sm text-[#525B54]">
                <li><Link to="/policies/cancellation" className="hover:text-[#1D231F]">Cancellation & Refund Policy</Link></li>
                <li><Link to="/policies/privacy" className="hover:text-[#1D231F]">Privacy Policy</Link></li>
                <li><Link to="/policies/terms" className="hover:text-[#1D231F]">Terms & Conditions</Link></li>
              </ul>
            </div>
          </div>

          <div className="mt-12 pt-6 border-t border-[#E2DDD3] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[#525B54] pb-16 md:pb-2">
            <span>© {new Date().getFullYear()} Vanora Stays · Dehradun & Gurgaon</span>
            <span>Independent Direct Hospitality Reservations</span>
          </div>
        </div>
      </footer>

      <FastHostChatBar />
    </div>
  );
}

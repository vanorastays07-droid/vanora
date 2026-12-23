import { useEffect } from 'react';
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Layout } from './components/Layout';
import { AuthProvider } from './context/AuthContext';
import { CatalogProvider, useCatalog } from './context/CatalogContext';
import { TeamAuthProvider } from './context/TeamAuthContext';
import { AboutPage } from './pages/AboutPage';
import { AdminPage } from './pages/AdminPage';
import { BannerPage } from './pages/BannerPage';
import { BlogDetailPage } from './pages/BlogDetailPage';
import { BlogListPage } from './pages/BlogListPage';
import { BookingConfirmationPage } from './pages/BookingConfirmationPage';
import { BookingPage } from './pages/BookingPage';
import { ContactPage } from './pages/ContactPage';
import { ExperiencesPage } from './pages/ExperiencesPage';
import { HomePage } from './pages/HomePage';
import { MyBookingsPage } from './pages/MyBookingsPage';
import { OffersPage } from './pages/OffersPage';
import { PolicyPage } from './pages/PolicyPage';
import { PropertiesPage } from './pages/PropertiesPage';
import { PropertyDetailPage } from './pages/PropertyDetailPage';
import { TeamAdminDashboardPage } from './pages/team/TeamAdminDashboardPage';
import { TeamAdminLoginPage } from './pages/team/TeamAdminLoginPage';
import { TeamTokenActionPage } from './pages/team/TeamTokenActionPage';

function SeoInjector() {
  const { settings } = useCatalog();

  useEffect(() => {
    const gaId = settings.googleAnalyticsId?.trim();
    if (gaId && /^G-[A-Z0-9]+$/i.test(gaId)) {
      if (!document.getElementById('vanora-ga-script')) {
        const script = document.createElement('script');
        script.id = 'vanora-ga-script';
        script.async = true;
        script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(gaId)}`;
        document.head.appendChild(script);

        const inline = document.createElement('script');
        inline.id = 'vanora-ga-inline';
        inline.textContent = `window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${gaId}');`;
        document.head.appendChild(inline);
      }
    }

    const gscToken = settings.googleSiteVerification?.trim();
    if (gscToken) {
      let meta = document.querySelector('meta[name="google-site-verification"]') as HTMLMetaElement | null;
      if (!meta) {
        meta = document.createElement('meta');
        meta.name = 'google-site-verification';
        document.head.appendChild(meta);
      }
      meta.content = gscToken;
    }
  }, [settings.googleAnalyticsId, settings.googleSiteVerification]);

  return null;
}

function AppRoutes() {
  const location = useLocation();
  const isStandaloneBanner =
    location.pathname === '/banner' && new URLSearchParams(location.search).get('standalone') === '1';

  if (isStandaloneBanner) {
    return (
      <Routes>
        <Route path="/banner" element={<BannerPage />} />
      </Routes>
    );
  }

  return (
    <Routes>
      <Route path="/admin" element={<AdminPage />} />
      <Route path="/team-admin/login" element={<TeamAdminLoginPage />} />
      <Route path="/team-admin/accept-invite" element={<TeamTokenActionPage mode="invite" />} />
      <Route path="/team-admin/reset-password" element={<TeamTokenActionPage mode="reset" />} />
      <Route path="/team-admin/*" element={<TeamAdminDashboardPage />} />
      <Route
        path="*"
        element={
          <Layout>
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/about" element={<AboutPage />} />
              <Route path="/properties" element={<PropertiesPage />} />
              <Route path="/properties/dehradun" element={<PropertyDetailPage forcedSlug="dehradun" />} />
              <Route path="/properties/gurgaon" element={<PropertyDetailPage forcedSlug="gurgaon" />} />
              <Route path="/properties/:slug" element={<PropertyDetailPage />} />
              <Route path="/book" element={<BookingPage />} />
              <Route path="/experiences" element={<ExperiencesPage />} />
              <Route path="/offers" element={<OffersPage />} />
              <Route path="/blog" element={<BlogListPage />} />
              <Route path="/blog/:slug" element={<BlogDetailPage />} />
              <Route path="/banner" element={<BannerPage />} />
              <Route path="/contact" element={<ContactPage />} />
              <Route path="/my-bookings" element={<MyBookingsPage />} />
              <Route path="/booking/confirmation/:bookingId" element={<BookingConfirmationPage />} />
              <Route path="/policies/cancellation" element={<PolicyPage type="cancellation" />} />
              <Route path="/policies/privacy" element={<PolicyPage type="privacy" />} />
              <Route path="/policies/terms" element={<PolicyPage type="terms" />} />
              <Route path="*" element={<HomePage />} />
            </Routes>
          </Layout>
        }
      />
    </Routes>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <TeamAuthProvider>
          <CatalogProvider>
            <SeoInjector />
            <BrowserRouter>
              <AppRoutes />
            </BrowserRouter>
          </CatalogProvider>
        </TeamAuthProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}

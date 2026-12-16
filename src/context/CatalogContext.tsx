import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import {
  DEFAULT_SETTINGS,
  INITIAL_ADDONS,
  INITIAL_AMENITIES,
  INITIAL_CANCELLATION_POLICIES,
  INITIAL_PROPERTIES,
  INITIAL_PROPERTY_IMAGES,
} from '../lib/catalog';
import { fetchPublicCatalog } from '../lib/firestoreService';
import type {
  AddonService,
  Amenity,
  CancellationPolicy,
  IntegrationStatus,
  PlatformSettings,
  PricingRule,
  Property,
  PropertyImage,
  ReviewRecord,
} from '../types/vanora';

interface CatalogContextValue {
  properties: Property[];
  images: PropertyImage[];
  amenities: Amenity[];
  pricingRules: PricingRule[];
  addons: AddonService[];
  cancellationPolicies: CancellationPolicy[];
  settings: PlatformSettings;
  reviews: ReviewRecord[];
  integrations: IntegrationStatus;
  isSeededInFirestore: boolean;
  loading: boolean;
  refreshCatalog: () => Promise<void>;
}

const DEFAULT_INTEGRATIONS: IntegrationStatus = {
  razorpayConfigured: false,
  razorpayKeyId: null,
  paymentMode: 'test_only',
  liveKeysBlocked: false,
  whatsappConfigured: false,
  smsConfigured: false,
  emailConfigured: false,
  ownerEmail: 'smathur072002@gmail.com',
};

const CatalogContext = createContext<CatalogContextValue | null>(null);

export function CatalogProvider({ children }: { children: ReactNode }) {
  const [properties, setProperties] = useState<Property[]>(INITIAL_PROPERTIES);
  const [images, setImages] = useState<PropertyImage[]>(INITIAL_PROPERTY_IMAGES);
  const [amenities, setAmenities] = useState<Amenity[]>(INITIAL_AMENITIES);
  const [pricingRules, setPricingRules] = useState<PricingRule[]>([]);
  const [addons, setAddons] = useState<AddonService[]>(INITIAL_ADDONS);
  const [cancellationPolicies, setCancellationPolicies] = useState<CancellationPolicy[]>(INITIAL_CANCELLATION_POLICIES);
  const [settings, setSettings] = useState<PlatformSettings>(DEFAULT_SETTINGS);
  const [reviews, setReviews] = useState<ReviewRecord[]>([]);
  const [integrations, setIntegrations] = useState<IntegrationStatus>(DEFAULT_INTEGRATIONS);
  const [isSeededInFirestore, setIsSeededInFirestore] = useState(false);
  const [loading, setLoading] = useState(true);

  const refreshCatalog = useCallback(async () => {
    setLoading(true);
    try {
      const [catalog, intResp] = await Promise.all([
        fetchPublicCatalog(),
        fetch('/api/config/integrations')
          .then((r) =>
            r.ok && r.headers.get('content-type')?.includes('application/json')
              ? (r.json() as Promise<IntegrationStatus>)
              : DEFAULT_INTEGRATIONS
          )
          .catch(() => DEFAULT_INTEGRATIONS),
      ]);
      setProperties(catalog.properties);
      setImages(catalog.images);
      setAmenities(catalog.amenities);
      setPricingRules(catalog.pricingRules);
      setAddons(catalog.addons);
      setCancellationPolicies(catalog.cancellationPolicies);
      setSettings(catalog.settings);
      setReviews(catalog.reviews);
      setIsSeededInFirestore(catalog.isSeededInFirestore);
      setIntegrations(intResp);
    } catch (err) {
      console.error('Catalog load fallback active:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshCatalog();
  }, [refreshCatalog]);

  return (
    <CatalogContext.Provider
      value={{
        properties,
        images,
        amenities,
        pricingRules,
        addons,
        cancellationPolicies,
        settings,
        reviews,
        integrations,
        isSeededInFirestore,
        loading,
        refreshCatalog,
      }}
    >
      {children}
    </CatalogContext.Provider>
  );
}

export function useCatalog(): CatalogContextValue {
  const ctx = useContext(CatalogContext);
  if (!ctx) throw new Error('useCatalog must be used inside CatalogProvider');
  return ctx;
}

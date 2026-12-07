/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { auth, googleProvider } from '../firebase.ts';
import { SALON_SERVICES, type ServiceItem } from '../ServicesPage.tsx';
import { INITIAL_STUDIO_ITEMS, type CustomMediaItem } from '../utils/galleryStorage.ts';
import {
  checkUserIsAdmin,
  fetchFirestoreServices,
  fetchFirestoreGalleryItems,
  type LiveServiceItem,
} from '../utils/studioFirestore.ts';

export type AdminTab = 'prices' | 'gallery' | 'settings' | 'owners';

interface StudioContextValue {
  // Auth
  user: User | null;
  authReady: boolean;
  isAdmin: boolean;
  isSigningIn: boolean;
  authError: string;
  signInWithGoogle: () => Promise<void>;
  signOutOwner: () => Promise<void>;

  // Live Services (merged defaults + Firestore overrides)
  liveServices: ServiceItem[];
  allServicesForAdmin: LiveServiceItem[];
  firestoreServiceIds: Set<string>;
  defaultServiceIds: Set<string>;
  servicesLoading: boolean;
  refreshServices: () => Promise<void>;

  // Live Gallery Media (Firestore + fallback starter reel when empty)
  liveGalleryItems: CustomMediaItem[];
  firestoreGalleryIds: Set<string>;
  galleryLoading: boolean;
  refreshGallery: () => Promise<void>;

  // Unified Owner Admin Modal
  isAdminModalOpen: boolean;
  adminModalTab: AdminTab;
  openAdminModal: (tab?: AdminTab) => void;
  closeAdminModal: () => void;
  setAdminModalTab: (tab: AdminTab) => void;
}

const StudioContext = createContext<StudioContextValue | null>(null);

export function StudioProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState('');

  const [cloudServices, setCloudServices] = useState<LiveServiceItem[]>([]);
  const [servicesLoading, setServicesLoading] = useState(true);

  const [cloudGallery, setCloudGallery] = useState<CustomMediaItem[]>([]);
  const [galleryLoading, setGalleryLoading] = useState(true);

  const [isAdminModalOpen, setIsAdminModalOpen] = useState(false);
  const [adminModalTab, setAdminModalTab] = useState<AdminTab>('prices');

  const defaultServiceIds = useMemo(
    () => new Set(SALON_SERVICES.map((s) => s.id)),
    []
  );

  // Listen for Firebase Auth state changes
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      if (currentUser) {
        const adminStatus = await checkUserIsAdmin(currentUser);
        setIsAdmin(adminStatus);
      } else {
        setIsAdmin(false);
      }
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  // Load live services from Firestore
  const refreshServices = useCallback(async () => {
    setServicesLoading(true);
    try {
      const items = await fetchFirestoreServices(isAdmin);
      setCloudServices(items);
    } catch (err) {
      console.error('Failed to load live services:', err);
    } finally {
      setServicesLoading(false);
    }
  }, [isAdmin]);

  // Load live gallery items from Firestore
  const refreshGallery = useCallback(async () => {
    setGalleryLoading(true);
    try {
      const items = await fetchFirestoreGalleryItems(isAdmin);
      setCloudGallery(items);
    } catch (err) {
      console.error('Failed to load live gallery items:', err);
    } finally {
      setGalleryLoading(false);
    }
  }, [isAdmin]);

  // Initial fetch once auth readiness is known
  useEffect(() => {
    if (!authReady) return;
    refreshServices();
    refreshGallery();
  }, [authReady, isAdmin, refreshServices, refreshGallery]);

  // Support #owner-admin hash shortcut
  useEffect(() => {
    const checkAdminHash = () => {
      if (window.location.hash === '#owner-admin' || window.location.hash === '#admin') {
        setIsAdminModalOpen(true);
      }
    };
    checkAdminHash();
    window.addEventListener('hashchange', checkAdminHash);
    return () => window.removeEventListener('hashchange', checkAdminHash);
  }, []);

  const signInWithGoogle = useCallback(async () => {
    setIsSigningIn(true);
    setAuthError('');
    try {
      const result = await signInWithPopup(auth, googleProvider);
      const adminStatus = await checkUserIsAdmin(result.user);
      setIsAdmin(adminStatus);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to sign in with Google.';
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError(msg);
      }
    } finally {
      setIsSigningIn(false);
    }
  }, []);

  const signOutOwner = useCallback(async () => {
    await signOut(auth);
    setIsAdmin(false);
    setAuthError('');
  }, []);

  const firestoreServiceIds = useMemo(
    () => new Set(cloudServices.map((s) => s.id)),
    [cloudServices]
  );

  // Merge SALON_SERVICES defaults with live Firestore overrides & new custom services
  const { liveServices, allServicesForAdmin } = useMemo(() => {
    const cloudMap = new Map<string, LiveServiceItem>();
    cloudServices.forEach((s) => cloudMap.set(s.id, s));

    const mergedAll: LiveServiceItem[] = [];

    // 1. Default services (with any Firestore override applied)
    for (const def of SALON_SERVICES) {
      const override = cloudMap.get(def.id);
      if (override) {
        mergedAll.push(override);
        cloudMap.delete(def.id);
      } else {
        mergedAll.push({
          ...def,
          visibility: 'public',
          isFromCloud: false,
        });
      }
    }

    // 2. Newly created custom services from Firestore
    cloudMap.forEach((customSvc) => {
      mergedAll.push(customSvc);
    });

    // Public visitor list filters out soft-deleted and draft items
    const publicList: ServiceItem[] = mergedAll
      .filter((s) => s.visibility === 'public')
      .map(({ visibility: _v, isFromCloud: _c, ...rest }) => rest);

    return {
      liveServices: publicList,
      allServicesForAdmin: mergedAll,
    };
  }, [cloudServices]);

  const firestoreGalleryIds = useMemo(
    () => new Set(cloudGallery.map((item) => item.id)),
    [cloudGallery]
  );

  // Show live cloud gallery items; if none exist yet, show the initial studio showcase reel
  const liveGalleryItems = useMemo(() => {
    if (cloudGallery.length > 0) return cloudGallery;
    return INITIAL_STUDIO_ITEMS;
  }, [cloudGallery]);

  const openAdminModal = useCallback((tab: AdminTab = 'prices') => {
    setAdminModalTab(tab);
    setIsAdminModalOpen(true);
  }, []);

  const closeAdminModal = useCallback(() => {
    setIsAdminModalOpen(false);
    if (
      window.location.hash === '#owner-admin' ||
      window.location.hash === '#admin' ||
      window.location.hash === '#gallery-upload'
    ) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  }, []);

  return (
    <StudioContext.Provider
      value={{
        user,
        authReady,
        isAdmin,
        isSigningIn,
        authError,
        signInWithGoogle,
        signOutOwner,
        liveServices,
        allServicesForAdmin,
        firestoreServiceIds,
        defaultServiceIds,
        servicesLoading,
        refreshServices,
        liveGalleryItems,
        firestoreGalleryIds,
        galleryLoading,
        refreshGallery,
        isAdminModalOpen,
        adminModalTab,
        openAdminModal,
        closeAdminModal,
        setAdminModalTab,
      }}
    >
      {children}
    </StudioContext.Provider>
  );
}

export function useStudio() {
  const ctx = useContext(StudioContext);
  if (!ctx) {
    throw new Error('useStudio must be used inside StudioProvider');
  }
  return ctx;
}

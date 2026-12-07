/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef, useMemo } from 'react';
import { motion } from 'motion/react';
import {
  X,
  ShieldCheck,
  LogOut,
  Tag,
  Image as ImageIcon,
  Video,
  Settings,
  Users,
  Plus,
  Pencil,
  Trash2,
  Check,
  Search,
  Upload,
  Link2,
  Copy,
  RotateCcw,
  Cloud,
  AlertCircle,
  Loader2,
  Crop,
  ArrowLeft,
} from 'lucide-react';
import { useStudio } from '../context/StudioContext.tsx';
import type { CustomMediaItem } from '../utils/galleryStorage.ts';
import ImageCropperModal from './ImageCropperModal.tsx';
import {
  SECTION_LABELS,
  saveServiceToFirestore,
  deleteServiceFromFirestore,
  saveGalleryItemToFirestore,
  deleteGalleryItemFromFirestore,
  fetchStudioMediaConfig,
  saveStudioMediaConfig,
  uploadFileToCloudinary,
  fetchAuthorizedAdmins,
  addAuthorizedAdmin,
  removeAuthorizedAdmin,
  type LiveServiceItem,
  type ServiceSection,
  type ServiceGender,
  type StudioMediaConfig,
  type AuthorizedAdmin,
} from '../utils/studioFirestore.ts';
import { FIREBASE_PROJECT_ID } from '../firebase.ts';

const luxuryEase: [number, number, number, number] = [0.22, 1, 0.36, 1];

function formatFriendlyError(err: unknown, fallback: string): string {
  if (!(err instanceof Error)) return fallback;
  const raw = err.message || '';
  if (raw.startsWith('{') && raw.endsWith('}')) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.error === 'string') {
        if (parsed.error.toLowerCase().includes('permission')) {
          return 'Permission denied by studio security rules. Please sign out and sign back in with your authorized Google account.';
        }
        return parsed.error;
      }
    } catch {
      // fallback to raw message
    }
  }
  return raw || fallback;
}

export default function OwnerAdminModal() {
  const {
    user,
    authReady,
    isAdmin,
    isSigningIn,
    authError,
    signInWithGoogle,
    signOutOwner,
    allServicesForAdmin,
    firestoreServiceIds,
    defaultServiceIds,
    refreshServices,
    liveGalleryItems,
    firestoreGalleryIds,
    refreshGallery,
    isAdminModalOpen,
    adminModalTab,
    setAdminModalTab,
    closeAdminModal,
  } = useStudio();

  // Shared status notifications
  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [copiedUid, setCopiedUid] = useState(false);

  // Prices Tab State
  const [priceSearch, setPriceSearch] = useState('');
  const [priceSectionFilter, setPriceSectionFilter] = useState<'all' | ServiceSection>('all');
  const [editingService, setEditingService] = useState<LiveServiceItem | null>(null);
  const [isCreatingService, setIsCreatingService] = useState(false);
  const [savingService, setSavingService] = useState(false);
  const [confirmDeleteServiceId, setConfirmDeleteServiceId] = useState<string | null>(null);

  // Gallery Tab State
  const [editingMediaItem, setEditingMediaItem] = useState<CustomMediaItem | null>(null);
  const [mediaType, setMediaType] = useState<'photo' | 'video'>('photo');
  const [mediaSourceMode, setMediaSourceMode] = useState<'file' | 'url'>('url');
  const [mediaTitle, setMediaTitle] = useState('');
  const [mediaDesc, setMediaDesc] = useState('');
  const [mediaAuthor, setMediaAuthor] = useState('PHILO Studio');
  const [mediaTag, setMediaTag] = useState('');
  const [mediaUrlInput, setMediaUrlInput] = useState('');
  const [thumbnailUrlInput, setThumbnailUrlInput] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [localPreviewUrl, setLocalPreviewUrl] = useState<string | null>(null);
  const [wasCropped, setWasCropped] = useState(false);
  const [cropperSource, setCropperSource] = useState<{ src: string; fileName: string } | null>(null);
  const [publishingMedia, setPublishingMedia] = useState(false);
  const [confirmDeleteMediaId, setConfirmDeleteMediaId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const tabBodyRef = useRef<HTMLDivElement>(null);

  const scrollTabToTop = () => {
    requestAnimationFrame(() => {
      tabBodyRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    });
  };

  // Settings Tab State (Cloudinary config)
  const [mediaConfig, setMediaConfig] = useState<StudioMediaConfig>({
    id: 'mediaConfig',
    cloudinaryCloudName: 'kbiolcw6',
    cloudinaryUploadPreset: '',
    existsInDb: false,
  });
  const [cloudNameInput, setCloudNameInput] = useState('kbiolcw6');
  const [uploadPresetInput, setUploadPresetInput] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);

  // Owners Tab State
  const [adminsList, setAdminsList] = useState<AuthorizedAdmin[]>([]);
  const [loadingAdmins, setLoadingAdmins] = useState(false);
  const [newAdminUid, setNewAdminUid] = useState('');
  const [newAdminLabel, setNewAdminLabel] = useState('');
  const [newAdminRole, setNewAdminRole] = useState<'owner' | 'staff'>('owner');
  const [savingAdmin, setSavingAdmin] = useState(false);
  const [confirmRemoveAdminUid, setConfirmRemoveAdminUid] = useState<string | null>(null);

  const showToast = (type: 'success' | 'error', text: string) => {
    setStatusMessage({ type, text });
    if (type === 'success') {
      setTimeout(() => {
        setStatusMessage((prev) => (prev?.text === text ? null : prev));
      }, 3500);
    }
  };

  // Load admin-only settings and authorized admins list when authorized modal opens
  useEffect(() => {
    if (!isAdminModalOpen || !isAdmin) return;

    fetchStudioMediaConfig()
      .then((cfg) => {
        setMediaConfig(cfg);
        setCloudNameInput(cfg.cloudinaryCloudName);
        setUploadPresetInput(cfg.cloudinaryUploadPreset);
        if (cfg.cloudinaryCloudName && cfg.cloudinaryUploadPreset) {
          setMediaSourceMode('file');
        }
      })
      .catch((err) => console.error('Config load error:', err));

    setLoadingAdmins(true);
    fetchAuthorizedAdmins()
      .then((list) => setAdminsList(list))
      .catch((err) => console.error('Admins load error:', err))
      .finally(() => setLoadingAdmins(false));
  }, [isAdminModalOpen, isAdmin]);

  // Clean up object URL previews
  useEffect(() => {
    return () => {
      if (localPreviewUrl && localPreviewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(localPreviewUrl);
      }
    };
  }, [localPreviewUrl]);

  // Filtered services for admin list
  const filteredAdminServices = useMemo(() => {
    return allServicesForAdmin.filter((svc) => {
      if (priceSectionFilter !== 'all' && svc.section !== priceSectionFilter) {
        return false;
      }
      if (priceSearch.trim()) {
        const q = priceSearch.toLowerCase();
        return (
          svc.name.toLowerCase().includes(q) ||
          svc.price.toLowerCase().includes(q) ||
          svc.subCategory.toLowerCase().includes(q) ||
          (svc.brand && svc.brand.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [allServicesForAdmin, priceSectionFilter, priceSearch]);

  if (!isAdminModalOpen) return null;

  // --- SERVICE HANDLERS ---
  const startCreateService = () => {
    setStatusMessage(null);
    setConfirmDeleteServiceId(null);
    setIsCreatingService(true);
    setEditingService({
      id: `custom_${Date.now()}`,
      name: '',
      section: priceSectionFilter !== 'all' ? priceSectionFilter : 'female-hair',
      sectionLabel:
        SECTION_LABELS[priceSectionFilter !== 'all' ? priceSectionFilter : 'female-hair'],
      subCategory: 'Signature Services',
      gender: priceSectionFilter === 'male-hair' ? 'Men' : 'Women',
      price: '',
      brand: '',
      description: '',
      visibility: 'public',
      isFromCloud: false,
    });
    scrollTabToTop();
  };

  const startEditService = (svc: LiveServiceItem) => {
    setStatusMessage(null);
    setConfirmDeleteServiceId(null);
    setIsCreatingService(false);
    setEditingService({ ...svc });
    scrollTabToTop();
  };

  const handleSaveService = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !editingService) return;
    if (!editingService.name.trim()) {
      showToast('error', 'Please enter a service name.');
      return;
    }
    if (!editingService.price.trim()) {
      showToast('error', 'Please enter a service price (e.g. ₹1,500).');
      return;
    }

    setSavingService(true);
    setStatusMessage(null);
    try {
      const existsInDb = firestoreServiceIds.has(editingService.id);
      await saveServiceToFirestore(
        {
          ...editingService,
          name: editingService.name.trim(),
          price: editingService.price.trim(),
          subCategory: editingService.subCategory.trim() || 'Signature Services',
          sectionLabel: SECTION_LABELS[editingService.section],
          visibility: editingService.visibility || 'public',
        },
        user.uid,
        existsInDb
      );
      await refreshServices();
      showToast(
        'success',
        isCreatingService
          ? `Added "${editingService.name.trim()}" live to the website.`
          : `Updated price for "${editingService.name.trim()}" live for all visitors.`
      );
      setEditingService(null);
      setIsCreatingService(false);
      scrollTabToTop();
    } catch (err: unknown) {
      showToast('error', formatFriendlyError(err, 'Failed to save service.'));
    } finally {
      setSavingService(false);
    }
  };

  const handleDeleteService = async (svc: LiveServiceItem) => {
    if (!user) return;
    setSavingService(true);
    setStatusMessage(null);
    try {
      await deleteServiceFromFirestore(
        svc,
        user.uid,
        defaultServiceIds.has(svc.id),
        firestoreServiceIds.has(svc.id)
      );
      await refreshServices();
      setConfirmDeleteServiceId(null);
      showToast('success', `Removed "${svc.name}" from public menu.`);
    } catch (err: unknown) {
      showToast('error', formatFriendlyError(err, 'Failed to remove service.'));
    } finally {
      setSavingService(false);
    }
  };

  const handleRestoreService = async (svc: LiveServiceItem) => {
    if (!user) return;
    setSavingService(true);
    try {
      await saveServiceToFirestore(
        { ...svc, visibility: 'public' },
        user.uid,
        firestoreServiceIds.has(svc.id)
      );
      await refreshServices();
      showToast('success', `Restored "${svc.name}" to the public menu.`);
    } catch (err: unknown) {
      showToast('error', formatFriendlyError(err, 'Failed to restore service.'));
    } finally {
      setSavingService(false);
    }
  };

  // --- GALLERY HANDLERS ---
  const resetMediaForm = () => {
    setEditingMediaItem(null);
    setMediaTitle('');
    setMediaDesc('');
    setMediaAuthor('PHILO Studio');
    setMediaTag('');
    setMediaUrlInput('');
    setThumbnailUrlInput('');
    setSelectedFile(null);
    setWasCropped(false);
    if (localPreviewUrl && localPreviewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(localPreviewUrl);
    }
    setLocalPreviewUrl(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (mediaConfig.cloudinaryCloudName && mediaConfig.cloudinaryUploadPreset) {
      setMediaSourceMode('file');
    }
  };

  const startEditMedia = (item: CustomMediaItem) => {
    setStatusMessage(null);
    setConfirmDeleteMediaId(null);
    setEditingMediaItem(item);
    setMediaType(item.type === 'video' ? 'video' : 'photo');
    setMediaSourceMode('url');
    setMediaTitle(item.title || '');
    setMediaDesc(item.description || '');
    setMediaAuthor(item.author || 'PHILO Studio');
    setMediaTag(item.tag || '');
    setMediaUrlInput(item.mediaUrl || '');
    setThumbnailUrlInput(item.thumbnailUrl || '');
    setSelectedFile(null);
    setWasCropped(false);
    if (localPreviewUrl && localPreviewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(localPreviewUrl);
    }
    setLocalPreviewUrl(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
    scrollTabToTop();
  };

  const handleSelectMediaFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (localPreviewUrl && localPreviewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(localPreviewUrl);
    }
    const nextUrl = URL.createObjectURL(file);
    setSelectedFile(file);
    setLocalPreviewUrl(nextUrl);
    setWasCropped(false);
    setMediaSourceMode('file');
  };

  const openCropperForCurrentPhoto = () => {
    if (mediaType !== 'photo') return;
    if (mediaSourceMode === 'file' && localPreviewUrl) {
      setCropperSource({
        src: localPreviewUrl,
        fileName: selectedFile?.name || 'philo_photo.jpg',
      });
    } else if (mediaUrlInput.trim().startsWith('https://')) {
      setCropperSource({
        src: mediaUrlInput.trim(),
        fileName: `${(mediaTitle.trim() || 'philo_photo').replace(/\s+/g, '_')}.jpg`,
      });
    }
  };

  const handleApplyCroppedPhoto = (croppedFile: File, croppedPreviewUrl: string) => {
    if (localPreviewUrl && localPreviewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(localPreviewUrl);
    }
    setSelectedFile(croppedFile);
    setLocalPreviewUrl(croppedPreviewUrl);
    setWasCropped(true);
    setMediaSourceMode('file');
    setCropperSource(null);
    if (!cloudinaryReady) {
      showToast(
        'error',
        'Photo cropped! To upload cropped photos directly, add your Cloudinary Unsigned Upload Preset in the Upload Setup tab.'
      );
    } else {
      showToast('success', 'Photo cropped and ready to publish.');
    }
  };

  const handlePublishMedia = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setPublishingMedia(true);
    setStatusMessage(null);

    try {
      let finalMediaUrl = mediaUrlInput.trim();
      let finalThumbUrl = thumbnailUrlInput.trim();

      if (mediaSourceMode === 'file') {
        if (!selectedFile) {
          throw new Error(`Please select a ${mediaType} file from your device.`);
        }
        const uploaded = await uploadFileToCloudinary(
          selectedFile,
          mediaConfig.cloudinaryCloudName,
          mediaConfig.cloudinaryUploadPreset,
          mediaType
        );
        finalMediaUrl = uploaded.secureUrl;
        finalThumbUrl = uploaded.thumbnailUrl || '';
      }

      if (!finalMediaUrl.startsWith('https://')) {
        throw new Error('Please enter a valid public https:// URL or configure Cloudinary upload in Upload Setup.');
      }

      const isEditing = Boolean(editingMediaItem);

      await saveGalleryItemToFirestore(
        {
          id: editingMediaItem?.id,
          type: mediaType,
          title: mediaTitle.trim(),
          category: editingMediaItem?.category || 'Studio Showcase',
          description:
            mediaDesc.trim() || `Curated ${mediaType} showcase by ${mediaAuthor.trim() || 'PHILO Studio'}.`,
          mediaUrl: finalMediaUrl,
          thumbnailUrl: finalThumbUrl || undefined,
          uploadedAt: editingMediaItem?.uploadedAt,
          author: mediaAuthor.trim() || 'PHILO Studio',
          tag: mediaTag.trim() || (mediaType === 'video' ? 'Studio Reel' : 'Client Makeover'),
          visibility: 'public',
        },
        user.uid,
        isEditing
      );

      await refreshGallery();
      resetMediaForm();

      showToast(
        'success',
        isEditing
          ? 'Updated gallery item live on the website!'
          : 'Published live to the website gallery for all visitors!'
      );
    } catch (err: unknown) {
      showToast('error', formatFriendlyError(err, 'Failed to publish media.'));
    } finally {
      setPublishingMedia(false);
    }
  };

  const handleDeleteMedia = async (id: string) => {
    setStatusMessage(null);
    try {
      await deleteGalleryItemFromFirestore(id);
      if (editingMediaItem?.id === id) {
        resetMediaForm();
      }
      await refreshGallery();
      setConfirmDeleteMediaId(null);
      showToast('success', 'Deleted from live gallery.');
    } catch (err: unknown) {
      showToast('error', formatFriendlyError(err, 'Failed to delete gallery item.'));
    }
  };

  // --- SETTINGS HANDLER ---
  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSavingSettings(true);
    setStatusMessage(null);
    try {
      const saved = await saveStudioMediaConfig(
        cloudNameInput,
        uploadPresetInput,
        user.uid,
        mediaConfig.existsInDb
      );
      setMediaConfig(saved);
      showToast('success', 'Upload settings saved to cloud.');
    } catch (err: unknown) {
      showToast('error', err instanceof Error ? err.message : 'Failed to save upload settings.');
    } finally {
      setSavingSettings(false);
    }
  };

  // --- OWNERS HANDLERS ---
  const handleAddAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSavingAdmin(true);
    setStatusMessage(null);
    try {
      await addAuthorizedAdmin(newAdminUid, newAdminLabel, newAdminRole, user.uid);
      const updated = await fetchAuthorizedAdmins();
      setAdminsList(updated);
      setNewAdminUid('');
      setNewAdminLabel('');
      showToast('success', 'Authorized new owner/staff account.');
    } catch (err: unknown) {
      showToast('error', err instanceof Error ? err.message : 'Failed to authorize account.');
    } finally {
      setSavingAdmin(false);
    }
  };

  const handleRemoveAdmin = async (uidToRemove: string) => {
    setStatusMessage(null);
    try {
      await removeAuthorizedAdmin(uidToRemove);
      setAdminsList((prev) => prev.filter((a) => a.uid !== uidToRemove));
      setConfirmRemoveAdminUid(null);
      showToast('success', 'Removed admin access.');
    } catch (err: unknown) {
      showToast('error', err instanceof Error ? err.message : 'Failed to remove admin.');
    }
  };

  const copyUserUid = () => {
    if (!user?.uid) return;
    navigator.clipboard.writeText(user.uid);
    setCopiedUid(true);
    setTimeout(() => setCopiedUid(false), 2500);
  };

  const cloudGalleryList = liveGalleryItems.filter((item) => firestoreGalleryIds.has(item.id));
  const cloudinaryReady = Boolean(
    mediaConfig.cloudinaryCloudName.trim() && mediaConfig.cloudinaryUploadPreset.trim()
  );

  return (
    <>
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-0 sm:p-5 bg-black/75 backdrop-blur-xs overflow-y-auto"
      onClick={closeAdminModal}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 16 }}
        transition={{ duration: 0.3, ease: luxuryEase }}
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-none sm:rounded-3xl max-w-4xl w-full shadow-2xl border-0 sm:border border-[#D8C4B8]/40 overflow-hidden my-auto flex flex-col h-[100dvh] sm:h-auto sm:max-h-[92vh]"
      >
        {/* HEADER */}
        <div className="bg-[#320805] text-white px-4 py-3.5 sm:px-6 sm:py-5 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-[#83453B]/60 flex items-center justify-center text-[#E2B6A3] shrink-0">
              <ShieldCheck size={20} />
            </div>
            <div className="min-w-0">
              <span className="text-[9.5px] sm:text-[10px] tracking-[0.2em] uppercase text-[#E2B6A3] font-semibold block truncate">
                Live Cloud Control • Firebase Connected
              </span>
              <h3 className="text-sm sm:text-xl font-heading uppercase tracking-wide truncate">
                Owner Studio Portal
              </h3>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {user && (
              <button
                type="button"
                onClick={signOutOwner}
                className="inline-flex items-center gap-1.5 text-[11px] text-[#E2B6A3] hover:text-white bg-white/10 hover:bg-white/20 py-1.5 px-3 rounded-full transition-colors cursor-pointer"
              >
                <LogOut size={13} />
                <span className="hidden sm:inline">Sign Out</span>
              </button>
            )}
            <button
              type="button"
              onClick={closeAdminModal}
              className="text-white/70 hover:text-white p-1.5 rounded-full hover:bg-white/10 transition-colors cursor-pointer"
              aria-label="Close Owner Portal"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        {/* AUTH GATE */}
        {!authReady ? (
          <div className="p-12 text-center text-[#6F6864]">
            <Loader2 size={28} className="animate-spin mx-auto mb-3 text-[#83453B]" />
            <p className="text-xs uppercase tracking-widest">Connecting to Studio Cloud...</p>
          </div>
        ) : !user ? (
          <div className="p-8 sm:p-12 text-center max-w-md mx-auto">
            <div className="w-16 h-16 rounded-full bg-[#FAF7F5] border border-[#E5DDD7] text-[#83453B] flex items-center justify-center mx-auto mb-5">
              <Cloud size={28} />
            </div>
            <h4 className="text-xl font-heading text-[#260805] uppercase mb-2">
              Owner Sign-In
            </h4>
            <p className="text-xs text-[#6F6864] leading-relaxed mb-6">
              Sign in with your authorized Google account to update live service prices, add photos & videos to the gallery, and publish changes instantly to all visitors.
            </p>

            {authError && (
              <div className="mb-4 p-3 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs text-left">
                {authError}
              </div>
            )}

            <button
              type="button"
              disabled={isSigningIn}
              onClick={signInWithGoogle}
              className="w-full bg-[#260805] hover:bg-[#83453B] text-white py-3.5 px-6 rounded-xl text-xs font-semibold tracking-[0.18em] uppercase transition-colors cursor-pointer shadow-md flex items-center justify-center gap-3 disabled:opacity-60"
            >
              {isSigningIn ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  <span>Signing In...</span>
                </>
              ) : (
                <span>Continue with Google</span>
              )}
            </button>
          </div>
        ) : !isAdmin ? (
          <div className="p-7 sm:p-10 text-center max-w-lg mx-auto">
            <div className="w-14 h-14 rounded-full bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center mx-auto mb-4">
              <AlertCircle size={26} />
            </div>
            <h4 className="text-lg font-heading text-[#260805] uppercase mb-2">
              Owner Authorization Required
            </h4>
            <p className="text-xs text-[#6F6864] leading-relaxed mb-5">
              You are signed in as <strong className="text-[#260805]">{user.email}</strong>, which is not yet authorized to edit prices or upload media. Copy your User ID below and share it with the primary admin to unlock access.
            </p>

            <div className="bg-[#FAF8F5] border border-[#ECE4DF] rounded-xl p-3.5 mb-5 flex items-center justify-between gap-2 text-left">
              <div className="min-w-0">
                <span className="text-[10px] uppercase tracking-wider text-[#83453B] font-semibold block">
                  Your User ID (UID)
                </span>
                <code className="text-xs font-mono text-[#260805] break-all">{user.uid}</code>
              </div>
              <button
                type="button"
                onClick={copyUserUid}
                className="shrink-0 inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#260805] hover:bg-[#83453B] text-white text-[11px] font-semibold cursor-pointer"
              >
                {copiedUid ? <Check size={13} /> : <Copy size={13} />}
                <span>{copiedUid ? 'Copied' : 'Copy UID'}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={signOutOwner}
              className="text-xs text-[#83453B] font-semibold hover:underline cursor-pointer"
            >
              Sign out and switch Google account
            </button>
          </div>
        ) : (
          /* AUTHORIZED OWNER WORKSPACE */
          <div className="flex flex-col min-h-0 flex-1">
            {/* Signed-in Bar */}
            <div className="bg-[#FAF7F5] border-b border-[#ECE4DF] px-5 py-2 flex items-center justify-between text-xs shrink-0">
              <div className="flex items-center gap-2 text-emerald-800 font-medium truncate">
                <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                <span className="truncate">
                  Live Admin: <strong>{user.displayName || user.email}</strong>
                </span>
              </div>
              <span className="text-[10.5px] uppercase tracking-wider text-[#83453B] font-semibold shrink-0">
                Changes Sync Live
              </span>
            </div>

            {/* Tabs */}
            <div className="flex border-b border-[#ECE4DF] bg-white px-4 overflow-x-auto text-[11px] font-semibold tracking-[0.14em] uppercase shrink-0">
              {[
                { id: 'prices' as const, label: 'Service Prices', icon: Tag },
                { id: 'gallery' as const, label: 'Photos & Videos', icon: ImageIcon },
                { id: 'settings' as const, label: 'Upload Setup', icon: Settings },
                { id: 'owners' as const, label: 'Owner Access', icon: Users },
              ].map((t) => {
                const Icon = t.icon;
                const active = adminModalTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setAdminModalTab(t.id);
                      setStatusMessage(null);
                    }}
                    className={`flex items-center gap-2 py-3.5 px-4 border-b-2 whitespace-nowrap transition-colors cursor-pointer ${
                      active
                        ? 'border-[#83453B] text-[#83453B]'
                        : 'border-transparent text-[#6F6864] hover:text-black'
                    }`}
                  >
                    <Icon size={14} />
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Toast Notification */}
            {statusMessage && (
              <div
                className={`mx-5 mt-4 px-4 py-3 rounded-xl text-xs flex items-center justify-between gap-2 shrink-0 ${
                  statusMessage.type === 'success'
                    ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                    : 'bg-red-50 border border-red-200 text-red-700'
                }`}
              >
                <div className="flex items-center gap-2">
                  {statusMessage.type === 'success' ? <Check size={15} /> : <AlertCircle size={15} />}
                  <span className="font-medium">{statusMessage.text}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setStatusMessage(null)}
                  className="opacity-60 hover:opacity-100 cursor-pointer"
                >
                  <X size={14} />
                </button>
              </div>
            )}

            {/* TAB BODY */}
            <div ref={tabBodyRef} className="p-4 sm:p-6 overflow-y-auto flex-1">
              {/* =================================================
                  TAB 1: LIVE SERVICE PRICES MANAGER
                 ================================================= */}
              {adminModalTab === 'prices' && (
                <div className="space-y-4 sm:space-y-5">
                  {editingService ? (
                    /* Focused Dedicated Add / Edit Service Form */
                    <form
                      onSubmit={handleSaveService}
                      className="bg-[#FAF8F5] border border-[#E2D8D0] rounded-2xl p-4 sm:p-6 space-y-4"
                    >
                      <div className="flex items-center justify-between gap-2 border-b border-[#ECE4DF] pb-3">
                        <div className="flex items-center gap-2 min-w-0">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingService(null);
                              setIsCreatingService(false);
                              setStatusMessage(null);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-[#DCD5CD] text-[11px] font-semibold text-[#554D48] hover:text-black cursor-pointer shrink-0"
                          >
                            <ArrowLeft size={13} />
                            <span>Back</span>
                          </button>
                          <h4 className="font-heading text-xs sm:text-sm uppercase tracking-wider text-[#260805] truncate">
                            {isCreatingService ? 'Add New Service' : `Edit: ${editingService.name}`}
                          </h4>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        <div>
                          <label className="text-[10.5px] font-bold uppercase tracking-wider text-[#260805] block mb-1">
                            Service Name *
                          </label>
                          <input
                            type="text"
                            required
                            autoFocus={isCreatingService}
                            maxLength={160}
                            value={editingService.name}
                            onChange={(e) =>
                              setEditingService({ ...editingService, name: e.target.value })
                            }
                            placeholder="e.g. Global Hair Colour"
                            className="w-full px-3 py-2.5 bg-white border border-[#D5CEC8] rounded-xl text-xs focus:border-[#83453B] outline-none"
                          />
                        </div>

                        <div>
                          <label className="text-[10.5px] font-bold uppercase tracking-wider text-[#260805] block mb-1">
                            Price *
                          </label>
                          <input
                            type="text"
                            required
                            autoFocus={!isCreatingService}
                            maxLength={240}
                            value={editingService.price}
                            onChange={(e) =>
                              setEditingService({ ...editingService, price: e.target.value })
                            }
                            placeholder="e.g. ₹1,500 or Short: ₹3,500 | Long: ₹5,500"
                            className="w-full px-3 py-2.5 bg-white border border-[#D5CEC8] rounded-xl text-xs font-semibold text-[#83453B] focus:border-[#83453B] outline-none"
                          />
                        </div>

                        <div>
                          <label className="text-[10.5px] font-bold uppercase tracking-wider text-[#260805] block mb-1">
                            Section
                          </label>
                          <select
                            value={editingService.section}
                            onChange={(e) => {
                              const sec = e.target.value as ServiceSection;
                              setEditingService({
                                ...editingService,
                                section: sec,
                                sectionLabel: SECTION_LABELS[sec],
                              });
                            }}
                            className="w-full px-3 py-2.5 bg-white border border-[#D5CEC8] rounded-xl text-xs focus:border-[#83453B] outline-none"
                          >
                            <option value="skin">Skin & Facials</option>
                            <option value="female-hair">Female Haircare</option>
                            <option value="male-hair">Male Grooming</option>
                            <option value="hands-feet">Hands, Feet & Nails</option>
                          </select>
                        </div>

                        <div>
                          <label className="text-[10.5px] font-bold uppercase tracking-wider text-[#260805] block mb-1">
                            Sub-Category
                          </label>
                          <input
                            type="text"
                            required
                            maxLength={100}
                            value={editingService.subCategory}
                            onChange={(e) =>
                              setEditingService({ ...editingService, subCategory: e.target.value })
                            }
                            placeholder="e.g. Hair Colouring & Highlights"
                            className="w-full px-3 py-2.5 bg-white border border-[#D5CEC8] rounded-xl text-xs focus:border-[#83453B] outline-none"
                          />
                        </div>

                        <div>
                          <label className="text-[10.5px] font-bold uppercase tracking-wider text-[#260805] block mb-1">
                            Gender / Category
                          </label>
                          <select
                            value={editingService.gender}
                            onChange={(e) =>
                              setEditingService({
                                ...editingService,
                                gender: e.target.value as ServiceGender,
                              })
                            }
                            className="w-full px-3 py-2.5 bg-white border border-[#D5CEC8] rounded-xl text-xs focus:border-[#83453B] outline-none"
                          >
                            <option value="Women">Women</option>
                            <option value="Men">Men</option>
                            <option value="Unisex">Unisex</option>
                          </select>
                        </div>

                        <div>
                          <label className="text-[10.5px] font-bold uppercase tracking-wider text-[#260805] block mb-1">
                            Brand (Optional)
                          </label>
                          <input
                            type="text"
                            maxLength={120}
                            value={editingService.brand || ''}
                            onChange={(e) =>
                              setEditingService({ ...editingService, brand: e.target.value })
                            }
                            placeholder="e.g. L'Oréal, Schwarzkopf, Janssen"
                            className="w-full px-3 py-2.5 bg-white border border-[#D5CEC8] rounded-xl text-xs focus:border-[#83453B] outline-none"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="text-[10.5px] font-bold uppercase tracking-wider text-[#260805] block mb-1">
                          Description
                        </label>
                        <textarea
                          rows={2}
                          maxLength={600}
                          value={editingService.description}
                          onChange={(e) =>
                            setEditingService({ ...editingService, description: e.target.value })
                          }
                          placeholder="Short description of the service..."
                          className="w-full px-3 py-2.5 bg-white border border-[#D5CEC8] rounded-xl text-xs focus:border-[#83453B] outline-none resize-none"
                        />
                      </div>

                      <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2 pt-2">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingService(null);
                            setIsCreatingService(false);
                          }}
                          className="px-4 py-2.5 rounded-xl border border-[#D5CEC8] text-xs font-medium text-[#554D48] hover:bg-white cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={savingService}
                          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#83453B] hover:bg-[#6e362e] text-white text-xs font-semibold uppercase tracking-wider cursor-pointer disabled:opacity-50"
                        >
                          {savingService ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
                          <span>{isCreatingService ? 'Add Live Service' : 'Save Live Price'}</span>
                        </button>
                      </div>
                    </form>
                  ) : (
                    <>
                      {/* Search + Filter + Add Button */}
                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 sm:gap-3">
                        <div className="flex flex-col xs:flex-row flex-1 items-stretch sm:items-center gap-2">
                          <div className="relative flex-1">
                            <Search
                              size={14}
                              className="absolute left-3 top-1/2 -translate-y-1/2 text-[#9A8E85]"
                            />
                            <input
                              type="text"
                              value={priceSearch}
                              onChange={(e) => setPriceSearch(e.target.value)}
                              placeholder="Search service or price to edit..."
                              className="w-full pl-9 pr-3 py-2.5 border border-[#D5CEC8] rounded-xl text-xs focus:border-[#83453B] outline-none"
                            />
                          </div>
                          <select
                            value={priceSectionFilter}
                            onChange={(e) =>
                              setPriceSectionFilter(e.target.value as 'all' | ServiceSection)
                            }
                            className="px-3 py-2.5 border border-[#D5CEC8] rounded-xl text-xs bg-white focus:border-[#83453B] outline-none"
                          >
                            <option value="all">All Sections</option>
                            <option value="skin">Skin & Facials</option>
                            <option value="female-hair">Female Hair</option>
                            <option value="male-hair">Male Hair</option>
                            <option value="hands-feet">Hands & Feet</option>
                          </select>
                        </div>

                        <button
                          type="button"
                          onClick={startCreateService}
                          className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#260805] hover:bg-[#83453B] text-white text-xs font-semibold uppercase tracking-wider transition-colors cursor-pointer shrink-0"
                        >
                          <Plus size={14} />
                          <span>Add New Service</span>
                        </button>
                      </div>

                      {/* Service Rows */}
                      <div className="space-y-2.5">
                        {filteredAdminServices.length === 0 ? (
                          <div className="p-8 text-center rounded-2xl border border-dashed border-[#D5CEC8] text-xs text-[#7A726E]">
                            No services match your search.
                          </div>
                        ) : (
                          filteredAdminServices.map((svc) => {
                            const isDeleted = svc.visibility === 'deleted';
                            return (
                              <div
                                key={svc.id}
                                className={`p-3.5 rounded-xl border transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                                  isDeleted
                                    ? 'bg-neutral-50 border-dashed border-neutral-300 opacity-70'
                                    : 'bg-white border-[#ECE4DF] hover:border-[#83453B]/40'
                                }`}
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="font-heading text-xs sm:text-sm font-semibold text-[#260805]">
                                      {svc.name}
                                    </span>
                                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#FAF7F5] text-[#6F6864] border border-[#ECE4DF]">
                                      {svc.sectionLabel}
                                    </span>
                                    {svc.isFromCloud && !isDeleted && (
                                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-medium">
                                        Live Cloud
                                      </span>
                                    )}
                                    {isDeleted && (
                                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-red-50 text-red-600 font-medium">
                                        Hidden from Site
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-xs font-semibold text-[#83453B] mt-1 break-words">
                                    {svc.price}
                                  </p>
                                </div>

                                <div className="flex items-center gap-1.5 shrink-0">
                                  {isDeleted ? (
                                    <button
                                      type="button"
                                      onClick={() => handleRestoreService(svc)}
                                      className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white text-xs font-medium transition-colors cursor-pointer"
                                    >
                                      <RotateCcw size={13} />
                                      <span>Restore</span>
                                    </button>
                                  ) : (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => startEditService(svc)}
                                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#FAF7F5] hover:bg-[#260805] text-[#260805] hover:text-white border border-[#E5DDD7] text-xs font-medium transition-colors cursor-pointer"
                                      >
                                        <Pencil size={12} />
                                        <span>Edit Price</span>
                                      </button>

                                      {confirmDeleteServiceId === svc.id ? (
                                        <div className="flex items-center gap-1">
                                          <button
                                            type="button"
                                            onClick={() => handleDeleteService(svc)}
                                            className="px-2.5 py-2 rounded-lg bg-red-600 text-white text-[11px] font-semibold cursor-pointer"
                                          >
                                            Confirm
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => setConfirmDeleteServiceId(null)}
                                            className="px-2.5 py-2 rounded-lg bg-neutral-100 text-neutral-600 text-[11px] cursor-pointer"
                                          >
                                            Cancel
                                          </button>
                                        </div>
                                      ) : (
                                        <button
                                          type="button"
                                          onClick={() => setConfirmDeleteServiceId(svc.id)}
                                          className="p-2 rounded-lg text-red-500 hover:bg-red-50 cursor-pointer"
                                          title="Hide or delete service"
                                        >
                                          <Trash2 size={14} />
                                        </button>
                                      )}
                                    </>
                                  )}
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* =================================================
                  TAB 2: LIVE GALLERY PHOTOS & VIDEOS MANAGER
                 ================================================= */}
              {adminModalTab === 'gallery' && (
                <div className="space-y-6">
                  <form
                    onSubmit={handlePublishMedia}
                    className="bg-[#FAF8F5] border border-[#ECE4DF] rounded-2xl p-4 sm:p-5 space-y-4"
                  >
                    {editingMediaItem && (
                      <div className="flex flex-wrap items-center justify-between gap-2 bg-[#320805] text-white px-3.5 py-2.5 rounded-xl text-xs">
                        <div className="flex items-center gap-2 min-w-0">
                          <Pencil size={13} className="text-[#E2B6A3] shrink-0" />
                          <span className="truncate font-medium">
                            Editing: <strong>{editingMediaItem.title}</strong>
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={resetMediaForm}
                          className="px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-[11px] font-semibold cursor-pointer shrink-0"
                        >
                          Cancel Edit
                        </button>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#ECE4DF]">
                      <div className="flex items-center bg-white border border-[#DCD5CD] rounded-xl p-1 text-xs">
                        <button
                          type="button"
                          onClick={() => setMediaType('photo')}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold cursor-pointer transition-colors ${
                            mediaType === 'photo'
                              ? 'bg-[#260805] text-white'
                              : 'text-[#6F6864] hover:text-black'
                          }`}
                        >
                          <ImageIcon size={13} />
                          <span>{editingMediaItem ? 'Photo' : 'Add Photo'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setMediaType('video')}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold cursor-pointer transition-colors ${
                            mediaType === 'video'
                              ? 'bg-[#260805] text-white'
                              : 'text-[#6F6864] hover:text-black'
                          }`}
                        >
                          <Video size={13} />
                          <span>{editingMediaItem ? 'Video' : 'Add Video'}</span>
                        </button>
                      </div>

                      <div className="flex items-center bg-white border border-[#DCD5CD] rounded-xl p-1 text-[11px]">
                        <button
                          type="button"
                          onClick={() => setMediaSourceMode('file')}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                            mediaSourceMode === 'file'
                              ? 'bg-[#83453B] text-white'
                              : 'text-[#6F6864]'
                          }`}
                        >
                          <Upload size={12} />
                          <span>Upload File</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setMediaSourceMode('url')}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                            mediaSourceMode === 'url'
                              ? 'bg-[#83453B] text-white'
                              : 'text-[#6F6864]'
                          }`}
                        >
                          <Link2 size={12} />
                          <span>Paste Link</span>
                        </button>
                      </div>
                    </div>

                    {mediaSourceMode === 'file' ? (
                      <div>
                        {!cloudinaryReady ? (
                          <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div>
                              <strong className="block mb-0.5">
                                One-time Cloudinary Upload Preset needed for direct file uploads
                              </strong>
                              <span>
                                Add your free Cloudinary Unsigned Upload Preset in Upload Setup, or switch to "Paste Link" to publish an HTTPS photo/video link right now.
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => setAdminModalTab('settings')}
                              className="shrink-0 px-3.5 py-2 rounded-lg bg-amber-800 text-white text-[11px] font-semibold uppercase tracking-wider cursor-pointer"
                            >
                              Open Setup
                            </button>
                          </div>
                        ) : (
                          <div
                            onClick={() => fileInputRef.current?.click()}
                            className="border-2 border-dashed border-[#D5CEC8] hover:border-[#83453B] rounded-xl p-5 sm:p-6 text-center cursor-pointer bg-white transition-colors"
                          >
                            <input
                              ref={fileInputRef}
                              type="file"
                              accept={
                                mediaType === 'photo'
                                  ? 'image/*'
                                  : 'video/mp4,video/webm,video/quicktime'
                              }
                              onChange={handleSelectMediaFile}
                              className="hidden"
                            />
                            <Upload size={22} className="mx-auto mb-2 text-[#83453B]" />
                            <p className="text-xs font-semibold text-[#260805]">
                              {selectedFile
                                ? `Selected: ${selectedFile.name}`
                                : `Tap to pick a ${mediaType} from your phone or computer`}
                            </p>
                            <p className="text-[11px] text-[#7A726E] mt-1">
                              Uploads directly to Cloudinary ({mediaConfig.cloudinaryCloudName}) and publishes live via Firebase
                            </p>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        <div>
                          <label className="text-[10.5px] font-bold uppercase tracking-wider text-[#260805] block mb-1">
                            Public HTTPS {mediaType === 'photo' ? 'Image' : 'Video (.mp4)'} URL *
                          </label>
                          <input
                            type="url"
                            required
                            value={mediaUrlInput}
                            onChange={(e) => setMediaUrlInput(e.target.value)}
                            placeholder={
                              mediaType === 'photo'
                                ? 'https://res.cloudinary.com/...'
                                : 'https://res.cloudinary.com/.../video.mp4'
                            }
                            className="w-full px-3.5 py-2.5 bg-white border border-[#D5CEC8] rounded-xl text-xs focus:border-[#83453B] outline-none"
                          />
                        </div>
                        {mediaType === 'video' && (
                          <div>
                            <label className="text-[10.5px] font-bold uppercase tracking-wider text-[#260805] block mb-1">
                              Video Poster Thumbnail URL (Optional)
                            </label>
                            <input
                              type="url"
                              value={thumbnailUrlInput}
                              onChange={(e) => setThumbnailUrlInput(e.target.value)}
                              placeholder="https://res.cloudinary.com/.../poster.jpg"
                              className="w-full px-3.5 py-2.5 bg-white border border-[#D5CEC8] rounded-xl text-xs focus:border-[#83453B] outline-none"
                            />
                          </div>
                        )}
                      </div>
                    )}

                    {/* Live Preview + Crop Photo Controls */}
                    {((mediaSourceMode === 'file' && localPreviewUrl) ||
                      (mediaSourceMode === 'url' && mediaUrlInput.trim().startsWith('https://'))) && (
                      <div className="rounded-xl overflow-hidden bg-black border border-[#ECE4DF] relative">
                        <div className="max-h-56 flex items-center justify-center">
                          {mediaType === 'photo' ? (
                            <img
                              src={mediaSourceMode === 'file' ? localPreviewUrl || '' : mediaUrlInput.trim()}
                              alt="Preview"
                              className="w-full max-h-56 object-contain bg-black"
                            />
                          ) : (
                            <video
                              src={mediaSourceMode === 'file' ? localPreviewUrl || '' : mediaUrlInput.trim()}
                              controls
                              className="w-full max-h-56 object-contain"
                            />
                          )}
                        </div>

                        {mediaType === 'photo' && (
                          <div className="bg-[#1c1311] px-3 py-2 flex flex-wrap items-center justify-between gap-2 border-t border-white/10">
                            <span className="text-[11px] text-white/75 flex items-center gap-1.5">
                              {wasCropped ? (
                                <>
                                  <Check size={13} className="text-emerald-400" />
                                  <span className="text-emerald-300 font-medium">Cropped & Ready</span>
                                </>
                              ) : (
                                <span>Adjust framing before publishing</span>
                              )}
                            </span>
                            <button
                              type="button"
                              onClick={openCropperForCurrentPhoto}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#83453B] hover:bg-[#9b5448] text-white text-[11px] font-semibold uppercase tracking-wider transition-colors cursor-pointer"
                            >
                              <Crop size={13} />
                              <span>Crop / Edit Photo</span>
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="text-[10.5px] font-bold uppercase tracking-wider text-[#260805] block mb-1">
                          Title *
                        </label>
                        <input
                          type="text"
                          required
                          maxLength={160}
                          value={mediaTitle}
                          onChange={(e) => setMediaTitle(e.target.value)}
                          placeholder="e.g. Caramel Balayage Makeover"
                          className="w-full px-3 py-2.5 bg-white border border-[#D5CEC8] rounded-xl text-xs focus:border-[#83453B] outline-none"
                        />
                      </div>
                      <div>
                        <label className="text-[10.5px] font-bold uppercase tracking-wider text-[#260805] block mb-1">
                          Badge / Branch Tag (Optional)
                        </label>
                        <input
                          type="text"
                          maxLength={80}
                          value={mediaTag}
                          onChange={(e) => setMediaTag(e.target.value)}
                          placeholder="e.g. Lake Town · Bridal Glam"
                          className="w-full px-3 py-2.5 bg-white border border-[#D5CEC8] rounded-xl text-xs focus:border-[#83453B] outline-none"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="text-[10.5px] font-bold uppercase tracking-wider text-[#260805] block mb-1">
                          Stylist / Author
                        </label>
                        <input
                          type="text"
                          maxLength={100}
                          value={mediaAuthor}
                          onChange={(e) => setMediaAuthor(e.target.value)}
                          placeholder="e.g. Philoman Lepcha"
                          className="w-full px-3 py-2.5 bg-white border border-[#D5CEC8] rounded-xl text-xs focus:border-[#83453B] outline-none"
                        />
                      </div>
                      <div>
                        <label className="text-[10.5px] font-bold uppercase tracking-wider text-[#260805] block mb-1">
                          Short Note (Optional)
                        </label>
                        <input
                          type="text"
                          maxLength={600}
                          value={mediaDesc}
                          onChange={(e) => setMediaDesc(e.target.value)}
                          placeholder="Brief styling details..."
                          className="w-full px-3 py-2.5 bg-white border border-[#D5CEC8] rounded-xl text-xs focus:border-[#83453B] outline-none"
                        />
                      </div>
                    </div>

                    <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-2">
                      {editingMediaItem && (
                        <button
                          type="button"
                          onClick={resetMediaForm}
                          className="px-4 py-3 rounded-xl border border-[#D5CEC8] bg-white text-[#554D48] text-xs font-semibold uppercase tracking-wider cursor-pointer"
                        >
                          Cancel
                        </button>
                      )}
                      <button
                        type="submit"
                        disabled={publishingMedia || (mediaSourceMode === 'file' && !cloudinaryReady)}
                        className="flex-1 py-3 rounded-xl bg-[#83453B] hover:bg-[#6e362e] text-white text-xs font-semibold uppercase tracking-[0.16em] transition-colors cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2"
                      >
                        {publishingMedia ? (
                          <>
                            <Loader2 size={15} className="animate-spin" />
                            <span>{editingMediaItem ? 'Saving Changes...' : 'Publishing Live...'}</span>
                          </>
                        ) : editingMediaItem ? (
                          <>
                            <Check size={15} />
                            <span>Save Gallery Changes</span>
                          </>
                        ) : (
                          <>
                            <Plus size={15} />
                            <span>Publish Live to Website Gallery</span>
                          </>
                        )}
                      </button>
                    </div>
                  </form>

                  {/* Live Cloud Gallery Items */}
                  <div>
                    <h4 className="font-heading text-xs uppercase tracking-wider text-[#260805] mb-3">
                      Published Cloud Gallery Items ({cloudGalleryList.length})
                    </h4>
                    {cloudGalleryList.length === 0 ? (
                      <div className="p-8 text-center rounded-2xl border border-dashed border-[#D5CEC8] text-xs text-[#7A726E]">
                        No cloud gallery items uploaded yet. Publish a photo or video above to display it live to all visitors.
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {cloudGalleryList.map((item) => (
                          <div
                            key={item.id}
                            className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-xl border bg-white ${
                              editingMediaItem?.id === item.id
                                ? 'border-[#83453B] ring-1 ring-[#83453B]/20'
                                : 'border-[#ECE4DF]'
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0 flex-1">
                              <div className="w-14 h-14 rounded-lg overflow-hidden bg-neutral-900 shrink-0 relative">
                                {item.type === 'video' ? (
                                  <div className="w-full h-full flex items-center justify-center text-[#E2B6A3] bg-[#250C08]">
                                    <Video size={18} />
                                  </div>
                                ) : (
                                  <img
                                    src={item.mediaUrl}
                                    alt={item.title}
                                    className="w-full h-full object-cover"
                                  />
                                )}
                              </div>

                              <div className="flex-1 min-w-0">
                                <p className="text-xs font-semibold text-[#260805] truncate">
                                  {item.title}
                                </p>
                                <p className="text-[11px] text-[#7A726E] truncate">
                                  {item.type.toUpperCase()} · {item.tag || 'Studio Showcase'} · {item.uploadedAt}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                              <button
                                type="button"
                                onClick={() => startEditMedia(item)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#FAF7F5] hover:bg-[#260805] text-[#260805] hover:text-white border border-[#E5DDD7] text-xs font-medium transition-colors cursor-pointer"
                              >
                                <Pencil size={12} />
                                <span>Edit</span>
                              </button>

                              {confirmDeleteMediaId === item.id ? (
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteMedia(item.id)}
                                    className="px-2.5 py-1.5 rounded-lg bg-red-600 text-white text-[11px] font-semibold cursor-pointer"
                                  >
                                    Confirm
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteMediaId(null)}
                                    className="px-2.5 py-1.5 rounded-lg bg-neutral-100 text-neutral-600 text-[11px] cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteMediaId(item.id)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-50 hover:bg-red-600 text-red-600 hover:text-white text-xs font-medium transition-colors cursor-pointer"
                                >
                                  <Trash2 size={13} />
                                  <span>Delete</span>
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* =================================================
                  TAB 3: CLOUDINARY DIRECT UPLOAD SETTINGS
                 ================================================= */}
              {adminModalTab === 'settings' && (
                <div className="space-y-5 max-w-xl">
                  <form
                    onSubmit={handleSaveSettings}
                    className="bg-[#FAF8F5] border border-[#ECE4DF] rounded-2xl p-5 space-y-4"
                  >
                    <div>
                      <h4 className="font-heading text-sm uppercase tracking-wider text-[#260805]">
                        Direct Phone/PC Photo & Video Upload (Cloudinary)
                      </h4>
                      <p className="text-xs text-[#6F6864] mt-1">
                        Save your Cloudinary Cloud Name and an Unsigned Upload Preset once so the salon owner can pick photos and videos straight from their phone gallery.
                      </p>
                    </div>

                    <div>
                      <label className="text-[10.5px] font-bold uppercase tracking-wider text-[#260805] block mb-1">
                        Cloudinary Cloud Name
                      </label>
                      <input
                        type="text"
                        maxLength={100}
                        value={cloudNameInput}
                        onChange={(e) => setCloudNameInput(e.target.value)}
                        placeholder="e.g. kbiolcw6"
                        className="w-full px-3.5 py-2.5 bg-white border border-[#D5CEC8] rounded-xl text-xs font-mono focus:border-[#83453B] outline-none"
                      />
                    </div>

                    <div>
                      <label className="text-[10.5px] font-bold uppercase tracking-wider text-[#260805] block mb-1">
                        Unsigned Upload Preset Name
                      </label>
                      <input
                        type="text"
                        maxLength={120}
                        value={uploadPresetInput}
                        onChange={(e) => setUploadPresetInput(e.target.value)}
                        placeholder="e.g. philo_unsigned_uploads"
                        className="w-full px-3.5 py-2.5 bg-white border border-[#D5CEC8] rounded-xl text-xs font-mono focus:border-[#83453B] outline-none"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={savingSettings}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#260805] hover:bg-[#83453B] text-white text-xs font-semibold uppercase tracking-wider cursor-pointer disabled:opacity-50"
                    >
                      {savingSettings ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
                      <span>Save Upload Settings</span>
                    </button>
                  </form>

                  <div className="bg-white border border-[#ECE4DF] rounded-2xl p-5 text-xs text-[#554D48] space-y-2 leading-relaxed">
                    <h5 className="font-heading text-xs uppercase tracking-wider text-[#260805]">
                      How to Create an Unsigned Upload Preset (1 Minute)
                    </h5>
                    <ol className="list-decimal pl-5 space-y-1.5">
                      <li>Sign in to your Cloudinary dashboard (cloud name <code className="bg-neutral-100 px-1 rounded">kbiolcw6</code> or your client's account).</li>
                      <li>Open <strong>Settings → Upload → Upload presets → Add upload preset</strong>.</li>
                      <li>Set <strong>Signing Mode</strong> to <strong>Unsigned</strong>, give it a name (e.g. <code className="bg-neutral-100 px-1 rounded">philo_uploads</code>), and click <strong>Save</strong>.</li>
                      <li>Paste that preset name above and click <strong>Save Upload Settings</strong>.</li>
                    </ol>
                  </div>
                </div>
              )}

              {/* =================================================
                  TAB 4: AUTHORIZED OWNERS & DEPLOYMENT CHECKLIST
                 ================================================= */}
              {adminModalTab === 'owners' && (
                <div className="space-y-6">
                  <form
                    onSubmit={handleAddAdmin}
                    className="bg-[#FAF8F5] border border-[#ECE4DF] rounded-2xl p-5 space-y-4"
                  >
                    <div>
                      <h4 className="font-heading text-sm uppercase tracking-wider text-[#260805]">
                        Authorize Salon Owner or Staff Account
                      </h4>
                      <p className="text-xs text-[#6F6864] mt-1">
                        Ask the salon owner to open this Owner Portal, sign in with Google, and send you their <strong>User ID (UID)</strong>. Paste it below to grant them permanent live editing rights.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="sm:col-span-1">
                        <label className="text-[10.5px] font-bold uppercase tracking-wider text-[#260805] block mb-1">
                          Owner Name / Label *
                        </label>
                        <input
                          type="text"
                          required
                          maxLength={100}
                          value={newAdminLabel}
                          onChange={(e) => setNewAdminLabel(e.target.value)}
                          placeholder="e.g. Philoman Lepcha"
                          className="w-full px-3 py-2 bg-white border border-[#D5CEC8] rounded-xl text-xs focus:border-[#83453B] outline-none"
                        />
                      </div>

                      <div className="sm:col-span-1">
                        <label className="text-[10.5px] font-bold uppercase tracking-wider text-[#260805] block mb-1">
                          Google User ID (UID) *
                        </label>
                        <input
                          type="text"
                          required
                          maxLength={128}
                          value={newAdminUid}
                          onChange={(e) => setNewAdminUid(e.target.value)}
                          placeholder="Paste exact UID"
                          className="w-full px-3 py-2 bg-white border border-[#D5CEC8] rounded-xl text-xs font-mono focus:border-[#83453B] outline-none"
                        />
                      </div>

                      <div className="sm:col-span-1">
                        <label className="text-[10.5px] font-bold uppercase tracking-wider text-[#260805] block mb-1">
                          Role
                        </label>
                        <select
                          value={newAdminRole}
                          onChange={(e) => setNewAdminRole(e.target.value as 'owner' | 'staff')}
                          className="w-full px-3 py-2 bg-white border border-[#D5CEC8] rounded-xl text-xs bg-white focus:border-[#83453B] outline-none"
                        >
                          <option value="owner">Owner</option>
                          <option value="staff">Staff Manager</option>
                        </select>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={savingAdmin}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#83453B] hover:bg-[#6e362e] text-white text-xs font-semibold uppercase tracking-wider cursor-pointer disabled:opacity-50"
                    >
                      {savingAdmin ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
                      <span>Grant Live Edit Access</span>
                    </button>
                  </form>

                  {/* Current Authorized Accounts */}
                  <div>
                    <h4 className="font-heading text-xs uppercase tracking-wider text-[#260805] mb-3">
                      Authorized Studio Accounts ({adminsList.length + 1})
                    </h4>
                    <div className="space-y-2">
                      <div className="p-3 rounded-xl border border-emerald-200 bg-emerald-50/50 flex items-center justify-between text-xs">
                        <div>
                          <span className="font-semibold text-[#260805]">Primary Project Owner</span>
                          <span className="block text-[11px] text-[#6F6864]">
                            Bootstrapped Administrator (Always Authorized)
                          </span>
                        </div>
                        <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-semibold uppercase">
                          Primary
                        </span>
                      </div>

                      {loadingAdmins ? (
                        <p className="text-xs text-[#6F6864] py-3">Loading authorized accounts...</p>
                      ) : (
                        adminsList.map((adm) => (
                          <div
                            key={adm.uid}
                            className="p-3 rounded-xl border border-[#ECE4DF] bg-white flex items-center justify-between gap-3 text-xs"
                          >
                            <div className="min-w-0">
                              <span className="font-semibold text-[#260805]">{adm.label}</span>
                              <span className="ml-2 text-[10px] uppercase px-2 py-0.5 rounded-full bg-[#FAF7F5] border border-[#ECE4DF] text-[#83453B]">
                                {adm.role}
                              </span>
                              <code className="block text-[10.5px] text-[#7A726E] font-mono truncate mt-0.5">
                                {adm.uid}
                              </code>
                            </div>

                            {confirmRemoveAdminUid === adm.uid ? (
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => handleRemoveAdmin(adm.uid)}
                                  className="px-2.5 py-1 rounded-lg bg-red-600 text-white text-[11px] font-semibold cursor-pointer"
                                >
                                  Revoke
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmRemoveAdminUid(null)}
                                  className="px-2 py-1 rounded-lg bg-neutral-100 text-neutral-600 text-[11px] cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmRemoveAdminUid(adm.uid)}
                                className="text-red-500 hover:text-red-700 text-xs font-medium cursor-pointer shrink-0"
                              >
                                Revoke
                              </button>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  </div>

                  {/* Export & Hosting Delivery Reminder */}
                  <div className="bg-white border border-[#ECE4DF] rounded-2xl p-4 text-xs text-[#554D48] space-y-1.5 leading-relaxed">
                    <h5 className="font-heading text-xs uppercase tracking-wider text-[#260805]">
                      When Uploading Exported Files to Client Hosting
                    </h5>
                    <p>
                      Before handing over the live domain (e.g. <code className="bg-neutral-100 px-1 rounded">philosalon.in</code>), open Firebase Console for project <code className="bg-neutral-100 px-1 rounded">{FIREBASE_PROJECT_ID}</code> → <strong>Authentication → Settings → Authorized domains</strong> and add the client's domain so Google Sign-In works seamlessly on their live website.
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </motion.div>
    </div>

    {cropperSource && (
      <ImageCropperModal
        imageSrc={cropperSource.src}
        fileName={cropperSource.fileName}
        onCancel={() => setCropperSource(null)}
        onApply={handleApplyCroppedPhoto}
      />
    )}
    </>
  );
}

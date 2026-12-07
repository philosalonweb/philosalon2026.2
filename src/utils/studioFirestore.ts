/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  limit,
  serverTimestamp,
  Timestamp,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import {
  db,
  BOOTSTRAPPED_OWNER_EMAIL,
  OperationType,
  handleFirestoreError,
} from '../firebase.ts';
import type { CustomMediaItem } from './galleryStorage.ts';

// Blueprint-synchronized validation constants
export const VALIDATION = {
  ID_REGEX: /^[a-zA-Z0-9_-]+$/,
  HTTPS_REGEX: /^https:\/\/.*$/,
  SLUG_REGEX: /^[a-zA-Z0-9_-]*$/,
  SERVICE_ID_MAX: 64,
  SERVICE_NAME_MAX: 160,
  SECTION_LABEL_MAX: 80,
  SUBCATEGORY_MAX: 100,
  PRICE_MAX: 240,
  BRAND_MAX: 120,
  DESCRIPTION_MAX: 600,
  GALLERY_TITLE_MAX: 160,
  GALLERY_CATEGORY_MAX: 80,
  URL_MAX: 2048,
  UPLOADED_AT_MAX: 40,
  AUTHOR_MAX: 100,
  TAG_MAX: 80,
  CLOUD_NAME_MAX: 100,
  UPLOAD_PRESET_MAX: 120,
  ADMIN_LABEL_MAX: 100,
  UID_MAX: 128,
} as const;

export type ServiceSection = 'skin' | 'female-hair' | 'male-hair' | 'hands-feet';
export type ServiceGender = 'Women' | 'Men' | 'Unisex';
export type ServiceVisibility = 'public' | 'draft' | 'deleted';

export interface LiveServiceItem {
  id: string;
  name: string;
  section: ServiceSection;
  sectionLabel: string;
  subCategory: string;
  gender: ServiceGender;
  price: string;
  brand?: string;
  description: string;
  visibility?: ServiceVisibility;
  isFromCloud?: boolean;
}

export interface StudioMediaConfig {
  id: string;
  cloudinaryCloudName: string;
  cloudinaryUploadPreset: string;
  existsInDb: boolean;
}

export interface AuthorizedAdmin {
  uid: string;
  label: string;
  role: 'owner' | 'staff';
  addedBy: string;
}

export const SECTION_LABELS: Record<ServiceSection, string> = {
  skin: 'Skin & Facials',
  'female-hair': 'Female Haircare',
  'male-hair': 'Male Grooming',
  'hands-feet': 'Hands, Feet & Nails',
};

function sanitizeId(raw: string, maxLen: number): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, maxLen);
  return cleaned || `item_${Date.now()}`;
}

function clamp(str: string | undefined, maxLen: number): string {
  return (str || '').trim().slice(0, maxLen);
}

// =========================================================================
// 1. ADMIN AUTHORIZATION CHECKS
// =========================================================================
export async function checkUserIsAdmin(user: User | null): Promise<boolean> {
  if (!user || !user.emailVerified) return false;
  if (user.email?.toLowerCase() === BOOTSTRAPPED_OWNER_EMAIL.toLowerCase()) {
    return true;
  }

  const path = `admins/${user.uid}`;
  try {
    const snap = await getDoc(doc(db, 'admins', user.uid));
    return snap.exists();
  } catch (error) {
    console.warn('Admin check warning:', error);
    return false;
  }
}

export async function fetchAuthorizedAdmins(): Promise<AuthorizedAdmin[]> {
  const path = 'admins';
  try {
    const q = query(collection(db, path), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        uid: String(data.uid || d.id),
        label: String(data.label || 'Studio Owner'),
        role: data.role === 'staff' ? 'staff' : 'owner',
        addedBy: String(data.addedBy || ''),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function addAuthorizedAdmin(
  targetUid: string,
  label: string,
  role: 'owner' | 'staff',
  addedByUid: string
): Promise<void> {
  const cleanUid = targetUid.trim();
  if (!VALIDATION.ID_REGEX.test(cleanUid) || cleanUid.length > VALIDATION.UID_MAX) {
    throw new Error('Invalid User ID format. Ask the owner to copy their exact UID from the login screen.');
  }
  const cleanLabel = clamp(label, VALIDATION.ADMIN_LABEL_MAX);
  if (!cleanLabel) {
    throw new Error('Please enter a name or role label for this owner/staff account.');
  }

  const path = `admins/${cleanUid}`;
  try {
    await setDoc(doc(db, 'admins', cleanUid), {
      uid: cleanUid,
      label: cleanLabel,
      role,
      addedBy: addedByUid,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function removeAuthorizedAdmin(targetUid: string): Promise<void> {
  const cleanUid = targetUid.trim();
  const path = `admins/${cleanUid}`;
  try {
    await deleteDoc(doc(db, 'admins', cleanUid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// =========================================================================
// 2. LIVE SERVICES & PRICING CRUD
// =========================================================================
export async function fetchFirestoreServices(isAdmin: boolean): Promise<LiveServiceItem[]> {
  const path = 'services';
  try {
    const q = isAdmin
      ? query(collection(db, path), limit(200))
      : query(collection(db, path), where('visibility', '==', 'public'), limit(200));

    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      const section: ServiceSection =
        data.section === 'skin' ||
        data.section === 'female-hair' ||
        data.section === 'male-hair' ||
        data.section === 'hands-feet'
          ? data.section
          : 'female-hair';
      const gender: ServiceGender =
        data.gender === 'Women' || data.gender === 'Men' || data.gender === 'Unisex'
          ? data.gender
          : 'Unisex';
      const visibility: ServiceVisibility =
        data.visibility === 'draft' || data.visibility === 'deleted' ? data.visibility : 'public';

      return {
        id: String(data.id || d.id),
        name: String(data.name || ''),
        section,
        sectionLabel: String(data.sectionLabel || SECTION_LABELS[section]),
        subCategory: String(data.subCategory || 'General Services'),
        gender,
        price: String(data.price || ''),
        brand: data.brand ? String(data.brand) : undefined,
        description: String(data.description || ''),
        visibility,
        isFromCloud: true,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveServiceToFirestore(
  service: Omit<LiveServiceItem, 'isFromCloud'>,
  uid: string,
  existsInDb: boolean
): Promise<LiveServiceItem> {
  const cleanId = sanitizeId(service.id, VALIDATION.SERVICE_ID_MAX);
  const name = clamp(service.name, VALIDATION.SERVICE_NAME_MAX);
  const section = service.section;
  const sectionLabel = clamp(
    service.sectionLabel || SECTION_LABELS[section],
    VALIDATION.SECTION_LABEL_MAX
  );
  const subCategory = clamp(service.subCategory || 'Signature Services', VALIDATION.SUBCATEGORY_MAX);
  const gender = service.gender;
  const price = clamp(service.price, VALIDATION.PRICE_MAX);
  const brand = clamp(service.brand, VALIDATION.BRAND_MAX);
  const description = clamp(service.description, VALIDATION.DESCRIPTION_MAX);
  const visibility: ServiceVisibility = service.visibility || 'public';

  if (!name) throw new Error('Service name is required.');
  if (!price) throw new Error('Service price is required.');

  const path = `services/${cleanId}`;
  const docRef = doc(db, 'services', cleanId);
  let docExists = existsInDb;
  try {
    const existingSnap = await getDoc(docRef);
    docExists = existingSnap.exists();

    if (docExists) {
      await updateDoc(docRef, {
        name,
        section,
        sectionLabel,
        subCategory,
        gender,
        price,
        brand,
        description,
        visibility,
        updatedBy: uid,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(docRef, {
        id: cleanId,
        name,
        section,
        sectionLabel,
        subCategory,
        gender,
        price,
        brand,
        description,
        visibility,
        createdBy: uid,
        updatedBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return {
      id: cleanId,
      name,
      section,
      sectionLabel,
      subCategory,
      gender,
      price,
      brand: brand || undefined,
      description,
      visibility,
      isFromCloud: true,
    };
  } catch (error) {
    handleFirestoreError(error, docExists ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteServiceFromFirestore(
  service: LiveServiceItem,
  uid: string,
  isDefaultService: boolean,
  existsInDb: boolean
): Promise<void> {
  const cleanId = sanitizeId(service.id, VALIDATION.SERVICE_ID_MAX);
  const path = `services/${cleanId}`;

  if (isDefaultService) {
    // Soft-delete default service so it stays hidden for all visitors
    await saveServiceToFirestore(
      { ...service, id: cleanId, visibility: 'deleted' },
      uid,
      existsInDb
    );
    return;
  }

  try {
    await deleteDoc(doc(db, 'services', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// =========================================================================
// 3. LIVE GALLERY PHOTOS & VIDEOS CRUD
// =========================================================================
export async function fetchFirestoreGalleryItems(isAdmin: boolean): Promise<CustomMediaItem[]> {
  const path = 'galleryItems';
  try {
    const q = isAdmin
      ? query(collection(db, path), limit(100))
      : query(collection(db, path), where('visibility', '==', 'public'), limit(100));

    const snap = await getDocs(q);
    const items = snap.docs.map((d) => {
      const data = d.data();
      const createdAtMs =
        data.createdAt instanceof Timestamp ? data.createdAt.toMillis() : 0;
      const item: CustomMediaItem & { _sortMs?: number; visibility?: string } = {
        id: String(data.id || d.id),
        type: data.type === 'video' ? 'video' : 'photo',
        title: String(data.title || 'Studio Look'),
        category: data.category ? String(data.category) : 'Studio Showcase',
        description: String(data.description || ''),
        mediaUrl: String(data.mediaUrl || ''),
        fallbackUrl: data.thumbnailUrl ? String(data.thumbnailUrl) : String(data.mediaUrl || ''),
        thumbnailUrl: data.thumbnailUrl ? String(data.thumbnailUrl) : undefined,
        uploadedAt: String(data.uploadedAt || 'Studio Upload'),
        author: data.author ? String(data.author) : undefined,
        tag: data.tag ? String(data.tag) : undefined,
        visibility: data.visibility === 'draft' ? 'draft' : 'public',
        _sortMs: createdAtMs,
      };
      return item;
    });

    items.sort((a, b) => (b._sortMs || 0) - (a._sortMs || 0));
    return items.map(({ _sortMs: _unused, ...rest }) => rest);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveGalleryItemToFirestore(
  item: {
    id?: string;
    type: 'photo' | 'video';
    title: string;
    category?: string;
    description?: string;
    mediaUrl: string;
    thumbnailUrl?: string;
    uploadedAt?: string;
    author?: string;
    tag?: string;
    visibility?: 'public' | 'draft';
  },
  uid: string,
  existsInDb = false
): Promise<CustomMediaItem> {
  const cleanId = sanitizeId(
    item.id || `gallery_${Date.now()}`,
    VALIDATION.SERVICE_ID_MAX
  );
  const title = clamp(item.title, VALIDATION.GALLERY_TITLE_MAX);
  const category = clamp(item.category || 'Studio Showcase', VALIDATION.GALLERY_CATEGORY_MAX);
  const description = clamp(item.description || '', VALIDATION.DESCRIPTION_MAX);
  const mediaUrl = clamp(item.mediaUrl, VALIDATION.URL_MAX);
  const thumbnailUrl = clamp(item.thumbnailUrl || '', VALIDATION.URL_MAX);
  const uploadedAt = clamp(
    item.uploadedAt ||
      new Date().toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      }),
    VALIDATION.UPLOADED_AT_MAX
  );
  const author = clamp(item.author || 'PHILO Studio', VALIDATION.AUTHOR_MAX);
  const tag = clamp(
    item.tag || (item.type === 'video' ? 'Studio Reel' : 'Client Makeover'),
    VALIDATION.TAG_MAX
  );
  const visibility: 'public' | 'draft' = item.visibility === 'draft' ? 'draft' : 'public';

  if (!title) throw new Error('Please enter a title.');
  if (!VALIDATION.HTTPS_REGEX.test(mediaUrl) || mediaUrl.length < 10) {
    throw new Error(
      'Media URL must be a valid public HTTPS link (upload via Cloudinary or paste an https:// photo/video link).'
    );
  }
  if (thumbnailUrl && !VALIDATION.HTTPS_REGEX.test(thumbnailUrl)) {
    throw new Error('Thumbnail URL must start with https://');
  }

  const path = `galleryItems/${cleanId}`;
  const docRef = doc(db, 'galleryItems', cleanId);
  let docExists = existsInDb;
  try {
    const existingSnap = await getDoc(docRef);
    docExists = existingSnap.exists();

    if (docExists) {
      await updateDoc(docRef, {
        type: item.type,
        title,
        category,
        description,
        mediaUrl,
        thumbnailUrl,
        uploadedAt,
        author,
        tag,
        visibility,
        updatedBy: uid,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(docRef, {
        id: cleanId,
        type: item.type,
        title,
        category,
        description,
        mediaUrl,
        thumbnailUrl,
        uploadedAt,
        author,
        tag,
        visibility,
        createdBy: uid,
        updatedBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    return {
      id: cleanId,
      type: item.type,
      title,
      category,
      description,
      mediaUrl,
      fallbackUrl: thumbnailUrl || mediaUrl,
      thumbnailUrl: thumbnailUrl || undefined,
      uploadedAt,
      author,
      tag,
    };
  } catch (error) {
    handleFirestoreError(error, docExists ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteGalleryItemFromFirestore(id: string): Promise<void> {
  const cleanId = sanitizeId(id, VALIDATION.SERVICE_ID_MAX);
  const path = `galleryItems/${cleanId}`;
  try {
    await deleteDoc(doc(db, 'galleryItems', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// =========================================================================
// 4. ADMIN-ONLY STUDIO SETTINGS (CLOUDINARY DIRECT UPLOAD CONFIG)
// =========================================================================
export const DEFAULT_CLOUDINARY_CLOUD_NAME = 'kbiolcw6';

export async function fetchStudioMediaConfig(): Promise<StudioMediaConfig> {
  const path = 'studioSettings/mediaConfig';
  try {
    const snap = await getDoc(doc(db, 'studioSettings', 'mediaConfig'));
    if (snap.exists()) {
      const data = snap.data();
      return {
        id: 'mediaConfig',
        cloudinaryCloudName: String(data.cloudinaryCloudName || DEFAULT_CLOUDINARY_CLOUD_NAME),
        cloudinaryUploadPreset: String(data.cloudinaryUploadPreset || ''),
        existsInDb: true,
      };
    }
    return {
      id: 'mediaConfig',
      cloudinaryCloudName: DEFAULT_CLOUDINARY_CLOUD_NAME,
      cloudinaryUploadPreset: '',
      existsInDb: false,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveStudioMediaConfig(
  cloudName: string,
  uploadPreset: string,
  uid: string,
  existsInDb: boolean
): Promise<StudioMediaConfig> {
  const cleanCloud = clamp(cloudName, VALIDATION.CLOUD_NAME_MAX);
  const cleanPreset = clamp(uploadPreset, VALIDATION.UPLOAD_PRESET_MAX);

  if (!VALIDATION.SLUG_REGEX.test(cleanCloud)) {
    throw new Error('Cloudinary Cloud Name may only contain letters, numbers, dashes, or underscores.');
  }
  if (!VALIDATION.SLUG_REGEX.test(cleanPreset)) {
    throw new Error('Cloudinary Upload Preset may only contain letters, numbers, dashes, or underscores.');
  }

  const path = 'studioSettings/mediaConfig';
  const docRef = doc(db, 'studioSettings', 'mediaConfig');
  let docExists = existsInDb;
  try {
    const existingSnap = await getDoc(docRef);
    docExists = existingSnap.exists();

    if (docExists) {
      await updateDoc(docRef, {
        cloudinaryCloudName: cleanCloud,
        cloudinaryUploadPreset: cleanPreset,
        updatedBy: uid,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(docRef, {
        id: 'mediaConfig',
        cloudinaryCloudName: cleanCloud,
        cloudinaryUploadPreset: cleanPreset,
        updatedBy: uid,
        updatedAt: serverTimestamp(),
      });
    }
    return {
      id: 'mediaConfig',
      cloudinaryCloudName: cleanCloud,
      cloudinaryUploadPreset: cleanPreset,
      existsInDb: true,
    };
  } catch (error) {
    handleFirestoreError(error, docExists ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

// =========================================================================
// 5. DIRECT CLOUDINARY UNSIGNED FILE UPLOAD (PHOTOS & VIDEOS)
// =========================================================================
export async function uploadFileToCloudinary(
  file: File,
  cloudName: string,
  uploadPreset: string,
  mediaType: 'photo' | 'video'
): Promise<{ secureUrl: string; thumbnailUrl?: string }> {
  const cleanCloud = cloudName.trim();
  const cleanPreset = uploadPreset.trim();
  if (!cleanCloud || !cleanPreset) {
    throw new Error(
      'Cloudinary Cloud Name and Unsigned Upload Preset are required for direct file uploads. Configure them in the Settings tab or paste an https:// link.'
    );
  }

  const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(cleanCloud)}/${
    mediaType === 'video' ? 'video' : 'image'
  }/upload`;

  const formData = new FormData();
  formData.append('file', file);
  formData.append('upload_preset', cleanPreset);

  const response = await fetch(endpoint, {
    method: 'POST',
    body: formData,
  });

  if (!response.ok) {
    let errDetail = 'Cloudinary upload failed. Verify your Cloud Name and Unsigned Upload Preset.';
    try {
      const json = await response.json();
      if (json?.error?.message) {
        errDetail = json.error.message;
      }
    } catch {
      // ignore parse failure
    }
    throw new Error(errDetail);
  }

  const data = await response.json();
  const secureUrl = String(data.secure_url || '');
  if (!secureUrl.startsWith('https://')) {
    throw new Error('Unexpected response from Cloudinary upload.');
  }

  // Generate automatic video poster thumbnail from Cloudinary URL
  const thumbnailUrl =
    mediaType === 'video'
      ? secureUrl.replace(/\.[a-z0-9]+$/i, '.jpg')
      : secureUrl;

  return { secureUrl, thumbnailUrl };
}

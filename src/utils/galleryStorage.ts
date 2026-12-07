/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface CustomMediaItem {
  id: string;
  type: 'photo' | 'video';
  title: string;
  category?: string;
  description: string;
  mediaUrl: string; // Blob URL, Data URL, or Cloud/CDN URL
  fallbackUrl?: string;
  thumbnailUrl?: string;
  uploadedAt: string;
  author?: string;
  tag?: string;
  videoDuration?: string;
}

const DB_NAME = 'PhiloSalonMediaDB_v2';
const DB_VERSION = 1;
const STORE_NAME = 'customMedia';
const LOCAL_STORAGE_KEY = 'philo_gallery_custom_media';
const DELETED_KEY = 'philo_gallery_deleted_ids';
const INIT_KEY = 'philo_gallery_initialized';

// Helper to open IndexedDB
function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      reject(new Error('IndexedDB not supported'));
      return;
    }
    const request = window.indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = (event.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

// Initial demo/starter media item
export const INITIAL_STUDIO_ITEMS: CustomMediaItem[] = [
  {
    id: 'studio_demo_video_1',
    type: 'video',
    title: 'Precision Blonde Balayage & Blowout Craft',
    category: 'Studio Showcase',
    description:
      'Behind the chair transformation capturing our signature dimensional balayage technique, root melt, and glossy blowout.',
    mediaUrl:
      'https://res.cloudinary.com/kbiolcw6/video/upload/v1793617710/hair_styling_clip_demo.mp4',
    fallbackUrl:
      'https://res.cloudinary.com/kbiolcw6/image/upload/v1793617695/to_day_2_wryvly.jpg',
    thumbnailUrl:
      'https://res.cloudinary.com/kbiolcw6/image/upload/v1793617695/to_day_2_wryvly.jpg',
    uploadedAt: 'Studio Reel',
    tag: 'Transformation Reel',
    videoDuration: '0:45',
  },
];

function getDeletedIds(): Set<string> {
  try {
    const raw = localStorage.getItem(DELETED_KEY);
    return raw ? new Set(JSON.parse(raw)) : new Set();
  } catch {
    return new Set();
  }
}

function addDeletedId(id: string) {
  const ids = getDeletedIds();
  ids.add(id);
  try {
    localStorage.setItem(DELETED_KEY, JSON.stringify(Array.from(ids)));
  } catch {
    // ignore
  }
}

function filterOutDeleted(items: CustomMediaItem[]): CustomMediaItem[] {
  const deletedIds = getDeletedIds();
  return items.filter((item) => item && item.id && !deletedIds.has(item.id));
}

// Fetch all custom items from IndexedDB or LocalStorage
export async function getCustomMedia(): Promise<CustomMediaItem[]> {
  const isInitialized = typeof window !== 'undefined' && localStorage.getItem(INIT_KEY) === 'true';

  try {
    const db = await openDB();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const request = store.getAll();

      request.onsuccess = () => {
        const dbItems = request.result as CustomMediaItem[];
        if (dbItems && dbItems.length > 0) {
          resolve(filterOutDeleted(dbItems));
          return;
        }

        // Fallback to localStorage
        const localItems = getFromLocalStorage();
        if (localItems.length > 0 || isInitialized) {
          resolve(filterOutDeleted(localItems));
          return;
        }

        // First time initialization
        const initial = filterOutDeleted(INITIAL_STUDIO_ITEMS);
        try {
          localStorage.setItem(INIT_KEY, 'true');
          localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(initial));
        } catch {
          // ignore
        }
        resolve(initial);
      };

      request.onerror = () => {
        resolve(filterOutDeleted(getFromLocalStorage()));
      };
    });
  } catch {
    return filterOutDeleted(getFromLocalStorage());
  }
}

function getFromLocalStorage(): CustomMediaItem[] {
  try {
    const isInitialized = localStorage.getItem(INIT_KEY) === 'true';
    const data = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (data) {
      const parsed = JSON.parse(data);
      if (Array.isArray(parsed)) {
        return filterOutDeleted(parsed);
      }
    }
    if (isInitialized) {
      return [];
    }
    return filterOutDeleted(INITIAL_STUDIO_ITEMS);
  } catch {
    return [];
  }
}

// Save a custom media item
export async function saveCustomMedia(item: CustomMediaItem): Promise<void> {
  // Mark initialized
  try {
    localStorage.setItem(INIT_KEY, 'true');
  } catch {
    // ignore
  }

  // Remove from deleted list if re-adding
  try {
    const deleted = getDeletedIds();
    if (deleted.has(item.id)) {
      deleted.delete(item.id);
      localStorage.setItem(DELETED_KEY, JSON.stringify(Array.from(deleted)));
    }
  } catch {
    // ignore
  }

  // Sync to localStorage
  try {
    const current = getFromLocalStorage();
    const updated = [item, ...current.filter((i) => i.id !== item.id)];
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(updated));
  } catch (e) {
    console.warn('LocalStorage sync warning', e);
  }

  // Save to IndexedDB
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const request = store.put(item);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  } catch {
    // IndexedDB failed, localStorage was updated
  }
}

// Delete an item permanently
export async function deleteCustomMedia(id: string): Promise<void> {
  // 1. Record ID in permanent deleted list so it never resurrects
  addDeletedId(id);

  // 2. Mark initialized
  try {
    localStorage.setItem(INIT_KEY, 'true');
  } catch {
    // ignore
  }

  // 3. Remove from localStorage
  try {
    const current = getFromLocalStorage();
    const updated = current.filter((i) => i.id !== id);
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(updated));
  } catch (e) {
    console.warn('LocalStorage delete warning', e);
  }

  // 4. Remove from IndexedDB
  try {
    const db = await openDB();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const request = store.delete(id);
      request.onsuccess = () => resolve();
      request.onerror = () => resolve(); // Always resolve so UI can continue
    });
  } catch {
    // ignore
  }
}

// Convert File to Compressed Base64 / DataURL for images
export async function processImageFile(file: File, maxDim = 1600, quality = 0.85): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = (event) => {
      const img = new Image();
      img.src = event.target?.result as string;
      img.onload = () => {
        let width = img.width;
        let height = img.height;

        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(event.target?.result as string);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const compressed = canvas.toDataURL('image/jpeg', quality);
        resolve(compressed);
      };
      img.onerror = (err) => reject(err);
    };
    reader.onerror = (err) => reject(err);
  });
}

// Read Video File as Data URL
export function readVideoFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      resolve(reader.result as string);
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

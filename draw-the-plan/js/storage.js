/* =========================================================================
   STORAGE: localStorage Auto-Save + DrawThePlanMedia IndexedDB Images
   ========================================================================= */
export const STORAGE_KEY = 'dtp_state_v5';
export const DB_NAME = 'DrawThePlanMedia';
export const DB_STORE = 'images';

let idbPromise = null;

export function openMediaDB() {
  if (idbPromise) return idbPromise;
  idbPromise = new Promise((resolve, reject) => {
    if (!window.indexedDB) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(DB_STORE)) {
        db.createObjectStore(DB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return idbPromise;
}

export async function saveImageToDB(imageId, dataUrl, onWarn) {
  try {
    const db = await openMediaDB();
    await new Promise((res, rej) => {
      const tx = db.transaction(DB_STORE, 'readwrite');
      tx.objectStore(DB_STORE).put(dataUrl, imageId);
      tx.oncomplete = res;
      tx.onerror = () => rej(tx.error);
    });
    return true;
  } catch {
    if (typeof onWarn === 'function') {
      onWarn('Warning: Could not store image in IndexedDB');
    }
    return false;
  }
}

export async function loadImageFromDB(imageId) {
  try {
    const db = await openMediaDB();
    return await new Promise((res, rej) => {
      const tx = db.transaction(DB_STORE, 'readonly');
      const req = tx.objectStore(DB_STORE).get(imageId);
      req.onsuccess = () => res(req.result || null);
      req.onerror = () => rej(req.error);
    });
  } catch {
    return null;
  }
}

export function saveBoardToStorage(payload, onWarn) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    if (typeof onWarn === 'function') {
      onWarn('Warning: Local storage quota exceeded — export JSON to back up.');
    }
    return false;
  }
}

export function loadBoardFromStorage() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && Array.isArray(parsed.elements) ? parsed : null;
  } catch {
    return null;
  }
}

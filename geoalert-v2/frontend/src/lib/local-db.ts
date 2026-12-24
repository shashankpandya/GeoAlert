/** Browser only; everything here stays on this device. */
import type { CapAlert } from '@/types/cap-normalized';
import { coarsen, isExpired } from '@/config/safety-invariants';

// The /crisis page's inline script opens the same database with the same stores.
const DB_NAME = 'geoalert-offline';
const DB_VERSION = 2;

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      // v1 stores held a different alert shape; drop them rather than show them wrongly.
      for (const old of ['alerts', 'settings', 'syncQueue']) if (db.objectStoreNames.contains(old)) db.deleteObjectStore(old);
      for (const name of ['saved', 'prefs']) if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: 'key' });
    };
    req.onsuccess = () => { req.result.onversionchange = () => req.result.close(); resolve(req.result); };
    req.onerror = () => reject(req.error);
  });
}

/** Runs one request and resolves once its transaction has committed. */
async function run<T>(store: 'saved' | 'prefs', mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const t = db.transaction(store, mode);
      const req = fn(t.objectStore(store));
      t.oncomplete = () => resolve(req.result);
      t.onerror = t.onabort = () => reject(t.error);
    });
  } finally {
    db.close();
  }
}

interface SavedRecord { key: 'alerts'; alerts: CapAlert[]; savedAt: string }

export async function saveAlerts(alerts: CapAlert[]): Promise<void> {
  const live = alerts.filter(a => !isExpired(a));
  // Stamped with when the data was fetched, so saving an offline copy never makes it look newer.
  const fetched = Math.max(...live.map(a => Date.parse(a.fetchedAt)).filter(Number.isFinite));
  const savedAt = new Date(Number.isFinite(fetched) ? fetched : Date.now()).toISOString();
  const record: SavedRecord = { key: 'alerts', alerts: live, savedAt };
  await run('saved', 'readwrite', s => s.put(record));
}

export async function loadSavedAlerts(): Promise<{ alerts: CapAlert[]; savedAt: string } | null> {
  const record = await run<SavedRecord | undefined>('saved', 'readonly', s => s.get('alerts'));
  if (!record?.alerts) return null;
  const alerts = record.alerts.filter(a => !isExpired(a));
  if (alerts.length !== record.alerts.length) await run('saved', 'readwrite', s => s.put({ ...record, alerts }));
  return { alerts, savedAt: record.savedAt };
}

export async function deleteSavedAlerts(): Promise<void> {
  await run('saved', 'readwrite', s => s.delete('alerts'));
}

/** Coordinates are coarsened before they are stored. */
export async function saveLocation(pos: { lat: number; lon: number }): Promise<void> {
  await run('prefs', 'readwrite', s => s.put({ key: 'location', lat: coarsen(pos.lat), lon: coarsen(pos.lon) }));
}

export async function loadLocation(): Promise<{ lat: number; lon: number } | null> {
  const r = await run<{ lat?: unknown; lon?: unknown } | undefined>('prefs', 'readonly', s => s.get('location'));
  return typeof r?.lat === 'number' && typeof r.lon === 'number' ? { lat: r.lat, lon: r.lon } : null;
}

function remove(storage: () => Storage, keys: string[]) {
  try { const s = storage(); keys.forEach(k => s.removeItem(k)); } catch { /* storage blocked */ }
}

export async function forgetLocation(): Promise<void> {
  // Also clears keys written by earlier versions of the site.
  remove(() => localStorage, ['geoalert-location', 'geoalert-location-consent']);
  remove(() => sessionStorage, ['geoalert-location', 'geoalert-crisis-pos']);
  await run('prefs', 'readwrite', s => s.delete('location'));
}

export async function resetDisplayChoices(): Promise<void> {
  remove(() => localStorage, ['geoalert-a11y-prefs', 'ga-theme', 'ga-region']);
}

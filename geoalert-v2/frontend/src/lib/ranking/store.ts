/** Own database, so "Reset my local ranking model" removes everything learned in one step. */
import { freshModel, type Model } from './model';
import type { LoggedEvent } from './ope';

const DB = 'geoalert-rl';
const STORE = 'kv';
export const MAX_LOG = 200;

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const t = db.transaction(STORE, mode);
      const req = fn(t.objectStore(STORE));
      t.oncomplete = () => resolve(req.result as T);
      t.onerror = t.onabort = () => reject(t.error);
    });
  } finally {
    db.close();
  }
}

export async function loadModel(): Promise<Model> {
  const m = await run<Model | undefined>('readonly', s => s.get('model'));
  return m?.version === 1 ? m : freshModel();
}
export const saveModel = (m: Model) => run<void>('readwrite', s => s.put(m, 'model'));
export const loadLog = async () => (await run<LoggedEvent[] | undefined>('readonly', s => s.get('log'))) ?? [];
export const saveLog = (log: LoggedEvent[]) => run<void>('readwrite', s => s.put(log.slice(-MAX_LOG), 'log'));
export const clearStore = () => run<void>('readwrite', s => s.clear());

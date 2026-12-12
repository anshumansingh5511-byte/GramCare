import type { AppSnapshot, OutboxItem, SessionState } from '../types/gramcare';

const DB_NAME = 'gramcare-offline-db';
const DB_VERSION = 1;
const STORE_KV = 'kv';

const LS_PREFIX = 'gramcare_fallback_';

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_KV)) {
          db.createObjectStore(STORE_KV);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function kvGet<T>(key: string): Promise<T | null> {
  const db = await openDb();
  if (db) {
    try {
      const val = await new Promise<T | null>((resolve) => {
        const tx = db.transaction(STORE_KV, 'readonly');
        const req = tx.objectStore(STORE_KV).get(key);
        req.onsuccess = () => resolve((req.result as T) ?? null);
        req.onerror = () => resolve(null);
      });
      if (val !== null) return val;
    } catch {
      // fall through to localStorage
    }
  }
  try {
    const raw = localStorage.getItem(LS_PREFIX + key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

async function kvSet<T>(key: string, value: T): Promise<void> {
  try {
    localStorage.setItem(LS_PREFIX + key, JSON.stringify(value));
  } catch {
    // quota fallback ignored
  }
  const db = await openDb();
  if (db) {
    try {
      await new Promise<void>((resolve) => {
        const tx = db.transaction(STORE_KV, 'readwrite');
        tx.objectStore(STORE_KV).put(value, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } catch {
      // ignored
    }
  }
}

export async function loadSnapshotFromLocal(): Promise<AppSnapshot | null> {
  return kvGet<AppSnapshot>('snapshot');
}

export async function saveSnapshotToLocal(snapshot: AppSnapshot): Promise<void> {
  return kvSet('snapshot', snapshot);
}

export async function loadOutbox(): Promise<OutboxItem[]> {
  return (await kvGet<OutboxItem[]>('outbox')) || [];
}

export async function saveOutbox(items: OutboxItem[]): Promise<void> {
  return kvSet('outbox', items);
}

export async function loadSession(): Promise<SessionState | null> {
  return kvGet<SessionState>('session');
}

export async function saveSession(session: SessionState): Promise<void> {
  return kvSet('session', session);
}

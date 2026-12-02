/**
 * Per-call answer cache so a stopped run resumes for free. IndexedDB, with an in-memory fallback if it is unavailable.
 * The cached answers are text read off the client's pages, so they belong to the case: closing the case wipes them
 * (see store/casestore.ts), and so does the 7-day expiry.
 */
const DB = "factaudit-cache", STORE = "answers";
const mem = new Map<string, unknown>();
let conn: Promise<IDBDatabase | null> | null = null;

function open(): Promise<IDBDatabase | null> {
  if (conn) return conn;
  conn = new Promise((resolve) => {
    try {
      const rq = indexedDB.open(DB, 1);
      rq.onupgradeneeded = () => rq.result.createObjectStore(STORE);
      rq.onsuccess = () => { rq.result.onversionchange = () => { rq.result.close(); conn = null; }; resolve(rq.result); };
      rq.onerror = () => resolve(null);
      rq.onblocked = () => resolve(null);
    } catch { resolve(null); }
  });
  return conn;
}

export async function cacheGet<T>(key: string): Promise<T | undefined> {
  if (mem.has(key)) return mem.get(key) as T;
  const db = await open();
  if (!db) return undefined;
  return new Promise((resolve) => {
    const rq = db.transaction(STORE).objectStore(STORE).get(key);
    rq.onsuccess = () => resolve(rq.result as T | undefined);
    rq.onerror = () => resolve(undefined);
  });
}

export async function cachePut(key: string, value: unknown): Promise<void> {
  mem.set(key, value);
  const db = await open();
  if (!db) return;
  await new Promise<void>((resolve) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

/** Remove every cached answer and the database itself. */
export async function cacheWipe(): Promise<void> {
  mem.clear();
  const db = await (conn ?? Promise.resolve(null));
  db?.close();
  conn = null;
  await new Promise<void>((resolve) => {
    try {
      const rq = indexedDB.deleteDatabase(DB);
      rq.onsuccess = () => resolve();
      rq.onerror = () => resolve();
      rq.onblocked = () => resolve();
    } catch { resolve(); }
  });
}

export async function sha256(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

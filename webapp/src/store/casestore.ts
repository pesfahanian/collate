/**
 * The one saved case, kept only in this browser (IndexedDB). There is no server and no database of ours.
 * A case = page images + manifest + the model's readings + the lawyer's decisions and notes.
 * Rules (decided with the product owner): one case at a time; closing deletes everything; anything older than 7 days is
 * deleted the next time the page opens; "delete everything" wipes the whole origin's data; two tabs cannot open the case at once.
 */
import type { Extraction, ManifestDoc } from "../core/types";
import { cacheWipe } from "../extract/cache";
import { pageFromStored, type PageImage } from "../extract/files";
import type { Correction, QEdit, Resolved, Review } from "../ui/review";

export const EXPIRY_DAYS = 7;
const DAY = 86_400_000;
const DB = "factaudit-case", V = 1;

export interface CaseMeta {
  name: string; createdAt: number; sample: boolean; replay: boolean;
  manifest: ManifestDoc[]; skipped: string[]; pageIds: string[];
  extraction: Extraction | null; stopped: string; reviews: Record<string, Review>; reviewer?: string;
  corrections?: Correction[]; resolved?: Resolved[]; qedits?: Record<string, QEdit>; qgreet?: { open: string; close: string };
}
interface StoredPage { id: string; doc: string; file: string; mime: string; hash: string; bytes: ArrayBuffer }

export const isExpired = (createdAt: number, now = Date.now()) => now - createdAt > EXPIRY_DAYS * DAY;
export function ageText(createdAt: number, now = Date.now()): string {
  const d = Math.floor((now - createdAt) / DAY);
  if (d >= 1) return d === 1 ? "1 day" : `${d} days`;
  const h = Math.floor((now - createdAt) / 3_600_000);
  return h >= 1 ? (h === 1 ? "1 hour" : `${h} hours`) : "less than an hour";
}

let conn: Promise<IDBDatabase> | null = null;
function open(): Promise<IDBDatabase> {
  if (conn) return conn;
  conn = new Promise((resolve, reject) => {
    try {
      const rq = indexedDB.open(DB, V);
      rq.onupgradeneeded = () => { rq.result.createObjectStore("meta"); rq.result.createObjectStore("pages"); };
      rq.onsuccess = () => { rq.result.onversionchange = () => { rq.result.close(); conn = null; }; resolve(rq.result); };
      rq.onerror = () => { conn = null; reject(rq.error ?? new Error("IndexedDB error")); };
      rq.onblocked = () => { conn = null; reject(new Error("IndexedDB blocked")); };
    } catch (e) { conn = null; reject(e); }
  });
  return conn;
}
const done = (tx: IDBTransaction) => new Promise<void>((res, rej) => { tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error ?? new Error("aborted")); });
const req = <T>(r: IDBRequest<T>) => new Promise<T>((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

export async function storageAvailable(): Promise<boolean> {
  try { await open(); return true; } catch { return false; }
}

export async function readMeta(): Promise<CaseMeta | null> {
  const db = await open();
  return (await req(db.transaction("meta").objectStore("meta").get("case"))) ?? null;
}

/** Delete the saved case if it is older than the limit. Returns true when something was deleted. */
export async function purgeExpired(now = Date.now()): Promise<boolean> {
  const m = await readMeta();
  if (m && isExpired(m.createdAt, now)) { await deleteCase(); return true; }
  return false;
}

export async function loadCase(): Promise<{ meta: CaseMeta; pages: PageImage[] } | null> {
  const meta = await readMeta();
  if (!meta) return null;
  const db = await open();
  // Read every page inside ONE transaction before doing anything slow: an IndexedDB transaction closes as soon as the code
  // waits on something that is not IndexedDB (here: turning bytes back into base64), and later reads would then fail.
  const store = db.transaction("pages").objectStore("pages");
  const rows = await Promise.all(meta.pageIds.map((id) => req(store.get(id)) as Promise<StoredPage | undefined>));
  const pages: PageImage[] = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (!r) throw new Error(`stored page ${meta.pageIds[i]} is missing`);
    pages.push(await pageFromStored(r));
  }
  return { meta, pages };
}

/** Save a new case (replaces nothing: the caller has already checked there is none). Returns whether it could be read back. */
export async function saveCase(meta: CaseMeta, pages: PageImage[]): Promise<{ ok: boolean; persistent: boolean }> {
  let ok = false;
  try {
    const db = await open();
    const rows: StoredPage[] = [];
    for (const p of pages) rows.push({ id: p.id, doc: p.doc, file: p.file, mime: p.mime, hash: p.hash, bytes: await p.blob.arrayBuffer() });
    const tx = db.transaction(["meta", "pages"], "readwrite");
    tx.objectStore("meta").put(meta, "case");
    tx.objectStore("pages").clear();     // never leave pages of an older, half-deleted case behind
    for (const r of rows) tx.objectStore("pages").put(r, r.id);
    await done(tx);
    // Read it back: only a case that can be read again counts as saved.
    const back = await readMeta();
    const st = db.transaction("pages").objectStore("pages");
    const sizes = await Promise.all(meta.pageIds.map(async (id) => ((await req(st.get(id))) as StoredPage | undefined)?.bytes.byteLength ?? -1));
    ok = !!back && back.pageIds.length === pages.length && sizes.every((n, i) => n === rows[i].bytes.byteLength);
  } catch { ok = false; }
  let persistent = false;
  try { persistent = (await navigator.storage?.persist?.()) === true; } catch { persistent = false; }
  return { ok, persistent };
}

/** Update the mutable parts (readings, decisions, notes). Never throws: returns false when the browser refused. */
export async function patchMeta(patch: Partial<CaseMeta>): Promise<boolean> {
  try {
    const db = await open();
    const tx = db.transaction("meta", "readwrite");
    const st = tx.objectStore("meta");
    const cur = (await req(st.get("case"))) as CaseMeta | undefined;
    if (!cur) { tx.abort(); return false; }
    st.put({ ...cur, ...patch }, "case");
    await done(tx);
    return true;
  } catch { return false; }
}

async function clearStores(): Promise<void> {
  const db = await open();
  const tx = db.transaction(["meta", "pages"], "readwrite");
  tx.objectStore("meta").clear(); tx.objectStore("pages").clear();
  await done(tx);
}

/** Close the case: page images, readings, decisions, notes and the cached model answers. */
export async function deleteCase(): Promise<void> {
  try { await clearStores(); } catch { /* nothing stored */ }
  await cacheWipe();
}

/** Everything this app keeps in this browser: both databases and every "fa:" setting. */
export async function wipeEverything(): Promise<void> {
  try { (await (conn ?? Promise.resolve(null)))?.close(); } catch { /* ignore */ }
  conn = null;
  await new Promise<void>((resolve) => {
    try { const rq = indexedDB.deleteDatabase(DB); rq.onsuccess = rq.onerror = rq.onblocked = () => resolve(); } catch { resolve(); }
  });
  await cacheWipe();
  try { for (const k of Object.keys(localStorage)) if (k.startsWith("fa:")) localStorage.removeItem(k); } catch { /* ignore */ }
}

/** Only one tab may have the app open: a second tab would overwrite the first tab's decisions. */
export function acquireTabLock(): Promise<boolean> {
  const locks = (navigator as Navigator & { locks?: LockManager }).locks;
  if (!locks) return Promise.resolve(true);
  return new Promise((resolve) => {
    locks.request("fact-audit-open", { ifAvailable: true }, (lock) => {
      if (!lock) { resolve(false); return; }
      resolve(true);
      return new Promise<void>(() => { /* held until this tab closes */ });
    }).catch(() => resolve(true));
  });
}

/**
 * Turn a dropped folder into pages the model can read. Everything happens in the browser: nothing is uploaded anywhere
 * except the page images that are sent to the chosen model during extraction.
 * Supported: JPEG, PNG, WebP and PDF. (Word files and HEIC are not supported yet and are reported, never silently skipped.)
 */
import type { ManifestDoc } from "../core/types";
import { sha256 } from "./cache";

export interface PageImage {
  id: string;        // "D04_p3"
  doc: string;       // "D04"
  file: string;      // original file name
  mime: string;
  b64: string;       // base64 without the data: prefix
  url: string;       // object URL for display
  hash: string;      // sha256 of the base64 (cache key)
  blob: Blob;        // the stored image (kept in the case store)
}
export const MAX_PAGES = 150;   // per case
export class TooManyPages extends Error {
  constructor(public count: number) { super(`This case has more than ${MAX_PAGES} pages. The limit is ${MAX_PAGES}. Remove some files and try again.`); }
}
export interface CaseFolder { name: string; manifest: ManifestDoc[]; pages: PageImage[]; skipped: string[]; sample?: boolean }

const MAX_SIDE = 2200;     // long side in pixels sent to the model
const PDF_WIDTH = 1500;    // render width for PDF pages

function blobToB64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result).split(",")[1] ?? "");
    fr.onerror = () => reject(fr.error);
    fr.readAsDataURL(blob);
  });
}

async function normaliseImage(blob: Blob): Promise<Blob> {
  const bmp = await createImageBitmap(blob);
  const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("image encode failed"))), "image/jpeg", 0.88));
}

async function pdfPages(file: File): Promise<Blob[]> {
  const pdfjs = await import("pdfjs-dist");
  const worker = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const out: Blob[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const base = page.getViewport({ scale: 1 });
    const vp = page.getViewport({ scale: PDF_WIDTH / base.width });
    const c = document.createElement("canvas");
    c.width = Math.round(vp.width); c.height = Math.round(vp.height);
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
    out.push(await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("pdf page encode failed"))), "image/jpeg", 0.85)));
    page.cleanup();
  }
  await doc.destroy();
  return out;
}

/** Rebuild a page from stored bytes. */
export async function pageFromStored(r: { id: string; doc: string; file: string; mime: string; hash: string; bytes: ArrayBuffer }): Promise<PageImage> {
  const blob = new Blob([r.bytes], { type: r.mime });
  return { id: r.id, doc: r.doc, file: r.file, mime: r.mime, hash: r.hash, blob, b64: await blobToB64(blob), url: URL.createObjectURL(blob) };
}

export async function loadFiles(files: File[], onStatus?: (s: string) => void): Promise<CaseFolder> {
  const sorted = [...files].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const manifest: ManifestDoc[] = [];
  const pages: PageImage[] = [];
  const skipped: string[] = [];
  let n = 0;
  for (const f of sorted) {
    const lower = f.name.toLowerCase();
    const isPdf = f.type === "application/pdf" || lower.endsWith(".pdf");
    const isImg = /^image\/(jpeg|png|webp)$/.test(f.type) || /\.(jpe?g|png|webp)$/.test(lower);
    const isVideo = /^video\//.test(f.type) || /\.(mp4|mov|avi|mkv|webm|m4v)$/.test(lower);
    if (!isPdf && !isImg) { skipped.push(`${f.name} (${isVideo ? "video is not supported" : "this file type is not supported yet"})`); continue; }
    onStatus?.(`Reading ${f.name}…`);
    let blobs: Blob[];
    try { blobs = isPdf ? await pdfPages(f) : [await normaliseImage(f)]; }
    catch (e) { skipped.push(`${f.name} (${(e as Error).name === "PasswordException" ? "password-protected" : "could not be read: " + (e as Error).message})`); continue; }
    if (pages.length + blobs.length > MAX_PAGES) throw new TooManyPages(pages.length + blobs.length);
    n++;
    const doc = `D${String(n).padStart(2, "0")}`;
    manifest.push({ id: doc, file: f.name, lang: "en" });
    for (let i = 0; i < blobs.length; i++) {
      const b64 = await blobToB64(blobs[i]);
      pages.push({ id: `${doc}_p${i + 1}`, doc, file: f.name, mime: "image/jpeg", b64, url: URL.createObjectURL(blobs[i]), hash: await sha256(b64), blob: blobs[i] });
    }
  }
  return { name: "Uploaded folder", manifest, pages, skipped };
}

/** The bundled synthetic sample case (served next to the app). */
export async function loadSample(): Promise<CaseFolder> {
  const base = "./sample/";
  const manifest = (await (await fetch(base + "manifest.json")).json()) as { id: string; file: string; lang?: string; pages: string[] }[];
  const pages: PageImage[] = [];
  for (const d of manifest) {
    for (const fn of d.pages) {
      const blob = await (await fetch(base + "pages/" + fn)).blob();
      const b64 = await blobToB64(blob);
      pages.push({ id: fn.replace(/\.[^.]+$/, ""), doc: d.id, file: d.file, mime: blob.type || "image/jpeg", b64, url: URL.createObjectURL(blob), hash: await sha256(b64), blob });
    }
  }
  return { name: "Sample case (synthetic)", manifest: manifest.map((d) => ({ id: d.id, file: d.file, lang: d.lang ?? "en" })), pages, skipped: [], sample: true };
}

export async function loadSampleExtraction(): Promise<any> {
  return (await fetch("./sample/extraction.json")).json();
}

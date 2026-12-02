/** Page references for people: "04_I-130_petition.pdf, p. 2" instead of an internal id like D04_p3. */
import type { ManifestDoc } from "../core/types";

const split = (id: string) => ({ doc: id.split("_p")[0], n: Number(id.split("_p")[1]) });

/** One page: "file.pdf, p. 2". */
export function pageRef(id: string, manifest: ManifestDoc[]): string {
  const { doc, n } = split(id);
  return `${manifest.find((d) => d.id === doc)?.file ?? doc}, p. ${n}`;
}

/** Several pages, grouped by file: "a.pdf, pp. 1, 3; b.pdf, p. 2". */
export function pageRefs(ids: string[], manifest: ManifestDoc[]): string {
  const by = new Map<string, number[]>();
  for (const id of ids) {
    const { doc, n } = split(id);
    const f = manifest.find((d) => d.id === doc)?.file ?? doc;
    if (!by.has(f)) by.set(f, []);
    if (!by.get(f)!.includes(n)) by.get(f)!.push(n);
  }
  return [...by.entries()].map(([f, ns]) => `${f}, ${ns.length > 1 ? "pp." : "p."} ${ns.sort((a, b) => a - b).join(", ")}`).join("; ");
}

/** The compare step writes citations as "file.pdf p.1,2": show them in the same style as the rest. */
export function tidyCite(c: string): string {
  const m = /^(.*) p\.([\d,]+)$/.exec(c);
  if (!m) return c;
  const ns = m[2].split(",");
  return `${m[1]}, ${ns.length > 1 ? "pp." : "p."} ${ns.join(", ")}`;
}

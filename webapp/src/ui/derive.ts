/** Everything the screens derive from the reading + corrections. Plain functions; the comparison itself stays in core/. */
import type { BaseFact, Extraction } from "../core/types";
import type { Correction } from "./review";

/** The reading with the lawyer's corrections applied. The stored reading itself is never changed. */
export function applyCorrections(ex: Extraction, cs: Correction[]): Extraction {
  if (!cs.length) return ex;
  const pages: Extraction["pages"] = {};
  for (const [id, r] of Object.entries(ex.pages)) {
    const mine = cs.filter((c) => c.page === id);
    if (!mine.length) { pages[id] = r; continue; }
    const facts = r.facts.map((f): BaseFact => {
      const c = mine.find((c) => c.attribute === f.attribute && c.from === f.value && c.subject === f.subject);
      return c ? { ...f, value: c.to, confidence: 1, verify: undefined } : f;
    });
    pages[id] = { ...r, facts };
  }
  return { ...ex, pages };
}

import { normText, stripAccents } from "../../core/common";
import { ITEM_LABEL, buildItems } from "../derive";
import { AMBER, esc, SHAPE, tip } from "../dom";
import { ctl } from "../ctl";
import { fileOf, pageNo, S } from "../state";

interface Spelling { name: string; pages: string[]; accentsOnly: boolean; conflict: boolean; conflictAt: string }
interface Person { names: Spelling[]; files: string[]; dob: string; dobNote: string; pob: string; pobNote: string }

const ref = (p: string) => `${fileOf(p)}, p. ${pageNo(p)}`;

function people(): Person[] {
  const ex = S.extraction?.pages ?? {}, rep = S.report; if (!rep) return [];
  const items = buildItems();
  return rep.people.map((cluster) => {
    const set = new Set(cluster);
    const pagesBy = new Map<string, string[]>();
    const facts: { page: string; attr: string; value: string; subject: string }[] = [];
    for (const [pid, r] of Object.entries(ex)) for (const f of r.facts) if (set.has(f.subject)) {
      if (!pagesBy.has(f.subject)) pagesBy.set(f.subject, []);
      if (!pagesBy.get(f.subject)!.includes(pid)) pagesBy.get(f.subject)!.push(pid);
      facts.push({ page: pid, attr: f.attribute, value: f.value, subject: f.subject });
    }
    const main = cluster[0];
    const nameConf = items.find((i) => i.conflict.category === "full_name" && cluster.includes(i.conflict.person ?? ""));
    const minority = new Map<string, string>();
    if (nameConf) { const big = Math.max(...nameConf.conflict.classes.map((k) => k.pages.length)); for (const k of nameConf.conflict.classes) if (k.pages.length < big) minority.set(k.value, ref(k.pages[0])); }
    const names = cluster.map((n) => ({
      name: n, pages: pagesBy.get(n) ?? [], accentsOnly: n !== main && stripAccents(n).toLowerCase() === stripAccents(main).toLowerCase(),
      conflict: minority.has(n), conflictAt: minority.get(n) ?? "",
    })).filter((s) => s.pages.length || s.name === main);
    const files = [...new Set(facts.map((f) => fileOf(f.page)))];
    const scalar = (attr: string, itemKey: string): [string, string] => {
      const fs = facts.filter((f) => f.attr === attr);
      if (!fs.length) return ["", ""];
      const conf = items.find((i) => i.conflict.category === attr && cluster.includes(i.conflict.person ?? ""));
      if (conf) {
        const cl = [...conf.conflict.classes].sort((a, b) => b.pages.length - a.pages.length);
        return [cl[0].value, cl.slice(1).map((k) => `${fileOf(k.pages[0])}: ${k.value}`).join("; ")];
      }
      const docs = new Set(fs.map((f) => f.page.split("_p")[0])).size;
      return [fs[0].value, docs > 1 ? `Confirmed in ${docs} files` : `One source: ${ref(fs[0].page)}`];
    };
    const [dob, dobNote] = scalar("date_of_birth", "dob"), [pob, pobNote] = scalar("place_of_birth", "pob");
    return { names, files, dob, dobNote, pob, pobNote };
  }).filter((p) => p.names.length);
}

const named = (files: string[]) => `${files.length} file${files.length === 1 ? "" : "s"} · ${files.slice(0, 3).map((f) => `<span class="mono small">${esc(f)}</span>`).join(", ")}${files.length > 3 ? ` and ${files.length - 3} more` : ""}`;
const note = (n: string) => n.startsWith("Confirmed") ? `<span class="chip conf">${SHAPE.conf()}${esc(n)}</span>` : n.startsWith("One source") ? `<span class="small muted">${esc(n)}</span>` : n ? `<span class="small" style="color:var(--brick);display:block">${SHAPE.conflict(12).replace("<svg ", '<svg style="vertical-align:-1px" ')} ${esc(n)} <button class="link" style="min-height:0;font-size:13px" data-action="go" data-tab="conflicts">open</button></span>` : "";

export function peopleHtml(): string {
  if (!S.report) return `<main class="page"><p class="muted">Nothing has been read yet.</p>${AMBER}</main>`;
  const ps = people();
  const rows = ps.map((p) => `<tr><td><div class="stack" style="gap:2px">${p.names.map((n, i) => `<span style="${i === 0 ? "font-weight:600" : ""}">${n.conflict ? `<span class="diff">${esc(n.name)}</span>` : esc(n.name)} <span class="small muted">· ${n.pages.length} page${n.pages.length === 1 ? "" : "s"}${n.accentsOnly ? ", differs only by accents" : ""}</span>
      ${n.conflict ? `<span class="chip conflict" style="margin-left:6px;vertical-align:middle">${SHAPE.conflict()}Conflict</span> <span class="small muted">${esc(n.conflictAt)} only</span>` : ""}</span>`).join("")}</div></td>
    <td>${p.dob ? `<div class="mono">${esc(p.dob)}</div>${note(p.dobNote)}` : `<span class="muted">Not in the documents</span>`}</td><td>${p.pob ? `<div>${esc(p.pob)}</div>${note(p.pobNote)}` : `<span class="muted">Not in the documents</span>`}</td><td>${named(p.files)}</td></tr>`).join("");
  return `<main class="page wide"><div class="title-row"><h1 class="h-display">People in this folder</h1>${tip("intro", "About this list", "One row per person, by name. Every spelling found is listed with how many pages use it. Children get their own rows when the documents name them. Role labels such as “Applicant” or “Sponsor” are never shown as people. Spellings that differ only by accents or a short middle initial are grouped and not flagged. A different letter, as in Helena, is flagged as a conflict.")}</div>
    <div class="ruled" style="overflow:auto"><table class="tbl"><thead><tr><th scope="col">Name, as spelled in the documents</th><th scope="col" style="width:200px">Date of birth</th><th scope="col" style="width:220px">Place of birth</th><th scope="col" style="width:240px">Named in</th></tr></thead><tbody>${rows || `<tr><td colspan="4" class="muted">No people were named on the pages read.</td></tr>`}</tbody></table></div>${AMBER}</main>`;
}

// ------------------------------------------------------------------ values with one source
const LABEL: Record<string, string> = { ...ITEM_LABEL, residence: "Address", employment: "Employer", child: "Child", full_name: "Name" };

export function oneSource(): { fact: string; value: string; file: string; page: string; pageNo: number }[] {
  const rep = S.report; if (!rep) return [];
  const clusterOf = new Map<string, number>(); rep.people.forEach((c, i) => c.forEach((n) => clusterOf.set(n, i)));
  const groups = new Map<string, { docs: Set<string>; first: { attr: string; value: string; page: string } }>();
  for (const [pid, r] of Object.entries(S.extraction?.pages ?? {})) for (const f of r.facts) {
    const listy = f.attribute === "residence" || f.attribute === "employment" || f.attribute === "child";
    const who = clusterOf.has(f.subject) ? "c" + clusterOf.get(f.subject) : normText(f.subject);
    const key = f.attribute + "|" + (listy ? normText(f.value).slice(0, 40) : who);
    const g = groups.get(key) ?? { docs: new Set<string>(), first: { attr: f.attribute, value: f.value, page: pid } };
    g.docs.add(pid.split("_p")[0]); groups.set(key, g);
  }
  return [...groups.values()].filter((g) => g.docs.size === 1).map((g) => ({ fact: LABEL[g.first.attr] ?? g.first.attr.replace(/_/g, " "), value: g.first.value, file: fileOf(g.first.page), page: g.first.page, pageNo: pageNo(g.first.page) }))
    .sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : a.pageNo - b.pageNo));
}

export function valuesHtml(): string {
  const all = oneSource(), n = all.length, shown = S.allShown ? all : all.slice(0, 25);
  return `<main class="page wide"><button class="link" style="align-self:flex-start;min-height:24px" data-action="go" data-tab="conflicts">Back to Conflicts</button>
    <div class="stack" style="gap:4px"><h1 class="h-display">Values with one source</h1><p class="muted">${n} value${n === 1 ? " appears" : "s appear"} in only one document. Collate had nothing to compare ${n === 1 ? "it" : "them"} with.</p></div>
    <div class="ruled" style="overflow:auto"><table class="tbl"><thead><tr><th scope="col">Fact</th><th scope="col">Value</th><th scope="col">File</th><th scope="col" class="num" style="width:56px">Page</th><th scope="col"><span class="sr">Action</span></th></tr></thead><tbody>
    ${shown.map((r) => `<tr><td>${esc(r.fact)}</td><td class="mono">${esc(r.value)}</td><td class="mono small">${esc(r.file)}</td><td class="num">${r.pageNo}</td><td><button class="link" data-action="open-page" data-page="${esc(r.page)}" data-quote="${esc(r.value)}">Open the page</button></td></tr>`).join("") || `<tr><td colspan="5" class="muted">Every value appears in more than one document.</td></tr>`}</tbody></table></div>
    <div class="foot small muted">Showing ${shown.length} of ${n}${!S.allShown && n > shown.length ? ` <button class="link" style="font-size:13px" data-action="show-all">Show all</button>` : ""}</div>${AMBER}</main>`;
}

export function peopleAction(t: HTMLElement): boolean {
  if (t.dataset.action === "show-all") { S.allShown = true; ctl.render(); return true; }
  return false;
}

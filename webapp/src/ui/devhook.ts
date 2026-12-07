/** Development only (removed from the production build): load a made-up reading so every screen state can be looked at. */
import type { BaseFact, Extraction, ManifestDoc, PageResult } from "../core/types";
import { analyze } from "../core/compare";
import { S } from "./state";
import { ctl } from "./ctl";

const f = (attribute: string, subject: string, value: string, quote: string, start: string | null = null, end: string | null = null, confidence = 0.99): BaseFact => ({ attribute, subject, value, start, end, confidence, quote });
const page = (doc_type: string, facts: BaseFact[], language = "en"): PageResult => ({ doc_type, language, legible: true, facts });

export function installDevHook(): void {
  (window as unknown as { __collate: unknown }).__collate = {
    /** kind: "none" (no conflicts), "gaps" (no conflicts, one address gap), "unverified" (one low-confidence conflict) */
    load(kind: "none" | "gaps" | "unverified" = "none") {
      const N = "Ana Lucia Rivera Castillo";
      const manifest: ManifestDoc[] = [
        { id: "D01", file: "01_acta_de_nacimiento_Ana.pdf", lang: "es" }, { id: "D02", file: "02_passport_Ana.pdf", lang: "es" },
        { id: "D03", file: "04_I-130_petition.pdf", lang: "en" }, { id: "D04", file: "07_lease_2023.pdf", lang: "en" },
      ];
      const pages: Record<string, PageResult> = {
        D01_p1: page("birth_certificate", [f("full_name", N, N, `Nombre: ${N}`), f("date_of_birth", N, "March 9, 1992", "Fecha de nacimiento: 9 de marzo de 1992"), f("place_of_birth", N, "Puebla, Puebla", "Lugar: Puebla, Puebla")], "es"),
        D02_p1: page("passport", [f("full_name", N, N, `Name ${N}`), f("date_of_birth", N, "March 9, 1992", "Date of birth 09 MAR 1992"), f("place_of_birth", N, "Puebla, Puebla", "Place of birth PUEBLA")]),
        D03_p1: page("i130", [f("full_name", N, N, `Beneficiary: ${N}`), f("date_of_birth", N, "03/09/1992", "Date of birth 03/09/1992"), f("residence", N, "Calle 5 de Mayo 12, Puebla, Pue.", "Calle 5 de Mayo 12, Puebla", "01/2016", "06/2019"), f("residence", N, "845 Elm St Apt 3, Houston TX 77007", "845 Elm St Apt 3", "07/01/2019", kind === "gaps" ? "12/31/2022" : "10/31/2024")]),
        D04_p1: page("lease", [f("residence", N, kind === "gaps" ? "2210 Westheimer Rd Apt 14, Houston TX 77098" : "845 Elm St Apt 3, Houston TX 77007", "Term", kind === "gaps" ? "11/01/2023" : "07/01/2019", "10/31/2024")]),
      };
      if (kind === "unverified") pages.D02_p1.facts.push({ ...f("passport_number", N, "G1234567", "Passport No G1234567", null, null, 0.4) }, { ...f("passport_number", N, "G1234S67", "Passport no G1234S67", null, null, 0.99) });
      const ex: Extraction = { pages, model: "dev", zdr: true };
      S.folder = { name: "Rivera Castillo", manifest, pages: [], skipped: [] };
      S.caseAt = Date.now(); S.name = "Rivera Castillo"; S.extraction = ex; S.reviews = {}; S.corrections = []; S.resolved = []; S.stopped = ""; S.reading = false;
      S.report = analyze(ex, manifest); S.screen = "case"; S.tab = "conflicts"; S.sel = "";
      ctl.render();
      return S.report.summary;
    },
  };
}

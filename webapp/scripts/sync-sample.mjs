// Copies the synthetic sample case (the repo's case3 folder) into public/sample so the app can open it.
// The pages are not duplicated in git: public/sample is ignored. The stored reading is the committed golden file.
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..");
const out = join(here, "..", "public", "sample");
const src = join(root, "case3");
if (!existsSync(join(src, "manifest.json"))) {
  console.log("sync-sample: ../case3 not found, skipping (the app still works with your own files).");
  process.exit(0);
}
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(join(src, "pages"), join(out, "pages"), { recursive: true });
const man = JSON.parse(readFileSync(join(src, "manifest.json"), "utf8"))
  .map((d) => ({ id: d.id, file: d.file, lang: d.lang, pages: d.pages }));
writeFileSync(join(out, "manifest.json"), JSON.stringify(man));
const golden = join(here, "..", "tests", "golden", "gem_plain_case3", "extraction.json");
writeFileSync(join(out, "extraction.json"), readFileSync(golden));
console.log(`sync-sample: ${man.length} documents copied to public/sample`);

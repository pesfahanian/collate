import { defineConfig, loadEnv, type Plugin } from "vite";
import { readFileSync } from "node:fs";

/** Production build rules: the reading key must be present (injected from the untracked .env), and the provider name must be confirmed. */
function guard(mode: string, env: Record<string, string>): Plugin {
  return {
    name: "collate-guard",
    buildStart() {
      if (mode !== "production") return;
      if (!env.VITE_OPENROUTER_API_KEY?.trim()) {
        this.error("Build stopped: VITE_OPENROUTER_API_KEY is missing. Put it in webapp/.env (an untracked file) or in the build environment. A build without it would ship an app that cannot read pages.");
      }
      const cfg = readFileSync(new URL("./src/config.ts", import.meta.url), "utf8");
      if (/PROVIDER_CONFIRMED\s*=\s*false/.test(cfg)) {
        const bar = "!".repeat(78);
        console.warn(`\n${bar}\nWARNING: the provider name shown on the Start screen has not been confirmed.\nIt says "${/PROVIDER_NAME\s*=\s*"([^"]*)"/.exec(cfg)?.[1]}". Check src/config.ts, then set PROVIDER_CONFIRMED = true.\n${bar}\n`);
      }
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "VITE_");
  return {
    base: "./",                 // relative paths: the build works from any static host or a folder
    build: { target: "es2022", sourcemap: false },
    plugins: [guard(mode, env)],
    test: { include: ["tests/**/*.test.ts"] },
  } as any;
});

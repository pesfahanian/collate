import { defineConfig } from "vite";
export default defineConfig({
  base: "./",                 // relative paths: the build works from any static host or a folder
  build: { target: "es2022", sourcemap: false },
  test: { include: ["tests/**/*.test.ts"] },
} as any);

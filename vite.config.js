import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { viteSingleFile } from "vite-plugin-singlefile";

// `npm run build` → dist/index.html, a single self-contained file (easy to host anywhere).
// Dev server on a fixed port (5320), separate from groundrunner's 5180.
// `npm run build:profile` (mode "profile", Rio-Revamp.md P0) is the release build plus the capture
// harness, with names kept for the JS sampling profiler; `npm run preview:profile` serves it with
// the Document-Policy header that profiler needs.
export default defineConfig(({ mode }) => {
  const profile = mode === "profile";
  return {
    base: "./",
    plugins: [react(), viteSingleFile()],
    server: { port: 5320, strictPort: true },
    preview: { port: 5321, strictPort: true, headers: profile ? { "Document-Policy": "js-profiling" } : {} },
    build: { chunkSizeWarningLimit: 3000 },
    esbuild: profile ? { minifyIdentifiers: false } : {},
  };
});

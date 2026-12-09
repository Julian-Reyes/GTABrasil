import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { viteSingleFile } from "vite-plugin-singlefile";

// `npm run build` → dist/index.html, a single self-contained file (easy to host anywhere).
// Dev server on a fixed port (5320), separate from groundrunner's 5180.
export default defineConfig({
  base: "./",
  plugins: [react(), viteSingleFile()],
  server: { port: 5320, strictPort: true },
  preview: { port: 5321, strictPort: true },
  build: { chunkSizeWarningLimit: 3000 },
});

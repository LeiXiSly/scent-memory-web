import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const project = fileURLToPath(new URL("../../", import.meta.url));
const endpoint = process.env.NOSTALGIA_PAGES_API_ENDPOINT?.trim();

if (endpoint) {
  const url = new URL(endpoint);
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) {
    throw new Error("NOSTALGIA_PAGES_API_ENDPOINT must be a public HTTPS URL without credentials or query parameters.");
  }
}

export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  base: "./",
  publicDir: fileURLToPath(new URL("../../public", import.meta.url)),
  plugins: [react()],
  define: { __NOSTALGIA_PAGES_API_ENDPOINT__: JSON.stringify(endpoint || null) },
  resolve: { alias: { "@": project } },
  css: { postcss: project },
  build: {
    outDir: fileURLToPath(new URL("../../dist/github-pages", import.meta.url)),
    emptyOutDir: true,
  },
});

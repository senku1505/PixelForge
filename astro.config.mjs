import { defineConfig } from "astro/config";
import vercel from "./vercel.json" with { type: "json" };

// Vercel sets this to the project's own domain, so canonical links and the sitemap are always right.
const domain = process.env.SITE_URL ?? process.env.VERCEL_PROJECT_PRODUCTION_URL ?? "localhost:4321";
const site = domain.includes("://") ? domain : `${domain.startsWith("localhost") ? "http" : "https"}://${domain}`;

// The isolation headers let the models use several processor cores. The content policy is left
// out in development because the dev server needs inline scripts and a socket.
const isolation = vercel.headers[0].headers.filter(({ key }) => key.startsWith("Cross-Origin"));

export default defineConfig({
  site,
  trailingSlash: "never",
  build: { format: "file", inlineStylesheets: "always" },
  devToolbar: { enabled: false },
  server: { headers: Object.fromEntries(isolation.map(({ key, value }) => [key, value])) },
  vite: {
    // Keep every script in a file, because the content policy blocks inline ones.
    build: { assetsInlineLimit: 0 },
    worker: { format: "es" },
    optimizeDeps: { exclude: ["onnxruntime-web"] },
  },
});

import path from "node:path";
import { copyFileSync } from "node:fs";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { storefrontSeo } from "./storefront-seo.ts";

export default defineConfig({
  plugins: [
    storefrontSeo(),
    react(),
    tailwindcss(),
    {
      name: "storefront-public-assets",
      apply: "build",
      writeBundle(options) {
        copyFileSync(
          path.resolve(import.meta.dirname, "public/.htaccess"),
          path.join(options.dir!, ".htaccess"),
        );
      },
    },
  ],
  build: { copyPublicDir: false },
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
  server: {
    proxy: {
      "^/(media/|(?:oho-logo|favicon[^/]*|apple-touch-icon)\\.)": {
        target: "https://ohoebazar.com",
        changeOrigin: true,
        bypass(req) {
          if (req.method !== "GET" && req.method !== "HEAD") return false;
        },
        configure(proxy) {
          proxy.on("proxyReq", (request) => {
            request.removeHeader("authorization");
            request.removeHeader("cookie");
          });
        },
      },
    },
    port: 5186,
    host: "127.0.0.1",
    strictPort: true,
  },
});

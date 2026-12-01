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
      // Preload the two most-used font files (body Latin 400, display Latin). Devanagari is not preloaded: on a throttled
      // phone the extra high-priority downloads delay the splash, which paints in a system Devanagari font anyway.
      name: "preload-fonts",
      apply: "build",
      transformIndexHtml: {
        order: "post",
        handler(_html, ctx) {
          const files = Object.keys(ctx.bundle ?? {}).filter((f) =>
            process.env.PRELOAD_FONTS === "1" &&
            /(mukta-latin-400-normal|fraunces-latin-opsz-normal)[^/]*\.woff2$/.test(f),
          );
          return files.map((f) => ({
            tag: "link",
            attrs: { rel: "preload", as: "font", type: "font/woff2", href: "/" + f, crossorigin: "" },
            injectTo: "head" as const,
          }));
        },
      },
    },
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

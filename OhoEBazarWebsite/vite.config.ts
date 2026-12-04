import path from "node:path";
import { createRequire } from "node:module";
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  statSync,
} from "node:fs";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { storefrontSeo } from "./storefront-seo.ts";

const appLinks = createRequire(import.meta.url)("../Backend/utils/appLinks.js");

export default defineConfig({
  plugins: [
    {
      name: "android-app-links",
      configureServer(server) {
        server.middlewares.use(appLinks());
      },
      configurePreviewServer(server) {
        server.middlewares.use(appLinks());
      },
    },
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
          const files = Object.keys(ctx.bundle ?? {}).filter(
            (f) =>
              process.env.PRELOAD_FONTS === "1" &&
              /(mukta-latin-400-normal|fraunces-latin-opsz-normal)[^/]*\.woff2$/.test(
                f,
              ),
          );
          return files.map((f) => ({
            tag: "link",
            attrs: {
              rel: "preload",
              as: "font",
              type: "font/woff2",
              href: "/" + f,
              crossorigin: "",
            },
            injectTo: "head" as const,
          }));
        },
      },
    },
    {
      name: "storefront-public-assets",
      apply: "build",
      writeBundle(options) {
        const publicRoot = path.resolve(import.meta.dirname, "public");
        const mediaRoot = path.join(publicRoot, "media");
        if (existsSync(mediaRoot)) {
          cpSync(mediaRoot, path.join(options.dir!, "media"), {
            recursive: true,
            filter: (filename) =>
              statSync(filename).isDirectory() ||
              /\.(?:webp|png|jpe?g|avif|gif|svg|webm|mp4|glb|gltf|bin)$/i.test(
                filename,
              ),
          });
        }
        const brandAssets =
          /^(?:oho-logo\.png|favicon(?:-\d+)?\.(?:png|ico|svg)|apple-touch-icon\.png)$/;
        for (const file of readdirSync(publicRoot).filter((name) =>
          brandAssets.test(name),
        )) {
          copyFileSync(
            path.join(publicRoot, file),
            path.join(options.dir!, file),
          );
        }
        copyFileSync(
          path.resolve(import.meta.dirname, "public/.htaccess"),
          path.join(options.dir!, ".htaccess"),
        );
        const source = path.resolve(
          import.meta.dirname,
          "../Backend/scripts/fixtures/local-catalog-v2",
        );
        const previews = path.join(options.dir!, "media/catalog-previews");
        mkdirSync(previews, { recursive: true });
        for (const file of readdirSync(source).filter((file) =>
          file.endsWith(".webp"),
        )) {
          copyFileSync(path.join(source, file), path.join(previews, file));
        }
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
      "^/admin(?:/|\\?|$)": {
        target: "http://127.0.0.1:5187",
        ws: true,
        rewrite: (url) => url.replace(/^\/admin(?=\?|$)/, "/admin/"),
      },
    },
    port: 5186,
    host: "127.0.0.1",
    strictPort: true,
  },
});

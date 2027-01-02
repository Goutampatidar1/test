import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Connect, Plugin } from "vite";
import { loadEnv } from "vite";
import type { SeoProduct } from "./src/lib/metadata.ts";
import {
  normalizeSeoProduct,
  prerenderStorefront,
  renderPrerenderHtml,
  sitemapXml,
} from "./storefront-prerender.ts";
import { productPath, productIdFromPath } from "./src/lib/store-routes.ts";

const esc = (s: string) =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
function shell(
  html: string,
  origin: string,
  pathname: string,
  product?: SeoProduct,
  unavailable = false,
  products: SeoProduct[] = [],
) {
  return renderPrerenderHtml(html, origin, pathname, {
    product,
    unavailable,
    products,
    local: true,
  });
}
type Envelope = { data: SeoProduct[]; pagination?: { pages?: number } };
export function storefrontSeo(): Plugin {
  let api = "",
    root = "",
    out = "";
  const middleware =
    (template: (p: string) => Promise<string>): Connect.NextHandleFunction =>
    async (req, res, next) => {
      const url = new URL(req.url ?? "/", "http://localhost");
      const route = url.pathname.replace(/\/$/, "") || "/";
      if (!["GET", "HEAD"].includes(req.method ?? "GET")) return next();
      if (
        /^\/(?:api|media|uploads|assets|src|node_modules|@|__|\.vite|\.well-known|admin|vendor)(?:\/|$)/.test(
          route,
        ) ||
        route.includes("@") ||
        (/\.[^/]+$/.test(route) &&
          !["/robots.txt", "/sitemap.xml"].includes(route))
      )
        return next();
      const indiaId = /^\/all-india\/products\/([a-f\d]{24})\/?$/i.exec(
        route,
      )?.[1];
      const id = indiaId || productIdFromPath(route);
      const origin = "http://127.0.0.1:" + req.socket.localPort;
      const send = (code: number, type: string, data: string) => {
        res.statusCode = code;
        res.setHeader("Content-Type", type + "; charset=utf-8");
        res.setHeader("X-Robots-Tag", "noindex");
        res.end(req.method === "HEAD" ? undefined : data);
      };
      const json = async (endpoint: string) => {
        const base = new URL(api);
        if (!["127.0.0.1", "localhost", "[::1]"].includes(base.hostname))
          throw Error("Use a local catalog for preview metadata.");
        const r = await fetch(api + endpoint, {
          signal: AbortSignal.timeout(4500),
        });
        if (r.status === 404) return null;
        if (!r.ok) throw Error("Catalog unavailable");
        return (await r.json()) as Envelope;
      };
      try {
        if (route === "/robots.txt")
          return send(200, "text/plain", "User-agent: *\nDisallow: /\n");
        if (route === "/sitemap.xml") {
          const products: SeoProduct[] = [];
          for (const endpoint of [
            "/public/products",
            "/website/all-india-products",
          ]) {
            for (let page = 1; ; page++) {
              const result = await json(endpoint + "?limit=100&page=" + page);
              if (!result) throw new Error("Catalogue unavailable");
              products.push(
                ...result.data.map((product) =>
                  normalizeSeoProduct(
                    product as unknown as Record<string, unknown>,
                    endpoint.includes("all-india"),
                    false,
                  ),
                ),
              );
              if (products.length > 49997)
                throw new Error("Sitemap index required");
              if (
                !result.data.length ||
                page >= (result.pagination?.pages ?? 1)
              )
                break;
            }
          }
          return send(200, "application/xml", sitemapXml(origin, products));
        }
        if (id) {
          const r = await json(
            indiaId
              ? "/website/all-india-products/" + id
              : "/public/product-detail/" + id,
          );
          const product = r?.data[0]
            ? normalizeSeoProduct(
                r.data[0] as unknown as Record<string, unknown>,
                Boolean(indiaId),
                false,
              )
            : undefined;
          return send(
            product ? 200 : 404,
            "text/html",
            shell(await template(route), origin, route, product),
          );
        }
        if (route === "/") {
          const [html, catalog, categories] = await Promise.all([
            template(route),
            json("/public/products?limit=12&page=1").catch(() => null),
            json("/public/categories?mode=ecom&limit=100").catch(() => null),
          ]);
          let page = shell(html, origin, route);
          if (categories)
            page = page.replace(
              "</head>",
              '<script type="application/json" id="initial-categories">' +
                JSON.stringify(
                  categories.data.map((c) => ({ _id: c._id, name: c.name })),
                ).replace(/</g, "\\u003c") +
                "</script></head>",
            );
          if (catalog?.data.length) {
            const rows = catalog.data;
            const snapshot = JSON.stringify(rows).replace(/</g, "\\u003c");
            page = page.replace(
              "</head>",
              '<script type="application/json" id="initial-catalog">' +
                snapshot +
                "</script></head>",
            );
            const links = rows
              .map(
                (p) =>
                  '<li><a href="' +
                  esc(productPath(p)) +
                  '">' +
                  esc(p.name) +
                  "</a></li>",
              )
              .join("");
            page = page.replace(
              '<div id="root">',
              '<div id="root"><noscript><ul>' + links + "</ul></noscript>",
            );
          }
          return send(200, "text/html", page);
        }
        if (
          route === "/shop" ||
          route === "/shop/" ||
          route === "/all-india" ||
          route === "/all-india/"
        ) {
          const india = route.startsWith("/all-india");
          const result = await json(
            india
              ? "/website/all-india-products?limit=24&page=1"
              : "/public/products?limit=24&page=1",
          ).catch(() => null);
          const products = (result?.data || []).map((product) =>
            normalizeSeoProduct(
              product as unknown as Record<string, unknown>,
              india,
              false,
            ),
          );
          return send(
            200,
            "text/html",
            shell(
              await template(route),
              origin,
              route,
              undefined,
              false,
              products,
            ),
          );
        }
        const known =
          [
            "/",
            "/shop",
            "/shop/",
            "/story",
            "/story/",
            "/cart",
            "/checkout",
            "/account",
            "/wallet",
            "/orders",
            "/products",
            "/reels",
            "/refer",
          ].includes(route) ||
          /^\/(category|shop|refer)\/[^/]+$/.test(route) ||
          route === "/refer-and-earn" ||
          /^\/all-india\/(?:cart|checkout|orders(?:\/[a-f\d]{24})?)\/?$/i.test(
            route,
          );
        return send(
          known ? 200 : 404,
          "text/html",
          shell(await template(route), origin, route),
        );
      } catch (err) {
        if (id) {
          try {
            return send(
              503,
              "text/html",
              shell(await template(route), origin, route, undefined, true),
            );
          } catch {
            /* Fall through to error middleware */
          }
        }
        if (route === "/sitemap.xml")
          return send(503, "text/plain", "Catalog unavailable");
        next(err);
      }
    };
  return {
    name: "local-catalog-pages",
    async writeBundle() {
      await prerenderStorefront(root, out);
    },
    configResolved(c) {
      root = c.root;
      out = c.build.outDir;
      api = (
        process.env.VITE_API_URL ||
        loadEnv("development", root).VITE_API_URL ||
        ""
      ).replace(/\/$/, "");
    },
    configureServer(s) {
      s.middlewares.use(
        middleware(async (p) =>
          s.transformIndexHtml(
            p,
            await readFile(path.join(root, "index.html"), "utf8"),
          ),
        ),
      );
    },
    configurePreviewServer(s) {
      s.middlewares.use(
        middleware(async () =>
          readFile(path.resolve(root, out, "index.html"), "utf8"),
        ),
      );
    },
  };
}

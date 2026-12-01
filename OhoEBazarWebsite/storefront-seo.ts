import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Connect, Plugin } from "vite";
import { loadEnv } from "vite";
import { pageMeta, type SeoProduct } from "./src/lib/metadata.ts";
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
) {
  const m = pageMeta(origin, pathname, product);
  const head = [
    "<title>" + esc(m.title) + "</title>",
    '<meta name="description" content="' + esc(m.description) + '">',
    '<meta name="robots" content="noindex, follow">',
    '<link rel="canonical" href="' + esc(m.url) + '">',
    ...Object.entries({
      title: m.title,
      description: m.description,
      url: m.url,
      image: m.image,
      type: m.type,
    }).map(
      ([k, v]) => '<meta property="og:' + k + '" content="' + esc(v) + '">',
    ),
    '<meta name="twitter:card" content="summary_large_image">',
    '<script id="store-schema" type="application/ld+json">' +
      JSON.stringify(m.structured).replace(/</g, "\\u003c") +
      "</script>",
  ].join("\n");
  const body = product
    ? '<main><a href="/">Shop</a><h1>' +
      esc(product.name) +
      "</h1><p>" +
      esc(m.description) +
      "</p>" +
      (typeof product.price === "number"
        ? "<p>₹" + esc(String(product.price)) + "</p>"
        : "") +
      "</main>"
    : "<main><h1>" +
      (unavailable ? "Product temporarily unavailable" : esc(m.title)) +
      '</h1><a href="/">Shop OHO E-Bazar</a></main>';
  return html
    .replace(/<title>[^<]*<\/title>/i, "")
    .replace(/<meta name="description"[^>]*>/i, "")
    .replace("</head>", head + "\n</head>")
    // The static splash (index.html) stays the first paint, as in production; crawlable content is for no-JS readers.
    .replace(/(<div id="root">[\s\S]*?<\/div>)(<\/div>)/, (_m, splash: string, end: string) => splash + "<noscript>" + body + "</noscript>" + end);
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
      const route = url.pathname;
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
      const id = productIdFromPath(route);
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
          const paths = ["/"];
          for (let page = 1; ; page++) {
            const result = await json(
              "/public/products?limit=100&page=" + page,
            );
            if (!result) throw Error("Catalog unavailable");
            for (const p of result.data) paths.push(productPath(p));
            if (page >= (result.pagination?.pages ?? 1) || !result.data.length)
              break;
            if (paths.length >= 50000) throw Error("Sitemap index required");
          }
          return send(
            200,
            "application/xml",
            '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
              paths
                .map((p) => "<url><loc>" + esc(origin + p) + "</loc></url>")
                .join("") +
              "</urlset>",
          );
        }
        if (id) {
          const r = await json("/public/product-detail/" + id);
          const product = r?.data[0];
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
            const hero = rows.find((p) => p.inStock !== false && p.thumbnail);
            if (hero?.thumbnail && /^(https?:\/\/|\/[^/])/.test(hero.thumbnail))
              page = page.replace(
                "</head>",
                '<link rel="preload" as="image" href="' +
                  esc(hero.thumbnail) +
                  '"></head>',
              );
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
        const known =
          ["/", "/shop", "/shop/", "/story", "/story/", "/cart", "/checkout", "/account", "/orders", "/products"].includes(route) ||
          /^\/(category|shop)\/[^/]+$/.test(route);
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

import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  isPrivatePage,
  pageMeta,
  seoProductPath,
  type SeoProduct,
} from "./src/lib/metadata.ts";

const PUBLIC_PATHS = ["/", "/shop", "/story", "/all-india"];
export const escapeHtml = (value: string) =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

export function normalizeSeoProduct(
  value: Record<string, unknown>,
  allIndia = false,
  strictIds = true,
): SeoProduct {
  if (
    typeof value._id !== "string" ||
    !value._id.trim() ||
    (strictIds && !/^[a-f\d]{24}$/i.test(value._id)) ||
    typeof value.name !== "string" ||
    !value.name.trim()
  )
    throw new Error("SEO entries require a real product ID and name");
  const price = value.finalPrice ?? value.price;
  return {
    _id: value._id,
    name: value.name.trim(),
    ...(typeof value.shortDescription === "string"
      ? { shortDescription: value.shortDescription }
      : {}),
    ...(typeof value.description === "string"
      ? { description: value.description }
      : {}),
    ...(typeof value.thumbnail === "string"
      ? { thumbnail: value.thumbnail }
      : {}),
    ...(typeof price === "number" && Number.isFinite(price) && price >= 0
      ? { price }
      : {}),
    ...(typeof value.inStock === "boolean"
      ? { inStock: value.inStock }
      : typeof value.stock === "number"
        ? { inStock: value.stock > 0 }
        : {}),
    ...(typeof value.rating === "number" ? { rating: value.rating } : {}),
    ...(typeof value.ratingCount === "number"
      ? { ratingCount: value.ratingCount }
      : {}),
    isDemo: value.isDemo === true,
    ...(allIndia ? { catalog: "all-india" } : {}),
  };
}

function replaceRoot(html: string, content: string) {
  const start = html.indexOf('<div id="root">');
  if (start < 0) throw new Error("Storefront HTML root is missing");
  const tags = /<div\b[^>]*>|<\/div>/g;
  tags.lastIndex = start;
  let depth = 0;
  for (let tag = tags.exec(html); tag; tag = tags.exec(html)) {
    depth += tag[0].startsWith("</") ? -1 : 1;
    if (!depth)
      return (
        html.slice(0, start) +
        '<div id="root">' +
        content +
        "</div>" +
        html.slice(tags.lastIndex)
      );
  }
  throw new Error("Storefront HTML root is incomplete");
}

export function renderPrerenderHtml(
  html: string,
  origin: string,
  route: string,
  options: {
    product?: SeoProduct;
    products?: SeoProduct[];
    local?: boolean;
    unavailable?: boolean;
    snapshotAt?: string;
  } = {},
) {
  const meta = pageMeta(origin, route, options.product);
  const esc = escapeHtml;
  const noindex =
    options.local ||
    isPrivatePage(route) ||
    options.unavailable ||
    meta.title.startsWith("Page unavailable");
  const head = [
    "<title>" + esc(meta.title) + "</title>",
    ...(["/story", "/story/"].includes(route)
      ? [
          '<link rel="preload" as="image" href="/media/products/headphones-sm.webp" imagesrcset="/media/products/headphones-sm.webp 433w, /media/products/headphones.webp 832w" imagesizes="(min-width: 1024px) 26vw, 56vw" fetchpriority="high">',
        ]
      : []),
    ...(["/", "/shop", "/shop/", "/products"].includes(route) ||
    /^\/(?:category|shop)\/[^/]+\/?$/.test(route)
      ? [
          '<link rel="preload" as="image" media="(min-width: 601px)" href="/media/products/headphones-sm.webp" imagesrcset="/media/products/headphones-sm.webp 433w, /media/products/headphones.webp 832w" imagesizes="(min-width: 761px) 40vw, 57vw" fetchpriority="high">',
        ]
      : []),
    '<meta name="description" content="' + esc(meta.description) + '">',
    ...(noindex ? ['<meta name="robots" content="noindex, follow">'] : []),
    '<link rel="canonical" href="' + esc(meta.url) + '">',
    ...Object.entries({
      title: meta.title,
      description: meta.description,
      url: meta.url,
      image: meta.image,
      type: meta.type,
    }).map(
      ([key, value]) =>
        '<meta property="og:' + key + '" content="' + esc(value) + '">',
    ),
    '<meta name="twitter:card" content="summary_large_image">',
    ...(options.snapshotAt
      ? [
          '<meta name="oho-catalog-snapshot" content="' +
            esc(options.snapshotAt) +
            '">',
        ]
      : []),
    '<script id="store-schema" type="application/ld+json">' +
      JSON.stringify(meta.structured).replace(/</g, "\\u003c") +
      "</script>",
  ].join("\n");
  const product = options.product;
  const title = options.unavailable
    ? "Product temporarily unavailable"
    : product?.name || meta.title;
  const cards = (options.products || [])
    .slice(0, 100)
    .map(
      (item) =>
        '<li><a style="color:#9b3c0a" href="' +
        esc(seoProductPath(item)) +
        '">' +
        esc(item.name) +
        "</a>" +
        (typeof item.price === "number"
          ? " — ₹" + esc(String(item.price))
          : "") +
        "</li>",
    )
    .join("");
  const body =
    '<main data-storefront-fallback style="min-height:100vh;box-sizing:border-box;padding:32px;max-width:1200px;margin:auto;background:#f5f3ef;color:#211b16;font-family:system-ui,sans-serif">' +
    '<nav aria-label="Main navigation"><a style="color:#9b3c0a" href="/">OHO E-Bazar</a> · <a style="color:#9b3c0a" href="/shop">Shop</a> · <a style="color:#9b3c0a" href="/all-india">All India products</a></nav>' +
    "<h1>" +
    esc(title) +
    "</h1><p>" +
    esc(meta.description) +
    "</p>" +
    (product?.thumbnail
      ? '<img src="' +
        esc(product.thumbnail) +
        '" alt="' +
        esc(product.name) +
        '" width="480" height="480" style="max-width:100%;height:auto;object-fit:contain">'
      : "") +
    (typeof product?.price === "number"
      ? "<p>₹" + esc(String(product.price)) + "</p>"
      : "") +
    (typeof product?.inStock === "boolean"
      ? "<p>" + (product.inStock ? "In stock" : "Out of stock") + "</p>"
      : "") +
    (product?.isDemo
      ? "<p>Demonstration product with illustrative catalogue data.</p>"
      : "") +
    (cards ? "<h2>Explore products</h2><ul>" + cards + "</ul>" : "") +
    "</main>";
  const clean = html
    .replace(/<title>[\s\S]*?<\/title>/gi, "")
    .replace(
      /<meta\b[^>]*(?:name=["'](?:description|robots|twitter:card|oho-catalog-snapshot)["']|property=["']og:[^"']+["'])[^>]*>/gi,
      "",
    )
    .replace(/<link\b[^>]*rel=["']canonical["'][^>]*>/gi, "")
    .replace(
      /<script\b[^>]*id=["']store-schema["'][^>]*>[\s\S]*?<\/script>/gi,
      "",
    );
  return replaceRoot(clean.replace("</head>", head + "\n</head>"), body);
}

export function sitemapXml(origin: string, products: SeoProduct[] = []) {
  const paths = [
    ...new Set([...PUBLIC_PATHS, ...products.map(seoProductPath)]),
  ];
  if (paths.length > 50000)
    throw new Error("A sitemap index is required for more than 50,000 URLs");
  return (
    '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
    paths
      .map(
        (route) => "<url><loc>" + escapeHtml(origin + route) + "</loc></url>",
      )
      .join("") +
    "</urlset>"
  );
}

export async function prerenderStorefront(root: string, out: string) {
  const originUrl = new URL(
    process.env.STOREFRONT_SITE_ORIGIN || "https://ohoebazar.com",
  );
  if (
    !/^https?:$/.test(originUrl.protocol) ||
    originUrl.pathname !== "/" ||
    originUrl.search ||
    originUrl.hash ||
    originUrl.username ||
    originUrl.password
  )
    throw new Error("STOREFRONT_SITE_ORIGIN must be an HTTP origin");
  const origin = originUrl.origin;
  let products: SeoProduct[] = [],
    allIndiaProducts: SeoProduct[] = [],
    generatedAt = "";
  const filename = process.env.STOREFRONT_SEO_SNAPSHOT;
  if (filename) {
    const input = JSON.parse(
      await readFile(path.resolve(root, filename), "utf8"),
    );
    if (
      !Array.isArray(input.products) ||
      !Array.isArray(input.allIndiaProducts) ||
      typeof input.generatedAt !== "string" ||
      !Number.isFinite(Date.parse(input.generatedAt))
    )
      throw new Error(
        "SEO snapshot needs generatedAt, products and allIndiaProducts",
      );
    generatedAt = input.generatedAt;
    products = input.products.map((item: Record<string, unknown>) =>
      normalizeSeoProduct(item),
    );
    allIndiaProducts = input.allIndiaProducts.map(
      (item: Record<string, unknown>) => normalizeSeoProduct(item, true),
    );
  }
  const folder = path.resolve(root, out);
  const template = await readFile(path.join(folder, "index.html"), "utf8");
  const pages = new Map<
    string,
    { product?: SeoProduct; products?: SeoProduct[] }
  >(
    PUBLIC_PATHS.map((route) => [
      route,
      { products: route === "/all-india" ? allIndiaProducts : products },
    ]),
  );
  for (const product of [...products, ...allIndiaProducts])
    pages.set(seoProductPath(product), { product });
  for (const route of [
    "/cart",
    "/checkout",
    "/account",
    "/orders",
    "/refer-and-earn",
    "/all-india/cart",
    "/all-india/checkout",
    "/all-india/orders",
  ])
    pages.set(route, {});
  for (const [route, data] of pages) {
    const file = path.join(folder, route, "index.html");
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(
      file,
      renderPrerenderHtml(template, origin, route, {
        ...data,
        snapshotAt: generatedAt || undefined,
      }),
    );
  }
  await writeFile(
    path.join(folder, "sitemap.xml"),
    sitemapXml(origin, [...products, ...allIndiaProducts]),
  );
  await writeFile(
    path.join(folder, "robots.txt"),
    "User-agent: *\nAllow: /\nDisallow: /admin/\nDisallow: /vendor/\nDisallow: /api/\nDisallow: /cart\nDisallow: /checkout\nDisallow: /account\nDisallow: /orders\nDisallow: /all-india/cart\nDisallow: /all-india/checkout\nDisallow: /all-india/orders\nDisallow: /refer/\nDisallow: /refer-and-earn\nSitemap: " +
      origin +
      "/sitemap.xml\n",
  );
}

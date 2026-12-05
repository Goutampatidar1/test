import { afterEach, expect, test, vi } from "vitest";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { isPrivatePage, pageMeta } from "../../src/lib/metadata";
import {
  normalizeSeoProduct,
  prerenderStorefront,
  renderPrerenderHtml,
  sitemapXml,
} from "../../storefront-prerender";

const product = {
  _id: "0123456789abcdef01234567",
  name: "Cotton <shirt>",
  finalPrice: 649,
  price: 799,
  stock: 20,
  thumbnail: "/media/shirt.webp",
  description: "<p>Soft cotton</p>",
};
const template =
  '<!doctype html><html><head><title>Old title</title><meta name="description" content="old"><link rel="canonical" href="https://old.invalid"><script id="store-schema" type="application/ld+json">{}</script></head><body><div id="root"><div><p>Loading</p></div></div><style>body{background:#141414}</style><script type="module" src="/app.js"></script></body></html>';

afterEach(() => vi.unstubAllEnvs());

test("brand entry pages preload only the responsive hero image", () => {
  for (const route of ["/story", "/story/"]) {
    const html = renderPrerenderHtml(template, "https://ohoebazar.com", route);
    expect(html).toContain('href="/media/products/headphones-sm.webp"');
    expect(html).toContain(
      'imagesrcset="/media/products/headphones-sm.webp 433w, /media/products/headphones.webp 832w"',
    );
    expect(html).toContain('fetchpriority="high"');
  }
  for (const route of ["/all-india", "/cart"]) {
    expect(
      renderPrerenderHtml(template, "https://ohoebazar.com", route),
    ).not.toContain("imagesrcset=");
  }
});

test("retail collection entries preload the matching responsive editorial image", () => {
  const html = renderPrerenderHtml(template, "https://ohoebazar.com", "/shop");
  expect(html).toContain('imagesizes="(min-width: 761px) 40vw, 57vw"');
  expect(html.match(/rel="preload"/g)).toHaveLength(1);
});

test("shopping home metadata and image preload match the compact retail layout", () => {
  const meta = pageMeta("https://ohoebazar.com", "/");
  expect(meta.title).toBe("OHO E-Bazar | Shop the bazaar");
  expect(meta.description).toContain("Explore products");
  const html = renderPrerenderHtml(template, "https://ohoebazar.com", "/");
  expect(html).toContain('media="(min-width: 601px)"');
  expect(html.match(/rel="preload"/g)).toHaveLength(1);
});

test("All India metadata uses its distinct canonical URL and effective price", () => {
  const normalized = normalizeSeoProduct(product, true);
  const meta = pageMeta(
    "https://ohoebazar.com",
    "/all-india/products/" + product._id,
    normalized,
  );
  expect(meta.url).toBe(
    "https://ohoebazar.com/all-india/products/" + product._id,
  );
  expect(meta.description).toBe("Soft cotton");
  expect(meta.structured["@graph"][1]).toMatchObject({
    offers: { price: 649, availability: "https://schema.org/InStock" },
  });
});

test("snapshot projection drops private data and rejects invalid product identities", () => {
  const normalized = normalizeSeoProduct({
    ...product,
    phone: "private",
    customer: { name: "private" },
    passwordHash: "private",
  });
  expect(normalized).not.toHaveProperty("phone");
  expect(normalized).not.toHaveProperty("passwordHash");
  expect(() =>
    normalizeSeoProduct({ ...product, _id: "../private" }),
  ).toThrow();
  expect(
    normalizeSeoProduct({ ...product, _id: "qa-headphones" }, false, false)._id,
  ).toBe("qa-headphones");
});

test("demo products do not publish purchasable Offer structured data", () => {
  const meta = pageMeta(
    "https://ohoebazar.com",
    "/shop",
    normalizeSeoProduct({ ...product, isDemo: true }),
  );
  expect(meta.structured["@graph"][1]).not.toHaveProperty("offers");
});

test("public HTML has readable semantic product content before JavaScript", () => {
  const html = renderPrerenderHtml(
    template,
    "https://ohoebazar.com",
    "/products/" + product._id,
    { product: normalizeSeoProduct(product) },
  );
  expect(html).toContain("<main data-storefront-fallback");
  expect(html).toContain("<h1>Cotton &lt;shirt&gt;</h1>");
  expect(html).toContain("<p>₹649</p>");
  expect(html).toContain("<p>In stock</p>");
  expect(html).toContain('src="/app.js"');
  expect(html.match(/rel="canonical"/g)).toHaveLength(1);
  expect(html.match(/id="store-schema"/g)).toHaveLength(1);
  expect(html).not.toContain("<noscript>");
});

test.each(["/", "/products/" + product._id])(
  "startup HTML on %s uses a readable light fallback before JavaScript",
  (route) => {
    const normalized = normalizeSeoProduct(product);
    const html = renderPrerenderHtml(template, "https://ohoebazar.com", route, {
      ...(route === "/" ? {} : { product: normalized }),
      products: [normalized],
    });
    const fallback = html.match(/<main data-storefront-fallback[\s\S]*?<\/main>/)?.[0];
    expect(fallback).toBeDefined();
    expect(fallback).toContain("background:#f5f3ef;color:#211b16");
    expect(fallback).toContain('style="color:#9b3c0a"');
    expect(fallback).not.toContain("#f5f1ea");
    expect(fallback).not.toContain("#ffb35c");
    expect(fallback).toContain("Cotton &lt;shirt&gt;");
    expect(fallback).toContain('aria-label="Main navigation"');
    expect(html).toContain('src="/app.js"');
  },
);

test("private pages and local previews retain noindex while public production HTML is indexable", () => {
  for (const route of [
    "/cart",
    "/checkout",
    "/account",
    "/orders",
    "/all-india/cart",
    "/all-india/checkout",
    "/all-india/orders/0123456789abcdef01234567",
    "/refer-and-earn",
    "/refer/ABC",
  ]) {
    expect(isPrivatePage(route)).toBe(true);
    expect(
      renderPrerenderHtml(template, "https://ohoebazar.com", route),
    ).toContain('content="noindex, follow"');
  }
  expect(
    renderPrerenderHtml(template, "http://127.0.0.1:5204", "/", {
      local: true,
    }),
  ).toContain('content="noindex, follow"');
  expect(
    renderPrerenderHtml(template, "https://ohoebazar.com", "/"),
  ).not.toContain('name="robots"');
});

test("sitemap includes public collections and both canonical product families once", () => {
  const local = normalizeSeoProduct(product);
  const india = normalizeSeoProduct(product, true);
  const xml = sitemapXml("https://ohoebazar.com", [local, india, local]);
  expect(xml).toContain("https://ohoebazar.com/shop</loc>");
  expect(xml).toContain("https://ohoebazar.com/all-india</loc>");
  expect(xml).toContain("/all-india/products/" + product._id);
  expect(xml).toContain("https://ohoebazar.com/story</loc>");
  expect(xml.match(/<url>/g)).toHaveLength(6);
  expect(xml).not.toContain("/checkout");
});

test("explicit catalogue snapshot generates static readable product pages and private exclusions", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "oho-seo-"));
  try {
    await mkdir(path.join(root, "dist"));
    await writeFile(path.join(root, "dist/index.html"), template);
    await writeFile(
      path.join(root, "catalog.json"),
      JSON.stringify({
        generatedAt: "2026-12-04T00:00:00Z",
        products: [product],
        allIndiaProducts: [product],
      }),
    );
    vi.stubEnv("STOREFRONT_SEO_SNAPSHOT", "catalog.json");
    vi.stubEnv("STOREFRONT_SITE_ORIGIN", "https://ohoebazar.com");
    await prerenderStorefront(root, "dist");
    const html = await readFile(
      path.join(root, "dist/all-india/products", product._id, "index.html"),
      "utf8",
    );
    expect(html).toContain("<p>₹649</p>");
    expect(html).toContain('content="2026-12-04T00:00:00Z"');
    expect(
      await readFile(path.join(root, "dist/account/index.html"), "utf8"),
    ).toContain('content="noindex, follow"');
    expect(
      await readFile(path.join(root, "dist/robots.txt"), "utf8"),
    ).toContain("Disallow: /admin/");
    expect(
      await readFile(path.join(root, "dist/sitemap.xml"), "utf8"),
    ).toContain("/all-india/products/" + product._id);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

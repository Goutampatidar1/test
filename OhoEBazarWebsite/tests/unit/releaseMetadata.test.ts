import { afterEach, expect, test, vi } from "vitest";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createServer } from "vite";
import { isPrivatePage, pageMeta } from "../../src/lib/metadata";
import {
  prerenderStorefront,
  renderPrerenderHtml,
  sitemapXml,
} from "../../storefront-prerender";
import { storefrontSeo } from "../../storefront-seo";

const origin = "https://ohoebazar.com";
const template =
  '<!doctype html><html><head><title>Old title</title></head><body><div id="root"></div></body></html>';

afterEach(() => vi.unstubAllEnvs());

test.each([
  ["/", "OHO E-Bazar | Shop the bazaar"],
  ["/shop", "OHO E-Bazar | Shop the bazaar"],
  ["/story", "Our story | OHO E-Bazar"],
  ["/all-india", "All India Products | OHO E-Bazar"],
  ["/reels", "Shop Reels | OHO E-Bazar"],
  ["/category/clothing", "OHO E-Bazar | Shop the bazaar"],
  ["/shop/local-vendor", "OHO E-Bazar | Shop the bazaar"],
])(
  "public route %s retains its metadata and canonical after a directory redirect",
  (route, title) => {
    for (const alias of new Set([route, route === "/" ? "/" : route + "/"])) {
      const meta = pageMeta(origin, alias);
      const html = renderPrerenderHtml(template, origin, alias);
      expect(meta.title).toBe(title);
      expect(meta.url).toBe(origin + route);
      expect(html).toContain('rel="canonical" href="' + origin + route + '"');
      expect(html).not.toContain('name="robots"');
    }
  },
);

test.each([
  ["/wallet", "OHO Wallet | OHO E-Bazar"],
  ["/refer", "Refer & Earn | OHO E-Bazar"],
  ["/refer-and-earn", "Refer & Earn | OHO E-Bazar"],
  ["/refer/SYNTHETIC", "Refer & Earn | OHO E-Bazar"],
  [
    "/all-india/orders/0123456789abcdef01234567",
    "All India Products | OHO E-Bazar",
  ],
])("private route %s stays noindex for both slash variants", (route, title) => {
  for (const alias of [route, route + "/"]) {
    expect(isPrivatePage(alias)).toBe(true);
    expect(pageMeta(origin, alias)).toMatchObject({
      title,
      url: origin + route,
    });
    const html = renderPrerenderHtml(template, origin, alias);
    expect(html).toContain('name="robots" content="noindex, follow"');
    expect(html).not.toContain('"@type":"Product"');
  }
  expect(sitemapXml(origin)).not.toContain(origin + route);
});

test("unknown trailing-slash routes remain unavailable and noindex", () => {
  const html = renderPrerenderHtml(template, origin, "/not-a-page/");
  expect(html).toContain("<title>Page unavailable | OHO E-Bazar</title>");
  expect(html).toContain('name="robots" content="noindex, follow"');
});

test("wallet static output is private and robots excludes every referral alias", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "oho-release-metadata-"));
  try {
    await mkdir(path.join(root, "dist"));
    await writeFile(path.join(root, "dist/index.html"), template);
    vi.stubEnv("STOREFRONT_SEO_SNAPSHOT", "");
    vi.stubEnv("STOREFRONT_SITE_ORIGIN", origin);
    await prerenderStorefront(root, "dist");
    const wallet = await readFile(
      path.join(root, "dist/wallet/index.html"),
      "utf8",
    );
    expect(wallet).toContain("<title>OHO Wallet | OHO E-Bazar</title>");
    expect(wallet).toContain('name="robots" content="noindex, follow"');
    const robots = await readFile(path.join(root, "dist/robots.txt"), "utf8");
    expect(robots.split("\n")).toContain("Disallow: /wallet");
    expect(robots.split("\n")).toContain("Disallow: /refer");
    const sitemap = await readFile(path.join(root, "dist/sitemap.xml"), "utf8");
    expect(sitemap).not.toContain("/wallet");
    expect(sitemap).not.toContain("/refer");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("local SEO middleware serves supported UI aliases without turning unknown paths into 200 responses", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "oho-release-routes-"));
  const server = await createServer({
    configFile: false,
    root,
    server: { host: "127.0.0.1", port: 0 },
    plugins: [storefrontSeo()],
  });
  try {
    await writeFile(path.join(root, "index.html"), template);
    await server.listen();
    const address = server.httpServer?.address();
    if (!address || typeof address === "string")
      throw new Error("Missing local test port");
    const base = "http://127.0.0.1:" + address.port;
    for (const route of [
      "/wallet",
      "/reels",
      "/refer",
      "/refer-and-earn",
      "/refer/SYNTHETIC",
    ]) {
      for (const alias of [route, route + "/"]) {
        const response = await fetch(base + alias);
        expect(response.status, alias).toBe(200);
        expect(response.headers.get("x-robots-tag")).toBe("noindex");
        expect(await response.text()).not.toContain("Page unavailable");
      }
    }
    expect((await fetch(base + "/not-a-page/")).status).toBe(404);
    expect((await fetch(base + "/refer/SYNTHETIC/extra")).status).toBe(404);
  } finally {
    await server.close();
    await rm(root, { recursive: true, force: true });
  }
});

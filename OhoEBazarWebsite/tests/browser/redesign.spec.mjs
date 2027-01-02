// Redesign checks across the breakpoint matrix. Runs against the QA build (scripts/qa/serve.mjs) with
// synthetic catalog data and prefers-reduced-motion, so pages render in their final, deterministic state.
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const VIEWPORTS = [
  [360, 740],
  [390, 844],
  [768, 1024],
  [1024, 768],
  [1280, 800],
  [1440, 900],
  [1920, 1080],
];
const PAGES = [
  ["home", "/"],
  ["product", "/shop?product=qa-headphones"],
  ["404", "/no-such-page"],
];

async function open(page, path) {
  await page.route(/https:\/\//, (route) => route.abort());
  await page.goto(path);
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => document.fonts.ready);
}

for (const [w, h] of VIEWPORTS) {
  test.describe(`${w}x${h}`, () => {
    test.use({ viewport: { width: w, height: h } });

    for (const [name, path] of PAGES) {
      test(`@layout ${name}: no horizontal overflow, no clipped headings`, async ({ page }) => {
        await open(page, path);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(overflow, "horizontal overflow in px").toBe(0);
        // Headings must not be cut (Devanagari matras sit above the cap height).
        const clipped = await page.evaluate(() =>
          [...document.querySelectorAll("h1, h2, h3")]
            .filter((el) => el.offsetParent && !el.classList.contains("ohoSrOnly") && getComputedStyle(el).overflow !== "visible" && el.scrollHeight > el.clientHeight + 1)
            .map((el) => el.textContent.trim().slice(0, 40)),
        );
        expect(clipped).toEqual([]);
      });

      test(`@a11y ${name}: no serious or critical axe violations`, async ({ page }) => {
        await open(page, path);
        const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
        const serious = violations
          .filter((v) => v.impact === "serious" || v.impact === "critical")
          .map(({ id, nodes }) => ({ id, targets: nodes.slice(0, 5).map((n) => n.target.join(" ")) }));
        expect(serious).toEqual([]);
      });

      test(`@visual ${name}: full page matches baseline`, async ({ page }) => {
        await open(page, path);
        await expect(page).toHaveScreenshot(`${name}-${w}x${h}.png`, {
          fullPage: true,
          animations: "disabled",
          mask: [page.locator(".cardPrice, [data-price], time")],
          maxDiffPixelRatio: 0.001,
        });
      });
    }
  });
}

test.describe("scroll storyboard", () => {
  for (const [label, viewport] of [["desktop", { width: 1440, height: 900 }], ["mobile", { width: 390, height: 844 }]]) {
    test(`@visual home at 0-100% scroll (${label}): every step has content`, async ({ page }, info) => {
      await page.setViewportSize(viewport);
      await open(page, "/");
      const max = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
      for (const pct of [0, 10, 25, 40, 55, 70, 85, 100]) {
        await page.evaluate((y) => window.scrollTo(0, y), Math.round((max * pct) / 100));
        await page.waitForTimeout(150);
        // A blank gap shows up as the page background under the viewport centre.
        const hit = await page.evaluate(() => {
          const el = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
          return el ? el.tagName : "NONE";
        });
        expect(["HTML", "BODY", "NONE"], `blank viewport at ${pct}%`).not.toContain(hit);
        await info.attach(`${label}-${pct}`, { body: await page.screenshot(), contentType: "image/png" });
      }
    });
  }
});

test("@layout touch targets are at least 44px on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "/");
  const small = await page.evaluate(() =>
    [...document.querySelectorAll(".oho .bar button, .oho .bar a, .oho .dock button, .oho .dock a")]
      .filter((el) => el.offsetParent && el.checkVisibility?.())
      .map((el) => ({ el, r: el.getBoundingClientRect() }))
      .filter(({ r }) => r.width > 0 && (r.width < 44 || r.height < 44))
      .map(({ el, r }) => `${el.getAttribute("aria-label") || el.textContent.trim().slice(0, 24)} ${Math.round(r.width)}x${Math.round(r.height)}`),
  );
  expect(small).toEqual([]);
});

test("@layout the sticky header never covers a focused input", async ({ page }) => {
  await open(page, "/");
  const search = page.getByRole("searchbox", { name: "Search products" });
  await search.scrollIntoViewIfNeeded();
  await search.focus();
  const [input, bar] = await Promise.all([search.boundingBox(), page.locator(".oho > header").boundingBox()]);
  expect(input.y >= bar.y && input.y + input.height <= bar.y + bar.height).toBe(true);
});

test("@e2e console stays clean on the home page", async ({ page }) => {
  const messages = [];
  page.on("console", (m) => ["error", "warning"].includes(m.type()) && messages.push(`${m.type()}: ${m.text()}`));
  page.on("pageerror", (e) => messages.push(`pageerror: ${e.message}`));
  await open(page, "/");
  await page.mouse.wheel(0, 4000);
  await page.waitForTimeout(500);
  // External requests are aborted on purpose in tests; those network errors are not app errors.
  // Firefox logs a generic advisory for any scroll-linked effect; every scroll animation triggers it.
  const advisory = /scroll-linked positioning effect/;
  expect(messages.filter((m) => !/ERR_FAILED|net::/.test(m) && !advisory.test(m))).toEqual([]);
});

test("@e2e /story retains the animated story and its fragment", async ({ page }) => {
  await page.route(/https:\/\//, (route) => route.abort());
  await page.goto("/story#market-film");
  await expect(page).toHaveURL(/\/story#market-film$/);
  await expect(page.locator(".grain-overlay")).toHaveCSS("position", "fixed");
});

test("@e2e browse, open a product and add it to the guest cart", async ({ page }) => {
  await open(page, "/shop");
  await page.getByRole("link", { name: "QA headphones", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Product details", exact: true });
  await expect(dialog.getByRole("heading", { name: "QA headphones" })).toBeVisible();
  await dialog.getByRole("button", { name: "Add to cart", exact: true }).click();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("oho.shop.guest-cart.v1") || '{"lines":[]}').lines.length)).toBe(1);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Cart, 1 items" })).toBeVisible();
});

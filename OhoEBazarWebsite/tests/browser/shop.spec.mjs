import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { themeFixture } from "./fixtures/theme.mjs";

test.beforeEach(async ({ page }) => { await themeFixture(page); });

test("direct home, catalogue and story visits retain their layouts", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Shop your local bazaar", exact: true })).toBeAttached();
  await expect(page.locator(".quads")).toBeVisible();
  await page.goto("/shop");
  await expect(page.getByRole("heading", { name: "All products", exact: true })).toBeVisible();
  await page.goto("/story");
  await expect(page.locator(".grain-overlay")).toHaveCSS("position", "fixed");
});

test("product details preserve the catalogue and return keyboard focus", async ({ page }) => {
  await page.goto("/shop");
  const link = page.getByRole("link", { name: "QA headphones", exact: true });
  await link.focus(); await link.press("Enter");
  const panel = page.getByRole("dialog", { name: "Product details", exact: true });
  await expect(panel.getByRole("heading", { name: "QA headphones", exact: true })).toBeVisible();
  await expect(page).toHaveURL(/product=qa-headphones/);
  await panel.getByRole("button", { name: "Close product details" }).click();
  await expect(page).toHaveURL(/\/shop$/);
  await expect(link).toBeFocused();
});

test("guest quick add saves locally and makes no authenticated cart writes", async ({ page }) => {
  const writes = [];
  page.on("request", r => { if (r.method() === "POST" && r.url().includes("/user/cart")) writes.push(r.url()); });
  await page.goto("/shop");
  await page.getByRole("button", { name: "Add to cart", exact: true }).click();
  await expect(page.getByRole("button", { name: "Cart, 1 items" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "Cart, 1 items" })).toBeVisible();
  expect(writes).toEqual([]);
});

test("fresh details reveal variant controls before a quick add", async ({ page }) => {
  await page.route("**/api/public/product-detail/qa-headphones", route => route.fulfill({ json: { data: [{ _id: "qa-headphones", name: "QA headphones", price: 999, stock: 4, variantType: "multi", combinations: [{ sku: "small", size: "Small", stock: 1, price: 999 }, { sku: "large", size: "Large", stock: 3, price: 1099 }] }] } }));
  await page.goto("/shop");
  await page.getByRole("button", { name: "Add to cart", exact: true }).click();
  const panel = page.getByRole("dialog", { name: "Product details", exact: true });
  await expect(panel.getByRole("button", { name: "Add to cart", exact: true })).toBeDisabled();
  await panel.getByRole("radio", { name: "Small" }).check();
  await expect(panel.getByRole("button", { name: "One more" })).toBeDisabled();
  await panel.getByRole("radio", { name: "Large" }).check();
  await panel.getByRole("button", { name: "One more" }).click();
  await expect(panel.getByRole("button", { name: "Add to cart", exact: true })).toBeEnabled();
});

test("catalogue retries failed requests and search submits with Enter", async ({ page }) => {
  let fail = true;
  await page.route("**/api/public/products?*", route => fail ? route.fulfill({ status: 503, json: { data: [], message: "Unavailable" } }) : route.fallback());
  await page.goto("/shop");
  await expect(page.getByRole("heading", { name: "The shop could not load" })).toBeVisible();
  fail = false;
  await page.getByRole("button", { name: "Try again", exact: true }).click();
  await expect(page.getByRole("link", { name: "QA headphones", exact: true })).toBeVisible();
  const search = page.getByRole("searchbox", { name: "Search products" });
  await search.fill("unknown item"); await search.press("Enter");
  await expect(page.getByRole("heading", { name: "No products match" })).toBeVisible();
  await page.getByRole("button", { name: "Clear search", exact: true }).click();
  await expect(page.getByRole("link", { name: "QA headphones", exact: true })).toBeVisible();
});

test("saved products persist and open with a keyboard", async ({ page }) => {
  await page.goto("/shop");
  await page.getByRole("button", { name: "Save QA headphones", exact: true }).click();
  await page.reload();
  await expect(page.getByRole("button", { name: "Unsave QA headphones", exact: true })).toHaveAttribute("aria-pressed", "true");
  const saved = page.getByRole("button", { name: "Saved items", exact: true });
  if (await saved.isVisible()) await saved.click();
  else await page.getByRole("button", { name: "Saved", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Saved items", exact: true })).toBeVisible();
  await page.getByRole("link", { name: "QA headphones", exact: true }).press("Enter");
  await expect(page.getByRole("dialog", { name: "Product details", exact: true })).toBeVisible();
});

test("catalogue remains accessible with no sideways scroll", async ({ page }) => {
  await page.goto("/shop");
  await expect(page.getByRole("link", { name: "QA headphones", exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(result.violations.map(v => ({ id: v.id, targets: v.nodes.map(n => n.target) }))).toEqual([]);
});

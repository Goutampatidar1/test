// Page URLs for the storefront panels and filtered listings.
import { test, expect } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.route(/https:\/\//, (route) => route.abort());
});

test("@e2e /cart opens the bag", async ({ page }) => {
  await page.goto("/cart");
  await expect(page.getByRole("heading", { name: /Your bag/ }).first()).toBeVisible();
  await expect(page).toHaveURL(/\/cart\?panel=bag$/);
});

test("@e2e /checkout asks a signed-out shopper to sign in", async ({ page }) => {
  await page.goto("/checkout");
  await expect(page.getByRole("dialog").getByRole("textbox").first()).toBeVisible();
  await expect(page.getByRole("dialog")).toContainText(/sign in|mobile|phone/i);
});

test("@e2e /category/:id shows that category's products", async ({ page }) => {
  await page.goto("/category/qa-audio");
  await expect(page.getByRole("heading", { name: "Audio" })).toBeVisible();
  await expect(page.locator(".cardName").filter({ hasText: "QA headphones" })).toBeVisible();
});

test("@e2e /shop/:vendor filters the catalog by seller", async ({ page }) => {
  const seen = [];
  page.on("request", (r) => r.url().includes("/api/public/products") && seen.push(r.url()));
  await page.goto("/shop/qa-vendor");
  await expect(page.locator("#catalog")).toBeVisible();
  await expect.poll(() => seen.some((u) => /vendor(Id)?=qa-vendor/.test(u))).toBe(true);
});

test("@e2e product reviews show the average and a 5-to-1 star breakdown", async ({ page }) => {
  await page.route(/\/api\/public\/product-reviews\//, (r) =>
    r.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        status: true,
        data: [
          { rating: 5, review: "Great sound", user: { name: "Asha" } },
          { rating: 5, review: "", user: { name: "Ravi" } },
          { rating: 3, review: "Okay", user: null },
        ],
        pagination: { pages: 1, total: 3 },
      }),
    }),
  );
  await page.goto("/shop?product=qa-headphones");
  const dialog = page.getByRole("dialog");
  await dialog.getByText("Ratings and reviews").click();
  await expect(dialog.locator(".reviewsAverage")).toContainText("4.3");
  await expect(dialog.locator(".reviewsAverage")).toContainText("3 reviews");
  const bars = dialog.locator(".reviewsBars li");
  await expect(bars.nth(0)).toContainText("2");
  await expect(bars.nth(2)).toContainText("1");
  await expect(dialog.getByText("Great sound")).toBeVisible();
});

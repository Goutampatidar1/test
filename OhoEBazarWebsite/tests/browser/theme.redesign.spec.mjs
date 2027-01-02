import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

import { themeFixture as fixture } from "./fixtures/theme.mjs";
const category = { _id: "qa-audio", name: "Audio" };
const product = { _id: "qa-headphones", name: "QA headphones", thumbnail: "/images/headphones.webp" };
const vendor = { _id: "qa-shop", name: "Fixture shop", city: "Indore", subDistrict: "Indore" };

for (const width of [360, 768, 1280]) {
  test(`theme pages fit ${width}px and keep real product data`, async ({ page }, info) => {
    await fixture(page);
    await page.setViewportSize({ width, height: 900 });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    for (const path of ["/", "/shop", "/shop?product=qa-headphones", "/account", "/account?mode=signup", "/cart", "/refer", "/reels", "/shop?view=sellers"]) {
      await page.goto(path);
      await expect(page.locator(".oho")).toBeVisible();
      await expect(page.locator(".oho > footer")).toBeVisible();
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      expect(await page.locator("body").innerText()).not.toMatch(/OHO-DEMO|Demo Customer|Design preview|No payment is taken/);
      if (path === "/") await page.screenshot({ path: info.outputPath(`home-${width}.png`), fullPage: true });
    }
    expect(errors).toEqual([]);
  });
}

test("Enter opens search results and filters send real category IDs", async ({ page }) => {
  const calls = await fixture(page);
  await page.goto("/");
  await page.getByRole("searchbox", { name: "Search products" }).fill("headphones");
  await page.getByRole("searchbox", { name: "Search products" }).press("Enter");
  await expect(page).toHaveURL(/\/shop\?search=headphones/);
  await expect(page.getByRole("heading", { name: "Results for “headphones”" })).toBeVisible();
  await page.locator("#oho-catalog-filters").getByRole("button", { name: "Audio", exact: true }).click();
  await expect.poll(() => calls.some(c => c.path === "/public/products" && c.query.category === category._id && c.query.search === "headphones")).toBe(true);
  await page.getByRole("searchbox", { name: "Search products" }).fill("unknown");
  await page.getByRole("searchbox", { name: "Search products" }).press("Enter");
  await expect(page.getByRole("heading", { name: "No products match" })).toBeVisible();
});

test("guest cart survives reload, saves items and signs in only at checkout", async ({ page }) => {
  const calls = await fixture(page);
  await page.goto("/shop");
  await page.getByRole("button", { name: "Save QA headphones", exact: true }).click();
  await page.getByRole("button", { name: "Add to cart", exact: true }).click();
  await expect(page.getByRole("button", { name: "Cart, 1 items" })).toBeVisible();
  expect(calls.filter(c => c.method === "POST")).toEqual([]);
  await page.reload();
  await expect(page.getByRole("button", { name: "Unsave QA headphones" })).toBeVisible();
  await page.getByRole("button", { name: "Cart, 1 items" }).click();
  await page.getByRole("button", { name: "Checkout", exact: true }).click();
  await page.getByRole("button", { name: "I Agree & Proceed", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Welcome back." })).toBeVisible();
  await page.getByRole("textbox", { name: "Mobile number" }).fill("9999999999");
  await page.getByRole("button", { name: "Send code", exact: true }).click();
  await page.getByRole("button", { name: "OK", exact: true }).click();
  for (let i = 1; i <= 4; i++) await page.getByRole("textbox", { name: `Digit ${i} of 4` }).fill(String(i));
  await expect(page.getByRole("heading", { name: "Welcome back!" })).toBeVisible();
  await page.getByRole("button", { name: "OK", exact: true }).click();
  await expect(page).toHaveURL(/\/checkout$/);
  await expect(page.getByRole("button", { name: /^Pay ₹/ })).toBeEnabled();
  expect(calls.filter(c => c.path.startsWith("/user/cart-add/"))).toHaveLength(1);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("oho.shop.guest-cart.v1") || '{"lines":[]}').lines)).toEqual([]);
});

test("real variants enforce stock and the product dialog returns focus", async ({ page }) => {
  await fixture(page, { multi: true });
  await page.goto("/shop");
  const link = page.getByRole("link", { name: "QA headphones", exact: true });
  await link.focus(); await link.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Product details", exact: true });
  await expect(dialog.getByRole("radio", { name: "Small" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Add to cart", exact: true })).toBeDisabled();
  await dialog.getByRole("radio", { name: "Small" }).check();
  await expect(dialog.getByRole("button", { name: "One more" })).toBeDisabled();
  await dialog.getByRole("radio", { name: "Large" }).check();
  await expect(dialog.locator(".price").first()).toHaveText("₹1,099");
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
  await expect(link).toBeFocused();
});

test("sign up verifies mobile before creating the real profile payload", async ({ page }) => {
  const calls = await fixture(page);
  await page.goto("/account?mode=signup");
  await page.getByRole("textbox", { name: "Mobile number" }).fill("9999999999");
  await page.getByRole("button", { name: "Send code", exact: true }).click();
  await page.getByRole("button", { name: "OK", exact: true }).click();
  for (let i = 1; i <= 4; i++) await page.getByRole("textbox", { name: `Digit ${i} of 4` }).fill(String(i));
  await page.getByRole("button", { name: "OK", exact: true }).click();
  await page.getByRole("textbox", { name: "Full name" }).fill("Fixture shopper");
  await page.getByRole("combobox", { name: "City", exact: true }).selectOption("city-qa");
  await page.getByRole("combobox", { name: "Tehsil / District", exact: true }).selectOption("area-qa");
  await page.locator("form").getByRole("button", { name: "Create account", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Account created!" })).toBeVisible();
  expect(calls.find(c => c.path === "/user/auth/register/complete").body).toMatchObject({ registrationToken: "verified-fixture", name: "Fixture shopper", cityId: "city-qa", subDistrictId: "area-qa" });
});

test("checkout opens only a stub payment window; orders and wallet stay connected", async ({ page }) => {
  const line = { productId: product._id, productName: product.name, quantity: 1, variantSku: "", unitPrice: 999, vendor };
  const calls = await fixture(page, { signedIn: true, items: [line] });
  await page.addInitScript(() => { window.Razorpay = class { constructor(options) { window.fixtureGatewayOptions = options; } on() {} open() { window.fixtureGatewayOpened = true; } }; });
  await page.goto("/checkout");
  await page.getByRole("button", { name: /^Pay ₹/ }).click();
  await expect.poll(() => page.evaluate(() => window.fixtureGatewayOpened)).toBe(true);
  expect(calls.filter(c => c.path.startsWith("/user/confirm-order-payment/"))).toEqual([]);
  expect(await page.evaluate(() => window.fixtureGatewayOptions.order_id)).toBe("fixture-order");
  await page.goto("/orders");
  await expect(page.getByRole("button", { name: /QA headphones QA-1/ })).toBeVisible();
  await page.goto("/wallet");
  await expect(page.locator(".walletBalanceCard__amount")).toContainText("500");
});

test("Hindi, referral title, reel arrows and keyboard focus are available", async ({ page }) => {
  await fixture(page);
  await page.goto("/refer");
  await expect(page).not.toHaveTitle(/Page unavailable/);
  await page.goto("/reels");
  await expect(page.getByRole("button", { name: "Next reel" }).locator("svg")).toBeVisible();
  await expect(page.getByRole("button", { name: "Previous reel" }).locator("svg")).toBeVisible();
  await page.getByRole("button", { name: "Switch to Hindi" }).click();
  await expect(page.locator(".oho")).toHaveAttribute("lang", "hi");
  await page.goto("/shop");
  await expect(page.getByRole("heading", { name: "सभी उत्पाद" })).toBeVisible();
});

test("catalog and product dialog pass automated accessibility checks", async ({ page }) => {
  await fixture(page);
  await page.goto("/shop");
  await expect(page.getByRole("link", { name: "QA headphones", exact: true })).toBeVisible();
  for (const modal of [false, true]) {
    if (modal) await page.getByRole("link", { name: "QA headphones", exact: true }).click();
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect(results.violations.map(v => ({ id: v.id, targets: v.nodes.map(n => n.target) }))).toEqual([]);
  }
});

test("invalid OTP never creates a customer session", async ({ page }) => {
  await fixture(page);
  await page.route("**/api/user/auth/otp/verify", route => route.fulfill({ status: 400, json: { data: [], message: "Invalid verification code" } }));
  await page.goto("/account");
  await page.getByRole("textbox", { name: "Mobile number" }).fill("9999999999");
  await page.getByRole("button", { name: "Send code", exact: true }).click();
  await page.getByRole("button", { name: "OK", exact: true }).click();
  for (let i = 1; i <= 4; i++) await page.getByRole("textbox", { name: `Digit ${i} of 4` }).fill("9");
  await expect(page.getByRole("alert")).toContainText("Invalid verification code");
  expect(await page.evaluate(() => sessionStorage.getItem("oho.shop.session"))).toBeNull();
});

test("white product photos blend while dark photos retain their backgrounds", async ({ page }) => {
  await fixture(page);
  await page.route("**/media/photo-*.svg", route => {
    const background = route.request().url().includes("white") ? "white" : "#171717";
    return route.fulfill({ contentType: "image/svg+xml", body: `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect width="100" height="100" fill="${background}"/><circle cx="50" cy="50" r="20" fill="red"/></svg>` });
  });
  await page.route("**/api/public/products?*", route => route.fulfill({ json: { data: ["white", "dark", "repeat"].map(color => ({ _id: color, name: color + " photo", price: 10, thumbnail: `/media/photo-${color === "repeat" ? "white" : color}.svg` })) } }));
  await page.goto("/shop");
  const white = page.locator(".card").filter({ hasText: "white photo" }).locator("img");
  const dark = page.locator(".card").filter({ hasText: "dark photo" }).locator("img");
  await expect(white).toHaveCSS("mix-blend-mode", "multiply");
  await expect(dark).toHaveCSS("mix-blend-mode", "normal");
  await expect(white).toHaveCSS("object-fit", "contain");
  await expect(dark).toHaveCSS("object-fit", "cover");
  await expect(page.locator(".card").filter({ hasText: "repeat photo" }).locator("img")).toHaveCSS("mix-blend-mode", "multiply");
});

test("cart flight follows motion preference and cleans up", async ({ page }) => {
  await fixture(page);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/shop");
  await page.getByRole("button", { name: "Add to cart", exact: true }).click();
  await expect(page.locator("[data-cart-flight]")).toHaveCount(1);
  await expect(page.locator("[data-cart-flight]")).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByRole("button", { name: "Increase QA headphones", exact: true }).click();
  await expect(page.getByRole("button", { name: "Cart, 2 items" })).toBeVisible();
  await expect(page.locator("[data-cart-flight]")).toHaveCount(0);
});

test("missing server totals block checkout without inventing a free total", async ({ page }) => {
  const calls = await fixture(page, { signedIn: true });
  await page.route("**/api/user/cart", route => route.fulfill({ json: { data: [{ productId: "qa-headphones", productName: "QA headphones", quantity: 1, unitPrice: 999, variantSku: "" }] } }));
  await page.goto("/checkout");
  await expect(page.getByRole("alert")).toContainText("Cart totals are unavailable");
  await expect(page.getByRole("button", { name: /^Pay/ })).toHaveCount(0);
  expect(calls.filter(call => call.path === "/user/checkout")).toEqual([]);
});

test("offers use the existing backend discount filter", async ({ page }) => {
  const calls = await fixture(page);
  await page.goto("/shop?offers=1");
  await expect(page.getByRole("heading", { name: "Offers on this page" })).toBeVisible();
  await expect.poll(() => calls.some(call => call.path === "/public/products" && call.query.minDiscount === "1")).toBe(true);
});

test("closing a loading product keeps catalogue metadata after its delayed response", async ({ page }) => {
  await fixture(page);
  let completed = false;
  await page.route("**/api/public/product-detail/qa-headphones", async route => {
    await new Promise(resolve => setTimeout(resolve, 350));
    await route.fulfill({ json: { data: [{ _id: "qa-headphones", name: "Delayed product", price: 999 }] } }).catch(() => {});
    completed = true;
  });
  await page.goto("/shop");
  await page.getByRole("link", { name: "QA headphones", exact: true }).click();
  await page.getByRole("button", { name: "Close product details" }).click();
  await expect.poll(() => completed).toBe(true);
  await expect(page).toHaveURL(/\/shop$/);
  await expect(page).not.toHaveTitle(/Delayed product/);
  await expect(page.getByRole("dialog", { name: "Product details", exact: true })).not.toBeVisible();
});

test("product dialog announces cart errors and a successful retry inside the dialog", async ({ page }) => {
  await fixture(page, { signedIn: true });
  await page.route("**/api/user/cart-add/qa-headphones", route => route.fulfill({ status: 409, json: { data: [], message: "Stock changed. Please try again." } }));
  await page.goto("/shop");
  await page.getByRole("link", { name: "QA headphones", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Product details", exact: true });
  await dialog.getByRole("button", { name: "Add to cart", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("Stock changed");
  await page.unroute("**/api/user/cart-add/qa-headphones");
  await dialog.getByRole("button", { name: "Add to cart", exact: true }).click();
  await expect(dialog.getByRole("status").filter({ hasText: "Added to cart" })).toBeVisible();
});

test("a failed cart refresh requires reloading server totals before checkout", async ({ page }) => {
  const calls = await fixture(page, { signedIn: true });
  let failRefresh = true;
  await page.route("**/api/user/cart", route => failRefresh && calls.some(call => call.path.startsWith("/user/cart-add/") && call.method === "POST")
    ? route.fulfill({ status: 503, json: { data: [], message: "Cart refresh failed" } }) : route.fallback());
  await page.goto("/shop");
  await page.getByRole("button", { name: "Add to cart", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Cart refresh failed");
  await page.getByRole("button", { name: "Cart, 0 items" }).click();
  await expect(page.getByRole("button", { name: "Checkout", exact: true })).toHaveCount(0);
  failRefresh = false;
  await page.getByRole("button", { name: "Reload", exact: true }).click();
  await expect(page.locator(".lines")).toContainText("QA headphones");
  await expect(page.getByRole("button", { name: "Checkout", exact: true })).toBeEnabled();
});

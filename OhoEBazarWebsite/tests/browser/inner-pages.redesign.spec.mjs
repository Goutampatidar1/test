import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const id = "bbbbbbbbbbbbbbbbbbbbbbbb";
async function setup(page) {
  await page.addInitScript(() => { sessionStorage.setItem("oho.shop.session", "fixture-inner-pages"); localStorage.setItem("oho-lang", "en"); });
  await page.route("https://**/*", route => route.abort());
  await page.route("**/media/inner-fixture.svg", route => route.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="500" height="500"><rect width="500" height="500" fill="#f2e7fa"/><rect x="140" y="160" width="220" height="230" rx="24" fill="#e2b17d"/><path d="M190 160v-30a60 60 0 0 1 120 0v30" fill="none" stroke="#865c38" stroke-width="18"/></svg>' }));
  const product = { _id: id, name: "Fixture Cotton Bag", price: 450, stock: 6, inStock: true, variantType: "single", moq: 1,
    thumbnail: "/media/inner-fixture.svg", gallery: ["/media/inner-fixture.svg"], description: "Fixture product description." };
  const summary = { subTotal: 450, taxTotal: 0, shippingCharge: 40, grandTotal: 490 };
  await page.route("**/api/**", async route => {
    expect(route.request().method(), "visual checks must not write customer data").toBe("GET");
    const path = new URL(route.request().url()).pathname;
    let data = [];
    if (path.endsWith("/user/auth/me")) data = [{ user: { _id: "aaaaaaaaaaaaaaaaaaaaaaaa", name: "Fixture Shopper", phone: "9000000000", email: "fixture@example.invalid", city: "Fixture City", subDistrict: "Fixture Tehsil" } }];
    else if (path.endsWith("/user/order-history")) data = [
      { orderId: "fixture-order-one", orderNumber: "ORD-FIXTURE-1", productName: "Fixture Cotton Bag", thumbnail: "/media/inner-fixture.svg", orderStatus: "processing", statusLabel: "Processing", totalAmount: 490, itemCount: 1, groupDateLabel: "31 December 2026" },
      { orderId: "fixture-order-two", orderNumber: "ORD-FIXTURE-2", productName: "Fixture Home Essentials", thumbnail: "/media/inner-fixture.svg", orderStatus: "delivered", statusLabel: "Delivered", totalAmount: 650, itemCount: 2, groupDateLabel: "28 December 2026" },
    ];
    else if (path.endsWith("/user/wallet")) data = [{ walletBalance: 500 }];
    else if (path.endsWith("/user/cart")) data = [{ productId: id, productName: product.name, quantity: 1, unitPrice: 450, variantSku: "", thumbnail: product.thumbnail }];
    else if (path.endsWith("/user/shipping-addresses")) data = [{ _id: "fixture-address", fullName: "Fixture Shopper", phone: "9000000000", addressLine: "Fixture House, Fixture City", city: "Fixture City", subDistrict: "Fixture Tehsil", pincode: "452001", ecomAvailable: true }];
    else if (path.includes("/public/product-detail/")) data = [product];
    else if (path.endsWith("/public/app-config")) data = [{ payment_methods: [{ type: "cod", isActive: true }, { type: "online", isActive: true }] }];
    await route.fulfill({ json: { status: true, message: "Fixture", data, summary, categories: [], pagination: { page: 1, pages: 1, total: 0 } } });
  });
}

for (const width of [360, 1440]) {
  test(`existing commerce pages retain controls and fit at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 950 }); await setup(page);
    const views = [
      ["/orders", ".ordersPage", "orders"], ["/account", ".accountWorkspace", "account"],
      ["/cart", ".retailCartLayout", "cart"], ["/checkout", ".checkout", "checkout"],
      ["/wallet", ".walletPage", "wallet"], [`/products/${id}-fixture-cotton-bag`, ".detail", "product"],
    ];
    for (const [url, selector, name] of views) {
      await page.goto(url); await expect(page.locator(selector)).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), name + " horizontal overflow").toBe(false);
      await page.screenshot({ path: testInfo.outputPath(`${name}-${width}.png`), fullPage: true });
      if (name === "orders") {
        await expect(page.locator(".ordersFilters button")).toHaveCount(4);
        await page.getByRole("button", { name: "Delivered", exact: true }).click();
        await expect(page.locator(".orderCard")).toHaveCount(1);
        const accessibility = await new AxeBuilder({ page }).include(".ordersPage").analyze();
        expect(accessibility.violations).toEqual([]);
      }
      if (name === "account") {
        await expect(page.getByRole("button", { name: "Save changes", exact: true })).toBeVisible();
        await expect(page.locator('input[name="name"]')).toHaveValue("Fixture Shopper");
      }
      if (name === "checkout") await expect(page.getByRole("button", { name: "Place order", exact: true })).toBeEnabled();
    }
  });
}

test("standalone referral and All India pages keep their routes and headings", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 360, height: 900 });
  await setup(page);
  await page.goto("/refer-and-earn");
  await expect(page.locator(".refHero h1")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  await page.screenshot({ path: testInfo.outputPath("referral-mobile.png"), fullPage: true });
  await page.goto("/all-india");
  await expect(page.locator(".indiaPage h1").first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  await page.screenshot({ path: testInfo.outputPath("all-india-mobile.png"), fullPage: true });
});

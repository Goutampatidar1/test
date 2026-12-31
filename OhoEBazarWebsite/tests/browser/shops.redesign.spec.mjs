import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const vendor = "aaaaaaaaaaaaaaaaaaaaaaaa";
const productId = "bbbbbbbbbbbbbbbbbbbbbbbb";
async function fixture(page, { signedIn = false, empty = false } = {}) {
  const state = { fail: false, profileReads: 0 };
  await page.addInitScript(signed => {
    localStorage.setItem("oho-lang", "en");
    if (signed) sessionStorage.setItem("oho.shop.session", "fixture-shop-session");
  }, signedIn);
  await page.route("**/media/qa-shop.svg", route => route.fulfill({ contentType: "image/svg+xml",
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="960" height="640"><rect width="960" height="640" fill="#edddf3"/><rect x="170" y="120" width="620" height="440" rx="24" fill="#fffaf5"/><path d="M150 120h660v80H150z" fill="#ff8a35"/><path d="M240 260h480v240H240z" fill="#79c6bc"/></svg>' }));
  const product = { _id: productId, name: "Fixture Cotton Bag", price: 150, stock: 4, inStock: true,
    variantType: "single", thumbnail: "/media/qa-shop.svg", gallery: ["/media/qa-shop.svg"],
    category: { _id: "cccccccccccccccccccccccc", name: "Fashion" }, vendor: { _id: vendor, name: "Fixture Bazaar Shop" } };
  await page.route("**/api/**", async route => {
    const url = new URL(route.request().url());
    let data = [], total = 0;
    if (url.pathname.includes("/vendor-profile/")) {
      state.profileReads++;
      if (state.fail) return route.fulfill({ status: 503, json: { status: false, message: "Fixture shop is temporarily unavailable", data: [] } });
      data = [{ _id: vendor, name: "Fixture Bazaar Shop", coverImage: "/media/qa-shop.svg",
        about: "Everyday finds from a local fixture shop.", fullAddress: "Fixture Lane, Fixture City", location: "Fixture City",
        phone: "9999999999", canCall: false, showPhoneOnApp: false, productCount: empty ? 0 : 1,
        shopPhotos: empty ? [] : ["/media/qa-shop.svg"] }];
    } else if (url.pathname.endsWith("/nearby-vendors")) data = [{ _id: vendor, name: "Fixture Bazaar Shop", productCount: 1, coverImage: "/media/qa-shop.svg", city: "Fixture City" }];
    else if (url.pathname.endsWith("/user/auth/me")) data = [{ user: { name: "Fixture customer", city: "Fixture City", subDistrict: "Fixture Tehsil" } }];
    else if (url.pathname.endsWith("/products")) { data = empty ? [] : [product]; total = data.length; }
    else if (url.pathname.includes("/product-detail/")) data = [{ ...product, description: "Fixture product details", similarProducts: Array.from({ length: 8 }, (_, i) => ({ ...product, _id: `ccccccccccccccccccccccc${i}`, name: `Fixture recommendation ${i + 1}` })) }];
    await route.fulfill({ json: { status: true, message: "Fixture", data, pagination: { page: 1, pages: 1, total },
      summary: { subTotal: 0, taxTotal: 0, shippingCharge: 0, grandTotal: 0 } } });
  });
  return state;
}

for (const width of [360, 768, 1440]) {
  test(`shop details, gallery and product navigation at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: width === 1440 ? "no-preference" : "reduce" });
    const state = await fixture(page);
    await page.goto(`/shop?vendor=${vendor}`);
    await expect(page.getByRole("heading", { name: "Fixture Bazaar Shop", exact: true })).toBeVisible();
    await expect(page.locator(".shopDetailsCover img")).toBeVisible();
    const cover = await page.locator(".shopDetailsCover").boundingBox();
    const image = await page.locator(".shopDetailsCover img").boundingBox();
    expect(image.height).toBeLessThanOrEqual(cover.height);
    await expect(page.locator(".shopDetailsCover img")).toHaveCSS("object-fit", "contain");
    await expect(page.getByText("Everyday finds from a local fixture shop.")).toBeVisible();
    await expect(page.locator('a[href^="tel:"]')).toHaveCount(0);
    await expect(page.locator("#nearby-shops")).toHaveCount(0);
    const view = page.getByRole("button", { name: "View all (1)", exact: true });
    await view.focus(); await page.keyboard.press("Enter");
    await expect(page.locator(".shopDetailsGallery")).toBeVisible();
    await page.keyboard.press("Escape"); await expect(view).toBeFocused();
    await expect(page.locator("body")).not.toHaveCSS("overflow", "hidden");
    const reads = state.profileReads;
    await page.getByRole("link", { name: "Our Products", exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`vendor=${vendor}.*#catalog`));
    await expect(page.locator("#shop-products-heading")).toBeFocused();
    await expect(page.locator("#shop-products-heading")).toHaveCSS("opacity", "1");
    expect(state.profileReads).toBe(reads);
    const heading = await page.locator("#shop-products-heading").boundingBox();
    const header = await page.locator(".bar").boundingBox();
    expect(heading.y).toBeGreaterThanOrEqual(header.y + header.height);
    expect(heading.y).toBeLessThan(900);
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
    await page.reload();
    await expect(page.getByRole("heading", { name: "Fixture Bazaar Shop", exact: true })).toBeVisible();
    await expect.poll(async () => (await page.locator("#shop-products-heading").boundingBox()).y).toBeLessThan(900);
    const link = page.getByRole("link", { name: "Fixture Cotton Bag", exact: true });
    await expect(link).toHaveAttribute("href", `/products/${productId}-fixture-cotton-bag`);
    await link.click();
    await expect(page.getByRole("dialog").getByRole("heading", { name: "Fixture Cotton Bag", exact: true })).toBeVisible();
    const similar = page.getByRole("dialog").getByRole("region", { name: "Similar products" });
    await expect(similar.getByRole("heading", { name: "You may also like" })).toBeVisible();
    await similar.scrollIntoViewIfNeeded();
    const section = await similar.boundingBox();
    const detail = await page.getByRole("dialog").locator(".detail").boundingBox();
    const information = await page.getByRole("dialog").locator(".productInformation").boundingBox();
    expect(section.width).toBeGreaterThan(detail.width * .9);
    expect(section.y).toBeGreaterThanOrEqual(information.y + information.height - 1);
    const cards = similar.locator(".homeProductCard");
    await expect(cards).toHaveCount(8);
    expect((await cards.first().boundingBox()).width).toBeGreaterThan(width === 360 ? 95 : 180);
    expect(await similar.evaluate(el => el.scrollWidth > el.clientWidth + 1)).toBe(false);
    await similar.screenshot({ path: test.info().outputPath(`modal-recommendations-${width}.png`) });
  });
}

for (const width of [360, 768, 1440]) test(`compact nearby shop cards open the shop overview at ${width}px`, async ({ page }, testInfo) => {
  await page.setViewportSize({ width, height: 900 });
  await fixture(page, { signedIn: true });
  await page.goto("/");
  const link = page.locator(".nearbyShopGrid a").first();
  await expect(link).toHaveAttribute("href", `/shop?vendor=${vendor}`);
  await link.scrollIntoViewIfNeeded();
  const bounds = await link.boundingBox();
  expect(bounds.width).toBeLessThanOrEqual(281);
  expect(bounds.height).toBeLessThan(400);
  await expect(link).toContainText("1 product");
  await expect(link).toContainText("Fixture City");
  await page.locator("#nearby-shops").screenshot({ path: testInfo.outputPath(`nearby-shops-${width}.png`) });
  await link.click();
  await expect(page.getByRole("heading", { name: "Fixture Bazaar Shop", exact: true })).toBeVisible();
  expect(new URL(page.url()).hash).toBe("");
  await expect(page.locator("#nearby-shops")).toHaveCount(0);
});

test("shop details handle API errors, retry, empty photos and empty products", async ({ page }) => {
  const state = await fixture(page, { empty: true }); state.fail = true;
  await page.goto(`/shop?vendor=${vendor}`);
  await expect(page.locator(".shopDetails [role=alert]")).toContainText("temporarily unavailable");
  state.fail = false;
  await page.locator(".shopDetails").getByRole("button", { name: "Retry", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Fixture Bazaar Shop", exact: true })).toBeVisible();
  await expect(page.getByText("No shop photos added yet.")).toBeVisible();
  await expect(page.getByText("No products match this selection.")).toBeVisible();
  await expect(page.locator(".shopDetails").getByRole("button", { name: /View all/ })).toHaveCount(0);
  const accessibility = await new AxeBuilder({ page }).include(".shopDetails").analyze();
  expect(accessibility.violations).toEqual([]);
});

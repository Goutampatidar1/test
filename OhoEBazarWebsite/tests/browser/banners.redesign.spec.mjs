import { test, expect } from "@playwright/test";

async function setup(page, small = false) {
  await page.addInitScript(() => {
    localStorage.setItem("oho-lang", "en"); sessionStorage.setItem("oho.shop.session", "fixture-banner-session");
  });
  await page.route("**/media/banner-fixture-*.svg", route => {
    const width = small ? 339 : 2600, height = small ? 128 : 1000;
    return route.fulfill({ contentType: "image/svg+xml", body: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 2600 1000"><rect width="2600" height="1000" fill="#ffdba8"/><rect x="80" y="80" width="2440" height="840" rx="50" fill="#a6dcd4"/></svg>` });
  });
  await page.route("**/api/**", route => {
    const path = new URL(route.request().url()).pathname;
    let data = [];
    if (path.endsWith("/user/auth/me")) data = [{ user: { city: "Fixture City", subDistrict: "Fixture Tehsil" } }];
    if (path.endsWith("/public/banners")) data = [{ _id: "fixture-regular", image: "/media/banner-fixture-regular.svg", title: "Fixture banner" }];
    if (path.endsWith("/user/promotional-banners")) data = [1, 2].map(index => ({ _id: `fixture-sponsored-${index}`, ownerType: "ecom",
      image: `/media/banner-fixture-${index}.svg`, title: `Fixture promotion ${index}`, vendorId: "aaaaaaaaaaaaaaaaaaaaaaaa" }));
    return route.fulfill({ json: { status: true, message: "Fixture", data, pagination: { total: 0, pages: 1 },
      summary: { subTotal: 0, taxTotal: 0, shippingCharge: 0, grandTotal: 0 } } });
  });
}

for (const width of [360, 1920]) {
  test(`promotional banner uses the original source at the proper wide ratio at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await setup(page); await page.goto("/");
    const section = page.getByRole("region", { name: "Sponsored shops", exact: true });
    await section.scrollIntoViewIfNeeded();
    const image = section.locator(".shopBanner img").first(); await expect(image).toBeVisible();
    await expect.poll(() => image.evaluate(node => node.naturalWidth)).toBe(2600);
    const frame = await section.locator(".shopBannerMedia").first().boundingBox();
    const size = await image.boundingBox();
    expect(Math.abs(frame.width / frame.height - 2.6)).toBeLessThan(.01);
    expect(size.width).toBeCloseTo(frame.width, 0); expect(size.height).toBeCloseTo(frame.height, 0);
    expect(size.width).toBeLessThanOrEqual(2600);
    await expect(image).toHaveCSS("filter", "none");
    await expect(image).toHaveCSS("object-fit", "fill");
    expect(await image.evaluate(node => new URL(node.currentSrc).pathname)).toBe("/media/banner-fixture-1.svg");
    await expect(section.locator(".shopBanner").first()).toHaveAttribute("href", "/shop?vendor=aaaaaaaaaaaaaaaaaaaaaaaa#catalog");
    await section.getByRole("button", { name: "Show banner 2 of 2" }).click();
    await expect(section.getByRole("button", { name: "Show banner 2 of 2" })).toHaveAttribute("aria-pressed", "true");
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  });
}

test("legacy small banners remain supported and hover does not pause autoplay", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await setup(page, true); await page.goto("/");
  const section = page.getByRole("region", { name: "Sponsored shops", exact: true });
  await section.scrollIntoViewIfNeeded(); await section.locator(".shopBannerRail").hover();
  await expect.poll(() => section.locator("img").first().evaluate(node => node.naturalWidth)).toBe(339);
  await expect(section.getByRole("button", { name: "Show banner 2 of 2" })).toHaveAttribute("aria-pressed", "true", { timeout: 6000 });
});

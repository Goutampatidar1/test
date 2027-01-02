import { test, expect } from "@playwright/test";

async function setup(page, { portrait = false, signedIn = true } = {}) {
  await page.addInitScript(signed => {
    localStorage.setItem("oho-lang", "en");
    if (signed) sessionStorage.setItem("oho.shop.session", "fixture-banner-session");
  }, signedIn);
  await page.route("**/media/banner-fixture-*.svg", route => {
    const width = portrait ? 339 : 2600, height = portrait ? 480 : 1000;
    return route.fulfill({ contentType: "image/svg+xml", body: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="${width}" height="${height}" fill="#ffdba8"/><rect x="20" y="20" width="${width - 40}" height="${height - 40}" rx="20" fill="#a6dcd4"/></svg>` });
  });
  await page.route("**/api/**", route => {
    const path = new URL(route.request().url()).pathname;
    let data = [];
    if (path.endsWith("/user/auth/me")) data = [{ user: { city: "Fixture City", cityId: "fixture-city", subDistrict: "Fixture Tehsil", subDistrictId: "fixture-area" } }];
    if (path.endsWith("/public/banners")) data = [{ _id: "fixture-regular", image: "/media/banner-fixture-regular.svg", title: "Fixture banner" }];
    if (path.endsWith("/user/promotional-banners")) data = [1, 2].map(index => ({ _id: `fixture-sponsored-${index}`, ownerType: "ecom", image: `/media/banner-fixture-${index}.svg`, title: `Fixture promotion ${index}`, vendorId: "aaaaaaaaaaaaaaaaaaaaaaaa" }));
    return route.fulfill({ json: { status: true, message: "Fixture", data, pagination: { total: 0, pages: 1 }, summary: { subTotal: 0, taxTotal: 0, shippingCharge: 0, grandTotal: 0 } } });
  });
}

for (const width of [360, 1920]) {
  test(`dynamic API banners replace the artwork and fit ${width}px without cropping`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await setup(page); await page.goto("/");
    const section = page.getByRole("region", { name: "Offers", exact: true });
    await expect(section.locator(".apiSlide")).toHaveCount(3);
    await expect(section.locator(".say,.cast,.waves")).toHaveCount(0);
    const image = section.locator(".apiSlide img").first();
    await expect(image).toBeVisible();
    expect(await image.evaluate(node => node.naturalWidth)).toBe(2600);
    const frame = await section.locator(".apiSlide").first().boundingBox();
    const size = await image.boundingBox();
    expect(frame.width).toBeCloseTo(width, 0);
    expect(frame.height).toBeCloseTo(width <= 860 ? Math.max(190, Math.min(width * .42, 300)) : Math.max(280, Math.min(width * .3, 440)), 0);
    expect(size.width).toBeCloseTo(frame.width, 0);
    expect(size.height).toBeCloseTo(frame.height, 0);
    await expect(image).toHaveCSS("object-fit", "fill");
    await expect(section.locator('.bannerAtmosphere')).toHaveCount(0);
    await section.getByRole("button", { name: "Offer 2 / 3", exact: true }).click();
    await expect(section.getByRole("button", { name: "Offer 2 / 3", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(section.locator(".apiSlide.on a")).toHaveAttribute("href", "/shop?vendor=aaaaaaaaaaaaaaaaaaaaaaaa#catalog");
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  });
}

test("portrait banners appear in the dynamic hero with their entire image preserved", async ({ page }) => {
  await setup(page, { portrait: true }); await page.goto("/");
  const section = page.getByRole("region", { name: "Offers", exact: true });
  await expect(section.locator(".apiSlide")).toHaveCount(3);
  const image = section.locator(".apiSlide img").first();
  await expect(image).toBeVisible();
  expect(await image.evaluate(node => node.naturalHeight)).toBe(480);
  await expect(image).toHaveCSS("object-fit", "fill");
  const frame = await image.boundingBox();
  expect(frame.height).toBeLessThanOrEqual(440);
  await expect(page.locator(".apiBannerPromos")).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1, name: "Shop your local bazaar" })).toHaveCount(1);
});

test("city IDs retain city-name targeting and exclude non-commerce advertisements", async ({ page }) => {
  await setup(page);
  const requests = [];
  page.on("request", request => { if (request.url().includes("/api/")) requests.push(new URL(request.url())); });
  const image = "/media/banner-fixture-regular.svg";
  await page.route("**/api/public/banners?*", route => route.fulfill({ json: { data: [{ _id: "shared", title: "Shop offer", image }, { _id: "venue", title: "Venue offer", image, targetType: "venue" }] } }));
  await page.route("**/api/user/promotional-banners?*", route => route.fulfill({ json: { data: [{ _id: "shared", title: "Shop offer", image, ownerType: "ecom" }, { _id: "service", title: "Service offer", image, ownerType: "service" }] } }));
  await page.goto("/");
  await expect.poll(() => requests.some(url => url.pathname.endsWith("/public/banners") && url.searchParams.get("city") === "Fixture City" && url.searchParams.get("type") === "user")).toBe(true);
  await expect.poll(() => requests.some(url => url.pathname.endsWith("/user/promotional-banners") && url.searchParams.get("cityId") === "fixture-city")).toBe(true);
  await expect(page.locator(".apiSlide")).toHaveCount(1);
  await expect(page.getByRole("img", { name: "Shop offer", exact: true })).toBeVisible();
  await expect(page.getByRole("img", { name: /Venue offer|Service offer/ })).toHaveCount(0);
  await expect(page.locator(".bannerControls")).toHaveCount(0);
});

test("guest sees public banners without making authenticated promotion requests", async ({ page }) => {
  await setup(page, { signedIn: false });
  const requests = [];
  page.on("request", request => requests.push(request.url()));
  await page.goto("/");
  await expect(page.locator(".apiSlide")).toHaveCount(1);
  expect(requests.some(url => url.includes("/user/promotional-banners"))).toBe(false);
});

for (const state of ["empty", "failed", "broken"]) {
  test(`${state} dynamic banner data collapses without restoring the coded hero`, async ({ page }) => {
    await setup(page, { signedIn: false });
    await page.route("**/api/public/banners?*", route => route.fulfill(state === "failed" ? { status: 503, json: { data: [] } } : { json: { data: state === "empty" ? [] : [{ _id: "broken", image: "/media/banner-broken.svg" }] } }));
    await page.route("**/media/banner-broken.svg", route => route.fulfill({ status: 404, body: "missing" }));
    await page.goto("/");
    await expect(page.locator(".dynamicBannerLoading")).toHaveCount(0);
    await expect(page.locator(".banners")).toHaveCount(0);
    await expect(page.getByText("Shop more,", { exact: true })).toHaveCount(0);
  });
}

test("banner controls support arrows, keyboard and reduced motion without autoplay", async ({ page }) => {
  await setup(page); await page.goto("/");
  const section = page.getByRole("region", { name: "Offers", exact: true });
  await expect(section.locator(".apiSlide")).toHaveCount(3);
  await section.getByRole("button", { name: "Next offer", exact: true }).click();
  await expect(section.getByRole("button", { name: "Offer 2 / 3", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("ArrowRight");
  await expect(section.getByRole("button", { name: "Offer 3 / 3", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(section.locator('.apiSlide[aria-hidden="false"] a')).toHaveAttribute("tabindex", "0");
  await expect(section.getByRole("button", { name: /slideshow/ })).toHaveCount(0);
  await page.clock.install(); await page.clock.fastForward(6000);
  await expect(section.getByRole("button", { name: "Offer 3 / 3", exact: true })).toHaveAttribute("aria-pressed", "true");
});

test("slideshow pauses on hover and Escape without a play button", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await setup(page); await page.goto("/");
  const section = page.getByRole("region", { name: "Offers", exact: true });
  await expect(section.locator(".apiSlide")).toHaveCount(3);
  await page.mouse.move(0, 0);
  // Allow the actual visibility observer and native smooth-scroll clock to run.
  await expect(section.getByRole("button", { name: "Offer 2 / 3", exact: true })).toHaveAttribute("aria-pressed", "true", { timeout: 8000 });
  await section.hover(); await page.clock.install(); await page.clock.fastForward(6000);
  await expect(section.getByRole("button", { name: "Offer 2 / 3", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(section.locator('.bannerPlayback')).toHaveCount(0);
  await section.getByRole("button", { name: "Next offer", exact: true }).focus();
  await page.keyboard.press('Escape');
  await page.getByRole("link", { name: "OHO E-Bazar home", exact: true }).first().focus(); await page.mouse.move(0, 0); await page.clock.fastForward(6000);
  await expect(section.getByRole("button", { name: "Offer 2 / 3", exact: true })).toHaveAttribute("aria-pressed", "true");
});

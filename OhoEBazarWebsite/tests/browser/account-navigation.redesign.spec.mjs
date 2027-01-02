import { test, expect } from "@playwright/test";
import { themeFixture } from "./fixtures/theme.mjs";

for (const width of [360, 768, 1920]) {
  test(`account photo picker does not intercept navigation at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    const calls = await themeFixture(page, { signedIn: true });
    const openAccount = async () => {
      await page.goto("/account");
      await expect(page.locator(".accountSidebar")).toBeVisible();
    };
    await openAccount();
    const upload = page.locator(".accountPhotoUpload");
    const file = upload.locator('input[type="file"]');
    const [labelBox, inputBox] = await Promise.all([upload.boundingBox(), file.boundingBox()]);
    expect(inputBox.x).toBeGreaterThanOrEqual(labelBox.x);
    expect(inputBox.y).toBeGreaterThanOrEqual(labelBox.y);
    expect(inputBox.x + inputBox.width).toBeLessThanOrEqual(labelBox.x + labelBox.width);
    expect(inputBox.y + inputBox.height).toBeLessThanOrEqual(labelBox.y + labelBox.height);
    const navigation = page.getByRole("navigation", { name: "Account navigation" });
    await navigation.getByRole("button", { name: "Addresses", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Saved addresses", exact: true })).toBeVisible();
    await navigation.getByRole("button", { name: "Your details", exact: true }).click();
    await expect(page.getByRole("textbox", { name: "Full name", exact: true })).toBeVisible();
    const chooserPromise = page.waitForEvent("filechooser");
    await upload.click();
    await chooserPromise;
    for (const [name, url] of [["Orders", /\/orders$/], ["Saved items", /\/shop\?saved=1/], [/Wallet/, /\/wallet$/], ["Delivery area", /\/account/], ["Refer & earn", /\/refer-and-earn/]]) {
      await openAccount();
      await navigation.getByRole(/Refer/.test(String(name)) ? "link" : "button", { name, exact: typeof name === "string" }).click();
      await expect(page).toHaveURL(url);
      if (name === "Delivery area") await expect(page.locator(".accountProfile")).toHaveCount(0);
      else await expect(page.locator(".accountContent input[name='name']")).toHaveCount(0);
    }
    await openAccount();
    await page.getByRole("button", { name: "Sign out", exact: true }).click();
    await expect(page).toHaveURL(/\/$/);
    expect(await page.evaluate(() => sessionStorage.getItem("oho.shop.session"))).toBeNull();
    expect(calls.filter(call => call.method !== "GET")).toEqual([]);
  });
}

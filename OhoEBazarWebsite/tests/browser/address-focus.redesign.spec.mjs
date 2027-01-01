import { test, expect } from "@playwright/test";

test("address editor cancellation restores the account and checkout opener", async ({ page }) => {
  await page.addInitScript(() => { sessionStorage.setItem("oho.shop.session", "fixture-focus"); localStorage.setItem("oho-lang", "en"); });
  await page.route("https://**/*", route => route.abort());
  await page.route("**/api/**", route => {
    expect(route.request().method()).toBe("GET");
    const path = new URL(route.request().url()).pathname;
    const data = path.endsWith("/auth/me") ? [{ user: { name: "Fixture Shopper", city: "Fixture City", subDistrict: "Fixture Tehsil" } }]
      : path.endsWith("/shipping-addresses") ? [{ _id: "fixture-address", fullName: "Fixture Shopper", city: "Fixture City", subDistrict: "Fixture Tehsil", pincode: "452001", ecomAvailable: true }]
      : path.endsWith("/cart") ? [{ productId: "bbbbbbbbbbbbbbbbbbbbbbbb", productName: "Fixture Product", quantity: 1, unitPrice: 100 }]
      : path.endsWith("/app-config") ? [{ payment_methods: [{ type: "cod", isActive: true }] }] : [];
    return route.fulfill({ json: { status: true, data, summary: { subTotal: 100, taxTotal: 0, shippingCharge: 0, grandTotal: 100 } } });
  });
  await page.goto("/checkout");
  for (const name of ["Add delivery address", "Edit selected address"]) {
    const opener = page.getByRole("button", { name, exact: true });
    await opener.click();
    await page.locator(".addressEditor").getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(opener).toBeFocused();
  }
  await page.goto("/account");
  await page.locator(".accountSidebar").getByRole("button", { name: "Addresses", exact: true }).click();
  for (const name of ["Add address", "Edit address Fixture Shopper"]) {
    const opener = page.getByRole("button", { name, exact: true });
    await opener.click();
    await page.locator(".addressEditor").getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(opener).toBeFocused();
  }
});

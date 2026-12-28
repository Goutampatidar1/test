import { test, expect } from "@playwright/test";

for (const width of [1440, 390]) {
  test(`@e2e checkout requires the seller city and tehsil at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(() => sessionStorage.setItem("oho.shop.session", "qa-delivery"));
    const vendor = { _id: "qa-vendor", name: "QA seller", city: "Mumbai", subDistrict: "Andheri" };
    const line = { productId: "qa-product", productName: "QA product", quantity: 1, unitPrice: 199, variantSku: "", vendor };
    const summary = { subTotal: 199, taxTotal: 0, shippingCharge: 40, grandTotal: 239 };
    const addresses = [
      { _id: "wrong-tehsil", fullName: "Other tehsil", city: "Mumbai", subDistrict: "Bandra" },
      { _id: "wrong-city", fullName: "Other city", city: "Bengaluru", subDistrict: "Andheri" },
      { _id: "matching", fullName: "Matching address", city: " mUMBAI ", subDistrict: " ANDHERI " },
    ].map(a => ({ ...a, ecomAvailable: true, pincode: "400001", addressLine: `${a.city}, ${a.subDistrict}` }));
    let writes = 0;
    let onlyInvalid = false;
    await page.route("**/api/**", route => {
      const path = new URL(route.request().url()).pathname;
      if (route.request().method() !== "GET") writes++;
      const data = path.endsWith("/user/cart") ? [line]
        : path.endsWith("/shipping-addresses") ? (onlyInvalid ? addresses.slice(0, 2) : addresses)
        : path.endsWith("/auth/me") ? [{ user: { name: "QA shopper" } }]
        : path.endsWith("/app-config") ? [{ payment_methods: [{ type: "cod", isActive: true }] }]
        : [];
      return route.fulfill({ contentType: "application/json", body: JSON.stringify({ data, summary }) });
    });
    await page.goto("/checkout");
    await expect(page.getByRole("radio", { name: /^Other tehsil/ })).toBeDisabled();
    await expect(page.getByRole("radio", { name: /^Other city/ })).toBeDisabled();
    await expect(page.getByRole("radio", { name: /^Matching address/ })).toBeChecked();
    await expect(page.getByRole("button", { name: "Place order", exact: true })).toBeEnabled();
    onlyInvalid = true;
    await page.reload();
    await expect(page.getByText(/None of your saved addresses match/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Place order", exact: true })).toBeDisabled();
    expect(writes).toBe(0);
  });
}

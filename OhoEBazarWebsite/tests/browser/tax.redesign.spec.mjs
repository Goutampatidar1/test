import { test, expect } from "@playwright/test";

for (const width of [360, 1440]) test(`exclusive tax retains paise in checkout and order details at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await page.addInitScript(() => { sessionStorage.setItem("oho.shop.session", "fixture-tax"); localStorage.setItem("oho-lang", "en"); });
  await page.route("https://**/*", route => route.abort());
  const summary = { subTotal: 294, discountTotal: 6, taxTotal: 11.76, shippingCharge: 0, grandTotal: 305.76 };
  await page.route("**/api/**", route => {
    expect(route.request().method()).toBe("GET");
    const path = new URL(route.request().url()).pathname;
    let data = [];
    if (path.endsWith("/user/auth/me")) data = [{ user: { name: "Fixture Shopper", city: "Fixture City", subDistrict: "Fixture Tehsil" } }];
    else if (path.endsWith("/user/cart")) data = [{ productId: "bbbbbbbbbbbbbbbbbbbbbbbb", productName: "Fixture Product", quantity: 2, unitPrice: 147, totalPrice: 305.76 }];
    else if (path.endsWith("/shipping-addresses")) data = [{ _id: "fixture-address", fullName: "Fixture Shopper", city: "Fixture City", subDistrict: "Fixture Tehsil", pincode: "452001", ecomAvailable: true }];
    else if (path.endsWith("/public/app-config")) data = [{ payment_methods: [{ type: "cod", isActive: true }] }];
    else if (path.endsWith("/order-history")) data = [{ orderId: "fixture-tax-order", orderNumber: "ORD-FIXTURE-TAX", productName: "Fixture Product", itemCount: 2, orderStatus: "processing", totalAmount: 305.76 }];
    else if (path.endsWith("/order/fixture-tax-order")) data = [{ orderNumber: "ORD-FIXTURE-TAX", orderStatus: "processing", paymentStatus: "pending", paymentMethod: "cod", placedAtLabel: "Fixture date",
      items: [{ productName: "Fixture Product", quantity: 2, unitPrice: 147, totalPrice: 305.76 }],
      paymentDetail: { ...summary, total: 305.76, shippingCost: 0 }, summary: { ...summary, totalAmount: 305.76, shippingCost: 0 }, tracking: [] }];
    return route.fulfill({ json: { status: true, data, summary, pagination: { pages: 1, total: data.length } } });
  });
  await page.goto("/checkout");
  await expect(page.locator(".checkout .bill").filter({ hasText: /^Tax/ })).toContainText("₹11.76");
  await expect(page.locator(".checkout .bill").filter({ hasText: /^Order total/ })).toContainText("₹305.76");
  await page.goto("/orders");
  await expect(page.locator(".orderCard")).toContainText("₹305.76");
  await page.locator(".orderCard").click();
  await expect(page.locator(".orderPayment > div").filter({ hasText: /^Tax/ })).toContainText("₹11.76");
  await expect(page.locator(".orderPayment__total")).toContainText("₹305.76");
  await expect(page.locator(".orderItem__info")).toContainText("₹147 each");
});

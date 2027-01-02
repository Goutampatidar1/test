import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { readFileSync } from "node:fs";

const image = readFileSync(new URL("../../../Backend/scripts/fixtures/local-catalog-v2/bamboo-spatula-1.webp", import.meta.url));
const history = [
  { orderId: "qa-progress", orderNumber: "ORD-QA-1024", productName: "Bamboo Spatula", thumbnail: "/media/qa-order-spatula.webp", itemCount: 2, groupDateLabel: "28 December 2026", orderStatus: "processing", statusLabel: "Processing", totalAmount: 448 },
  { orderId: "qa-delivered", orderNumber: "ORD-QA-1023", productName: "Home essentials", itemCount: 1, groupDateLabel: "24 December 2026", orderStatus: "delivered", statusLabel: "Delivered", totalAmount: 699 },
  { orderId: "qa-cancelled", orderNumber: "ORD-QA-1022", productName: "Kitchen set", itemCount: 1, groupDateLabel: "21 December 2026", orderStatus: "cancelled", statusLabel: "Cancelled", totalAmount: 349 },
];
const detail = {
  orderNumber: "ORD-QA-1024", orderStatus: "processing", paymentStatus: "pending", paymentMethod: "cod",
  canCancel: true, canDownloadInvoice: true, placedAtLabel: "28 December 2026 | 1:14pm",
  items: [{ productName: "Bamboo Spatula", quantity: 2, unitPrice: 199, totalPrice: 398, thumbnail: "/media/qa-order-spatula.webp", variantLabel: "Natural bamboo" }],
  summary: { subTotal: 398, shippingCost: 50, totalAmount: 448 },
  paymentDetail: { subTotal: 398, discountTotal: 20, taxTotal: 0, shippingCost: 50, total: 448 },
  paymentMethodLabel: "Cash on delivery",
  address: { fullName: "QA Shopper", fullAddress: "Demo building, Indiranagar\nBengaluru, Karnataka 560038", phone: "9000000000" },
  vendor: { name: "Indiranagar Demo Home Store", location: "Indiranagar, Bengaluru" },
  tracking: [
    { key: "order_placed", title: "Order Placed", description: "Your order has been placed successfully.", state: "completed" },
    { key: "payment_done", title: "Payment Done", description: "Cash on delivery selected.", state: "completed" },
    { key: "processing", title: "Processing", description: "We are preparing your order for dispatch.", state: "current" },
    { key: "dispatched", title: "Dispatched", description: "Your order is on its way.", state: "pending" },
    { key: "delivered", title: "Delivered", description: "Your order has been delivered.", state: "pending" },
  ],
};
const cancelled = { ...detail, orderStatus: "cancelled", paymentStatus: "failed", canCancel: false, cancellationReason: "Ordered by mistake",
  tracking: [detail.tracking[0], { key: "order_cancelled", title: "Order Cancelled", description: "Your order has been cancelled.", state: "cancelled" }] };

async function setup(page) {
  const calls = { cancellations: [] };
  await page.addInitScript(() => sessionStorage.setItem("oho.shop.session", "qa-orders-token"));
  await page.route(/https:\/\//, route => route.abort());
  const respond = (route, data, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify({ data, status: status === 200 }) });
  await page.route("**/media/qa-order-spatula.webp", route => route.fulfill({ contentType: "image/webp", body: image }));
  await page.route(/\/api\/user\/auth\/me/, route => respond(route, [{ user: { name: "QA Shopper" } }]));
  await page.route(/\/api\/user\/cart(?:\?|$)/, route => respond(route, []));
  await page.route(/\/api\/user\/wishlist/, route => respond(route, []));
  await page.route(/\/api\/user\/order-history/, route => respond(route, history));
  await page.route(/\/api\/user\/order\/qa-/, route => {
    const id = route.request().url().split("/").pop();
    return respond(route, [id === "qa-cancelled" ? cancelled : id === "qa-delivered" ? {
      ...detail, orderNumber: "ORD-QA-1023", orderStatus: "delivered", paymentStatus: "paid", canCancel: false,
      tracking: detail.tracking.map(step => ({ ...step, state: "completed" })),
    } : detail]);
  });
  await page.route(/\/api\/user\/order-invoice\//, route => route.fulfill({ contentType: "application/pdf", body: "%PDF-1.4\n% Synthetic invoice fixture\n%%EOF" }));
  await page.route(/\/api\/user\/order-cancel\//, route => {
    calls.cancellations.push(route.request().postDataJSON());
    return respond(route, [cancelled]);
  });
  await page.goto("/orders");
  await expect(page.getByRole("heading", { name: "Your orders", exact: true })).toBeVisible();
  await expect(page.locator(".orderCard")).toHaveCount(3);
  return calls;
}

test("@e2e order cards filter, search and open a complete order detail", async ({ page }) => {
  await setup(page);
  await page.getByRole("button", { name: "Delivered", exact: true }).click();
  await expect(page.locator(".orderCard")).toHaveCount(1);
  await expect(page.locator(".orderCard")).toContainText("ORD-QA-1023");
  await page.getByRole("button", { name: "All orders", exact: true }).click();
  await page.getByRole("searchbox", { name: "Search orders" }).fill("1024");
  await expect(page.locator(".orderCard")).toHaveCount(1);
  await page.getByRole("button", { name: /ORD-QA-1024/ }).click();
  await expect(page.getByRole("heading", { name: "ORD-QA-1024", exact: true })).toBeVisible();
  await expect(page.locator(".orderTimeline [aria-current=step]")).toContainText("Processing");
  await expect(page.locator(".orderTimeline")).not.toContainText("Payment Done");
  await expect(page.locator(".orderPaymentMethod")).toContainText("Payment pending");
  await expect(page.locator(".orderPayment__total")).toContainText("₹448");
  await expect(page.locator(".orderAddress")).toContainText("Indiranagar");
  await expect(page.locator(".orderItem")).toContainText("Quantity: 2");
  await expect(page.getByRole("button", { name: "Download invoice" })).toHaveCount(0);
  await expect(page.locator(".orderPayment")).toContainText("Shipping cost");
  await page.getByRole("button", { name: "All orders", exact: true }).click();
  await page.getByRole("button", { name: /ORD-QA-1023/ }).click();
  await expect(page.getByRole("heading", { name: "ORD-QA-1023", exact: true })).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download invoice" }).click();
  expect((await download).suggestedFilename()).toBe("ORD-QA-1023.pdf");
  await page.getByRole("button", { name: "All orders", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Your orders" })).toBeVisible();
});

test("@e2e cancellation shows server-returned status and removes the cancel action", async ({ page }) => {
  const calls = await setup(page);
  await page.getByRole("button", { name: /ORD-QA-1024/ }).click();
  await page.getByText("Cancel this order", { exact: true }).click();
  await page.getByLabel("Reason", { exact: true }).fill("Ordered by mistake");
  await page.getByRole("button", { name: "Confirm cancellation", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Your order has been cancelled.");
  expect(calls.cancellations).toEqual([{ reason: "Ordered by mistake" }]);
  await expect(page.locator(".orderJourney__lead")).toContainText("Order Cancelled");
  await expect(page.locator(".orderCancellation")).toHaveCount(0);
  await expect(page.locator(".orderPaymentMethod")).not.toContainText("Payment pending");
});

test("@e2e delivered orders show paid status without cancellation", async ({ page }) => {
  await setup(page);
  await page.getByRole("button", { name: /ORD-QA-1023/ }).click();
  await expect(page.locator(".orderJourney__lead")).toContainText("Delivered");
  await expect(page.locator(".orderPaymentMethod")).toContainText("Paid");
  await expect(page.locator(".orderCancellation")).toHaveCount(0);
});

test("@e2e order history error can be retried and empty search can be cleared", async ({ page }) => {
  await setup(page);
  let failed = true;
  await page.route(/\/api\/user\/order-history/, route => route.fulfill({ status: failed ? 503 : 200, contentType: "application/json", body: JSON.stringify({ data: failed ? [] : history, message: "Please retry" }) }));
  await page.reload();
  await expect(page.getByRole("alert")).toContainText("Please retry");
  failed = false;
  await page.getByRole("button", { name: "Try again", exact: true }).click();
  await expect(page.locator(".orderCard")).toHaveCount(3);
  await page.getByRole("searchbox", { name: "Search orders" }).fill("not-an-order");
  await expect(page.getByRole("heading", { name: "No matching orders" })).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(page.locator(".orderCard")).toHaveCount(3);
});

test("@e2e cancelled COD and partial refunds have accurate payment labels", async ({ page }) => {
  await setup(page);
  await page.route(/\/api\/user\/order\/qa-cancelled/, route => route.fulfill({ contentType: "application/json", body: JSON.stringify({ data: [{ ...cancelled, paymentStatus: "pending" }] }) }));
  await page.getByRole("button", { name: /ORD-QA-1022/ }).click();
  await expect(page.locator(".orderPaymentMethod")).toContainText("Not collected");
  await page.getByRole("button", { name: "All orders", exact: true }).click();
  await page.route(/\/api\/user\/order\/qa-delivered/, route => route.fulfill({ contentType: "application/json", body: JSON.stringify({ data: [{ ...detail, paymentStatus: "partially_refunded", canCancel: false }] }) }));
  await page.getByRole("button", { name: /ORD-QA-1023/ }).click();
  await expect(page.locator(".orderPaymentMethod")).toContainText("Partially refunded");
});

test("@visual @a11y order list and detail fit desktop and phone", async ({ page }, testInfo) => {
  await setup(page);
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 1000 });
    await expect(page.locator(".ordersSearch")).toHaveCSS("flex-direction", "row");
    await page.screenshot({ path: testInfo.outputPath(`orders-${width}.png`), fullPage: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const listAudit = await new AxeBuilder({ page }).include(".ordersPage").analyze();
    expect(listAudit.violations).toEqual([]);
    await page.getByRole("button", { name: /ORD-QA-1024/ }).click();
    await expect(page.locator(".orderAddress")).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath(`order-detail-${width}.png`), fullPage: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const detailAudit = await new AxeBuilder({ page }).include(".ordersPage").analyze();
    expect(detailAudit.violations).toEqual([]);
    await page.getByRole("button", { name: "All orders", exact: true }).click();
    await expect(page.locator(".orderCard")).toHaveCount(3);
  }
});

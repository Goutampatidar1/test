// Online payment (Razorpay) in the web checkout, with the API and Razorpay's script stubbed. No real payment.
import { test, expect } from "@playwright/test";

const line = { productId: "qa-headphones", productName: "QA headphones", variantSku: "", quantity: 1, unitPrice: 999, thumbnail: "/media/qa-product.png" };
const summary = { subTotal: 999, taxTotal: 0, shippingCharge: 50, grandTotal: 1049 };
const address = { _id: "addr1", fullName: "QA Shopper", houseNoBuilding: "1", roadAreaColony: "MG Road", city: "Indore", pincode: "452001", ecomAvailable: true };
const order = {
  orderId: "64b000000000000000000001",
  orderNumber: "OHO-QA-1",
  requiresPayment: true,
  razorpay: { keyId: "rzp_test_qa", orderId: "order_qa_1", amountPaise: 104900, currency: "INR" },
};

async function setup(page, mode) {
  const calls = { checkout: 0, confirm: [] };
  await page.addInitScript(() => sessionStorage.setItem("oho.shop.session", "qa-token"));
  // Stand-in for checkout.razorpay.com: succeeds, or is closed by the shopper (window.__rzpMode).
  await page.route("https://checkout.razorpay.com/v1/checkout.js", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: `window.Razorpay = function (o) {
        this.on = function () {};
        this.open = function () {
          window.__rzpOpened = (window.__rzpOpened || 0) + 1;
          var mode = window.__rzpMode.shift();
          setTimeout(function () {
            if (mode === "success") o.handler({ razorpay_payment_id: "pay_qa", razorpay_order_id: o.order_id, razorpay_signature: "sig_qa" });
            else o.modal.ondismiss();
          }, 50);
        };
      };`,
    }),
  );
  await page.addInitScript((m) => (window.__rzpMode = m), mode);
  const json = (data, extra = {}) => ({ status: 200, contentType: "application/json", body: JSON.stringify({ status: true, data, ...extra }) });
  await page.route(/\/api\/user\/cart(\?|$)/, (r) => r.fulfill(json([line], { summary })));
  await page.route(/\/api\/user\/shipping-addresses/, (r) => r.fulfill(json([address])));
  await page.route(/\/api\/user\/wishlist/, (r) => r.fulfill(json([])));
  await page.route(/\/api\/user\/order-history/, (r) => r.fulfill(json([])));
  await page.route(/\/api\/user\/auth\/me/, (r) => r.fulfill(json([{ user: { name: "QA Shopper" } }])));
  await page.route(/\/api\/public\/app-config/, (r) =>
    r.fulfill(json([{ payment_methods: [{ type: "cod", isActive: true }, { type: "online", isActive: true }, { type: "wallet", isActive: false }] }])),
  );
  await page.route(/\/api\/user\/checkout$/, (r) => {
    calls.checkout++;
    r.fulfill(json([order]));
  });
  await page.route(/\/api\/user\/checkout\/validate$/, r => r.fulfill(json([{ orderAllowed: true, totals: summary }])));
  await page.route(/\/api\/user\/confirm-order-payment\//, (r) => {
    calls.confirm.push({ url: r.request().url(), body: r.request().postDataJSON() });
    r.fulfill(json([{ ...order, requiresPayment: false, paymentStatus: "paid", deliveryOtp: { otp: "1234" } }]));
  });
  await page.goto("/?panel=bag");
  await page.getByRole("button", { name: /^Checkout/ }).click();
  await page.getByRole("button", { name: "I Agree & Proceed", exact: true }).click();
  await expect(page).toHaveURL(/\/checkout$/);
  await expect(page.getByRole("main", { name: "Checkout" })).toBeVisible();
  await expect(page.locator(".checkoutPayment .choice")).toContainText([
    "Net banking, UPI or card", "Cash on delivery",
  ]);
  await expect(page.locator(".checkoutPayment .bill")).toContainText(["Subtotal", "Tax", "Shipping cost", "Order total"]);
  await page.getByLabel("Net banking, UPI or card").check();
  return calls;
}

test("@e2e blocked validation never creates checkout or opens Razorpay", async ({ page }) => {
  const calls = await setup(page, ["success"]);
  await page.route(/\/api\/user\/checkout\/validate$/, r => r.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ status: false, code: "TEST_STORE_ORDER_BLOCKED", message: "Test store products cannot be ordered", data: [] }) }));
  await page.getByRole("button", { name: /^Pay/ }).click();
  await expect(page.getByRole("alert")).toContainText("Test store products cannot be ordered");
  expect(calls.checkout).toBe(0);
  expect(await page.evaluate(() => window.__rzpOpened || 0)).toBe(0);
});

test("@e2e online payment: success confirms the order with Razorpay's signature", async ({ page }) => {
  const calls = await setup(page, ["success"]);
  await page.getByRole("button", { name: /^Pay ₹/ }).click();
  await expect(page.getByRole("heading", { name: "Order placed." })).toBeVisible();
  expect(calls.checkout).toBe(1);
  expect(calls.confirm).toHaveLength(1);
  expect(calls.confirm[0].url).toContain(order.orderId);
  expect(calls.confirm[0].body).toEqual({ razorpay_payment_id: "pay_qa", razorpay_order_id: "order_qa_1", razorpay_signature: "sig_qa" });
});

test("@e2e online payment: closing the window keeps the order and retries the same one", async ({ page }) => {
  const calls = await setup(page, ["dismiss", "success"]);
  await page.getByRole("button", { name: /^Pay ₹/ }).click();
  await expect(page.getByRole("alert")).toContainText("waiting for payment");
  await expect(page.getByLabel("Cash on delivery")).toBeDisabled();
  await page.getByRole("button", { name: "Retry payment" }).click();
  await expect(page.getByRole("heading", { name: "Order placed." })).toBeVisible();
  expect(calls.checkout, "no duplicate order on retry").toBe(1);
  expect(await page.evaluate(() => window.__rzpOpened)).toBe(2);
  expect(calls.confirm).toHaveLength(1);
});

test("@e2e cash on delivery still places the order without Razorpay", async ({ page }) => {
  const calls = await setup(page, []);
  await page.getByLabel("Cash on delivery").check();
  await page.unroute(/\/api\/user\/checkout$/);
  await page.route(/\/api\/user\/checkout$/, (r) => {
    calls.checkout++;
    r.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ status: true, data: [{ orderId: "64b000000000000000000002", orderNumber: "OHO-QA-2", requiresPayment: false }] }) });
  });
  await page.getByRole("button", { name: "Place order" }).click();
  await expect(page.getByRole("heading", { name: "Order placed." })).toBeVisible();
  expect(await page.evaluate(() => window.__rzpOpened ?? 0)).toBe(0);
  expect(calls.confirm).toHaveLength(0);
});

async function confirmCashOrder(page) {
  await setup(page, []);
  await page.getByLabel("Cash on delivery").check();
  await page.route(/\/api\/user\/checkout$/, (route) => route.fulfill({
    status: 201, contentType: "application/json",
    body: JSON.stringify({ status: true, data: [{ orderId: "qa-confirmation", orderNumber: "OHO-QA-CONFIRM", requiresPayment: false }] }),
  }));
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 1000));
  await page.getByRole("button", { name: "Place order", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Order placed.", exact: true })).toBeVisible();
}

test("@e2e order confirmation redirects to orders after exactly three seconds", async ({ page }) => {
  await confirmCashOrder(page);
  await expect(page.locator(".orderConfirmation__reference")).toContainText("OHO-QA-CONFIRM");
  await expect(page.locator(".orderConfirmation__redirect")).toContainText("3 seconds");
  await page.clock.runFor(2999);
  await expect(page).toHaveURL(/\/checkout$/);
  await page.clock.runFor(1);
  await expect(page).toHaveURL(/\/orders$/);
  await expect(page.getByRole("heading", { name: "Your orders", exact: true })).toBeVisible();
});

test("@e2e confirmation lets shoppers open orders immediately", async ({ page }) => {
  await confirmCashOrder(page);
  await page.getByRole("button", { name: "View my orders", exact: true }).click();
  await expect(page).toHaveURL(/\/orders$/);
});

test("@e2e confirmation timer is cancelled when the shopper continues shopping", async ({ page }) => {
  await confirmCashOrder(page);
  await page.getByRole("button", { name: "Continue shopping", exact: true }).click();
  await page.clock.runFor(4000);
  await expect(page).not.toHaveURL(/\/orders$/);
  await expect(page.locator(".orderConfirmation")).toHaveCount(0);
});

test("@visual order confirmation fits desktop and mobile", async ({ page }, testInfo) => {
  await confirmCashOrder(page);
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 1000 });
    const card = page.locator(".orderConfirmation");
    await expect(card).toBeVisible();
    const box = await card.boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath(`order-confirmation-${width}.png`), fullPage: true });
  }
});

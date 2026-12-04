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
  await page.route(/\/api\/user\/auth\/me/, (r) => r.fulfill(json([{ user: { name: "QA Shopper" } }])));
  await page.route(/\/api\/public\/app-config/, (r) =>
    r.fulfill(json([{ payment_methods: [{ type: "cod", isActive: true }, { type: "online", isActive: true }, { type: "wallet", isActive: false }] }])),
  );
  await page.route(/\/api\/user\/checkout$/, (r) => {
    calls.checkout++;
    r.fulfill(json([order]));
  });
  await page.route(/\/api\/user\/confirm-order-payment\//, (r) => {
    calls.confirm.push({ url: r.request().url(), body: r.request().postDataJSON() });
    r.fulfill(json([{ ...order, requiresPayment: false }]));
  });
  await page.goto("/?panel=bag");
  await page.getByRole("button", { name: /^Checkout/ }).click();
  await expect(page).toHaveURL(/\/checkout$/);
  await expect(page.getByRole("main", { name: "Checkout" })).toBeVisible();
  await page.getByLabel("UPI, card or net banking").check();
  return calls;
}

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

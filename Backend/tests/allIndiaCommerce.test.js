const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const commerce = require("../utils/allIndiaCommerce");
const Product = require("../models/other/product");
const Cart = require("../models/other/allIndiaCart");
const Order = require("../models/other/allIndiaOrder");

test("All India quantity and nationwide address are validated", () => {
  assert.equal(commerce.quantity("2"), 2);
  assert.equal(commerce.quantity(100), 100);
  for (const value of [0, -1, Number.MAX_SAFE_INTEGER + 1, "NaN", 2.5]) assert.throws(() => commerce.quantity(value), /Quantity/);
  const address = { fullName: "Synthetic Person", phone: "+91 9000000000", houseNoBuilding: "12", roadAreaColony: "Test Street",
    city: "Indore", state: "Madhya Pradesh", pincode: "452001" };
  assert.equal(commerce.validateAddress(address).phone, "9000000000");
  assert.throws(() => commerce.validateAddress({ ...address, pincode: "000000" }), /pincode/);
  assert.throws(() => commerce.validateAddress({ ...address, phone: "123" }), /mobile/);
});

test("All India commerce uses dedicated collections and public order redacts private workflow fields", () => {
  assert.equal(Cart.collection.name, "allindiacarts");
  assert.equal(Order.collection.name, "allindiaorders");
  assert.equal(Product.schema.path("inventoryReservations"), undefined);
  const payload = commerce.presentOrder({ _id: "synthetic-order", orderNumber: "AI-SYNTHETIC", status: "awaiting_payment",
    paymentMethod: "online", paymentStatus: "unpaid", items: [], checkoutKey: "private-request-key", leaseToken: "private-lease",
    payment: { keyId: "public-key", orderId: "order_test", amountPaise: 10000, currency: "INR", keySecret: "secret" } }, "https://ohoebazar.com");
  assert.equal(payload.requiresPayment, true);
  assert.equal(payload.payment.keyId, "public-key");
  assert.equal(payload.payment.keySecret, undefined);
  assert.equal(payload.checkoutKey, undefined);
  assert.equal(payload.leaseToken, undefined);
});

test("fulfillment status choices distinguish test/COD and captured online orders", () => {
  assert.deepEqual(commerce.allowedStatuses({ status: "placed", isTestOrder: true, paymentMethod: "test" }), ["processing", "cancelled"]);
  assert.deepEqual(commerce.allowedStatuses({ status: "processing", paymentMethod: "cod" }), ["shipped", "cancelled"]);
  assert.deepEqual(commerce.allowedStatuses({ status: "placed", paymentMethod: "online", paymentStatus: "unpaid" }), []);
  assert.deepEqual(commerce.allowedStatuses({ status: "placed", paymentMethod: "online", paymentStatus: "paid" }), ["processing"]);
  assert.deepEqual(commerce.allowedStatuses({ status: "delivered", paymentMethod: "test" }), []);
});

test("All India customer and order management endpoints require authentication", async (context) => {
  const app = express();
  app.use("/customer", require("../routes/websiteAllIndiaCommerceRoutes"));
  app.use("/admin", require("../routes/adminRoutes/allIndiaOrderRoutes"));
  app.use((error, req, res, next) => res.status(error.statusCode || 500).json({ message: error.message }));
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  context.after(() => new Promise((resolve) => server.close(resolve)));
  for (const url of ["/customer/cart", "/customer/orders", "/admin"]) {
    assert.equal((await fetch(`http://127.0.0.1:${server.address().port}${url}`)).status, 401);
  }
});

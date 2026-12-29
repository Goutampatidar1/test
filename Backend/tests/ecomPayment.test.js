process.env.NODE_ENV = "test";
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { AppConfig } = require("../models");
const razorpay = require("../utils/razorpay");

const credentials = { key_id: "synthetic-key", key_secret: "synthetic-secret" };
const request = { razorpayOrderId: "order_synthetic", razorpayPaymentId: "pay_synthetic", amountRupees: 123.45 };
const capture = { id: "pay_synthetic", order_id: "order_synthetic", amount: 12345, currency: "INR", status: "captured", captured: true, amount_refunded: 0 };
function setup(context, overrides = {}) {
  context.mock.method(AppConfig, "findOne", () => ({ select: () => ({ lean: async () => ({
    payment_methods: [{ type: "online", isActive: true }], payment_gateways: [{ provider: "razorpay", credentials }],
  }) }) }));
  context.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, "https://api.razorpay.com/v1/payments/pay_synthetic");
    assert.ok(options.signal);
    return new Response(JSON.stringify({ ...capture, ...overrides }));
  });
}

test("normal ecommerce verifier accepts captured payment-ID-only callbacks after server checks", async (context) => {
  setup(context);
  const proof = await razorpay.verifyCapturedEcomPayment(request);
  assert.equal(proof.paymentId, request.razorpayPaymentId);
  assert.equal(proof.amountPaise, 12345);
  assert.equal(proof.currency, "INR");
  assert.equal(proof.status, "captured");
});

test("normal ecommerce verifier also validates an optional signed callback", async (context) => {
  setup(context);
  const signature = crypto.createHmac("sha256", credentials.key_secret).update("order_synthetic|pay_synthetic").digest("hex");
  await razorpay.verifyCapturedEcomPayment({ ...request, razorpaySignature: signature });
  await assert.rejects(razorpay.verifyCapturedEcomPayment({ ...request, razorpaySignature: "wrong" }), /signature/);
  assert.equal(globalThis.fetch.mock.callCount(), 1);
});

test("normal ecommerce verifier rejects amount, currency, identity and gateway order mismatches", async (context) => {
  for (const overrides of [{ amount: 12344 }, { currency: "USD" }, { id: "pay_other" }, { order_id: "order_other" }]) {
    setup(context, overrides);
    await assert.rejects(razorpay.verifyCapturedEcomPayment(request), /does not match/);
  }
});

test("normal ecommerce verifier rejects authorized, refunded and partially refunded payments", async (context) => {
  for (const overrides of [{ status: "authorized", captured: false }, { captured: false }, { amount_refunded: 1 }, { refund_status: "partial" }]) {
    setup(context, overrides);
    await assert.rejects(razorpay.verifyCapturedEcomPayment(request), /captured or has been refunded/);
  }
});

test("normal ecommerce verifier fails closed on provider transport errors and malformed IDs", async (context) => {
  setup(context);
  context.mock.method(globalThis, "fetch", async () => { throw new Error("offline"); });
  await assert.rejects(razorpay.verifyCapturedEcomPayment(request), { statusCode: 502 });
  await assert.rejects(razorpay.verifyCapturedEcomPayment({ ...request, razorpayPaymentId: "../other" }), { statusCode: 400 });
  assert.equal(globalThis.fetch.mock.callCount(), 1);
});

test("normal ecommerce checkout starts online orders pending without delivery OTP or fulfillment notifications", async (context) => {
  const mongoose = require("mongoose");
  const Order = require("../models/other/order");
  const Product = require("../models/other/product");
  const Cart = require("../models/other/cart");
  const Transaction = require("../models/other/transaction");
  const cart = { items: [{ quantity: 1 }], shippingCharge: 0 };
  const userId = new mongoose.Types.ObjectId();
  const productId = new mongoose.Types.ObjectId();
  const addressId = new mongoose.Types.ObjectId();
  const generated = { keyId: "synthetic", orderId: "order_pending", amount: 100, amountPaise: 10000, currency: "INR" };
  const mock = (name, field, fn) => context.mock.method(require("../utils/" + name), field, fn);
  mock("orderCommission", "snapshotVendorCommissionPercent", async () => 10);
  mock("appCommerceSettings", "getPaymentMethodsConfig", async () => [{ type: "online", isActive: true }]);
  mock("shippingAddress", "getUserShippingAddress", async () => ({ _id: addressId }));
  mock("shippingAddress", "toShippingAddressItem", async () => ({ _id: addressId, ecomAvailable: true }));
  mock("cart", "getOrCreateCart", async () => cart);
  mock("cart", "refreshCartTotals", async () => {});
  mock("cart", "validateCartForCheckout", async () => [{ product: productId, name: "Synthetic", sku: "SYNTHETIC", quantity: 1, unitPrice: 100, totalPrice: 100, discountValue: 0, taxValue: 0 }]);
  mock("simpleRefNumber", "allocateUniqueRef", async () => "ORD-UNIT-1");
  mock("ecomVendorFulfillment", "buildVendorFulfillmentsFromItems", async () => []);
  mock("razorpay", "createRazorpayOrder", async () => generated);
  mock("ecomTransaction", "createEcomTransactionForOrder", async () => ({ _id: new mongoose.Types.ObjectId(), amount: 100, paymentMethod: "online", status: "initiated" }));
  mock("ecomInvoice", "ensureOrderInvoicePdf", async () => { throw new Error("no file output in unit test"); });
  const otp = mock("deliveryOrderOtp", "createDeliveryOtpForOrder", async () => { throw new Error("unpaid order must not create delivery OTP"); });
  const notifications = mock("ecomOrderNotifications", "queueOrderPlacedNotification", () => { throw new Error("unpaid order must not notify fulfillment"); });
  context.mock.method(Order, "create", async (input) => {
    assert.equal(input.vendorCommissionPercent, 10);
    return new Order({ ...input, _id: new mongoose.Types.ObjectId() });
  });
  context.mock.method(Product, "updateOne", async () => ({ modifiedCount: 1 }));
  context.mock.method(Cart, "updateOne", async () => ({ modifiedCount: 1 }));
  context.mock.method(Transaction, "updateOne", async () => ({ modifiedCount: 1 }));
  delete require.cache[require.resolve("../utils/ecomCheckout")];
  const checkout = require("../utils/ecomCheckout");
  const result = await checkout.placeCheckoutOrder(userId, { paymentMethod: "online", addressId, totalAmount: 100 });
  assert.equal(result.paymentStatus, "pending");
  assert.equal(result.requiresPayment, true);
  assert.equal(result.razorpay.orderId, generated.orderId);
  assert.equal(result.deliveryOtp, null);
  assert.equal(otp.mock.callCount(), 0);
  assert.equal(notifications.mock.callCount(), 0);
  const deleted = context.mock.method(Order, "deleteOne", async () => { throw Error("Must retain gateway-linked order"); });
  context.mock.method(Cart, "updateOne", async () => { throw Error("Synthetic cart write failure after gateway session creation"); });
  const stockWritesBefore = Product.updateOne.mock.callCount();
  await assert.rejects(() => checkout.placeCheckoutOrder(userId, { paymentMethod: "online", addressId, totalAmount: 100 }), {
    statusCode: 503, errorCode: "CHECKOUT_PAYMENT_SESSION_RETAINED",
  });
  assert.equal(deleted.mock.callCount(), 0);
  assert.equal(Product.updateOne.mock.callCount(), stockWritesBefore + 1, "reservation remains; stock is not restored for an active payment session");
});

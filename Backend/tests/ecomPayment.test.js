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

function setupConfirmation(context) {
  setup(context);
  const mongoose = require("mongoose");
  const Order = require("../models/other/order");
  const Transaction = require("../models/other/transaction");
  const Claim = require("../models/other/ecomPaymentClaim");
  const WalletClaim = require("../models/other/walletPaymentClaim");
  const WalletTransaction = require("../models/other/walletTransaction");
  const User = require("../models/entity/user");
  const userId = new mongoose.Types.ObjectId();
  const order = new Order({ _id: new mongoose.Types.ObjectId(), user: userId,
    orderNumber: "ORD-OFFLINE", items: [], paymentMethod: "online",
    orderStatus: "pending", paymentStatus: "pending", grandTotal: 123.45 });
  const transaction = { _id: new mongoose.Types.ObjectId(), order: order._id, user: userId,
    type: "payment", paymentMethod: "online", currency: "INR", amount: 123.45,
    gatewayOrderId: "order_synthetic", gatewayPaymentId: "", status: "initiated" };
  const state = { claim: null, legacyWalletClaim: null, walletSession: null, credits: 0,
    ecomAdoptions: 0, notifications: 0, balance: 0 };
  context.mock.method(mongoose.connection, "transaction", async callback => callback({}));
  context.mock.method(require("../utils/walletDatabase"), "assertWalletTransactionsSupported", async () => {});
  context.mock.method(Order, "findOne", async () => order);
  context.mock.method(Order, "findOneAndUpdate", async () => {
    order.paymentStatus = "paid";
    return order;
  });
  context.mock.method(Transaction, "findOne", (query) => {
    const value = query.order && !query.order.$ne ? { ...transaction } : null;
    return { lean: async () => value, select: () => ({ lean: async () => null }) };
  });
  context.mock.method(Transaction, "findOneAndUpdate", (query, update) => ({ lean: async () => {
    state.ecomAdoptions += 1;
    Object.assign(transaction, update.$set);
    return { ...transaction };
  } }));
  context.mock.method(WalletClaim, "findById", () => ({
    lean: async () => state.legacyWalletClaim,
    select: () => ({ lean: async () => state.legacyWalletClaim }),
  }));
  context.mock.method(WalletTransaction, "findOne", (query) => ({
    lean: async () => {
      const row = state.walletSession;
      return row && query.$or.some((part) => Object.entries(part).some(([key, value]) => row[key] === value))
        ? { ...row } : null;
    },
    // Model independent stale prechecks; the shared atomic fence must still win.
    select: () => ({ lean: async () => null }),
  }));
  context.mock.method(WalletTransaction, "findOneAndUpdate", (query, update) => ({ lean: async () => {
    if (!query.status.$in.includes(state.walletSession.status)) return null;
    Object.assign(state.walletSession, update.$set);
    return { ...state.walletSession };
  } }));
  context.mock.method(User, "findOneAndUpdate", () => ({ select: async () => {
    state.credits += 1;
    state.balance += 123.45;
    return { walletBalance: state.balance };
  } }));
  context.mock.method(Claim, "findOneAndUpdate", (query, update) => ({ lean: async () => {
    // A synchronous map-style insert models the intrinsic Mongo _id unique index.
    state.claim ||= { _id: query._id, ...update.$setOnInsert };
    return { ...state.claim };
  } }));
  context.mock.method(Claim, "findById", () => ({ lean: async () => state.claim }));
  context.mock.method(Claim, "updateOne", async () => ({ modifiedCount: 0 }));
  context.mock.method(require("../utils/deliveryOrderOtp"), "createDeliveryOtpForOrder", async () => null);
  context.mock.method(require("../utils/ecomOrderNotifications"), "queueOrderPlacedNotification", () => { state.notifications += 1; });
  delete require.cache[require.resolve("../utils/ecomCheckout")];
  return { state, userId, order, transaction, checkout: require("../utils/ecomCheckout"), Claim };
}

test("checkout rejects wallet-first claims in the shared atomic payment namespace", async (context) => {
  const { state, userId, order, checkout } = setupConfirmation(context);
  state.claim = { _id: "pay_synthetic", purpose: "wallet_topup", user: userId,
    walletTransaction: new (require("mongoose").Types.ObjectId)(),
    gatewayOrderId: "order_synthetic", amountPaise: 12345, currency: "INR" };
  await assert.rejects(checkout.confirmEcomOrderPayment(userId, order._id, request), /already been claimed/);
  assert.equal(state.ecomAdoptions, 0);
  assert.equal(order.paymentStatus, "pending");
});

test("checkout rejects legacy wallet claims without creating a checkout claim", async (context) => {
  const { state, userId, order, checkout } = setupConfirmation(context);
  state.legacyWalletClaim = { _id: "pay_synthetic" };
  await assert.rejects(checkout.confirmEcomOrderPayment(userId, order._id, request), /belongs to a wallet top-up/);
  assert.equal(state.claim, null);
  assert.equal(state.ecomAdoptions, 0);
});

test("legacy checkout claims lacking purpose remain valid for their original owner and session", async (context) => {
  const { state, userId, order, checkout } = setupConfirmation(context);
  state.claim = { _id: "pay_synthetic", order: order._id, user: userId,
    gatewayOrderId: "order_synthetic", amountPaise: 12345, currency: "INR" };
  const result = await checkout.confirmEcomOrderPayment(userId, order._id, request);
  assert.equal(result.paymentStatus, "paid");
  assert.equal(state.ecomAdoptions, 1);
});

test("shared claim allows exactly one winner for concurrent wallet and checkout confirmation", async (context) => {
  const { state, userId, order, checkout } = setupConfirmation(context);
  state.walletSession = { _id: new (require("mongoose").Types.ObjectId)(), user: userId,
    type: "topup", transactionId: "order_synthetic", gatewayOrderId: "order_synthetic",
    amount: 123.45, currency: "INR", status: "initiated" };
  const results = await Promise.allSettled([
    require("../utils/userWallet").addWalletTopUp(userId, "pay_synthetic", 123.45),
    checkout.confirmEcomOrderPayment(userId, order._id, request),
  ]);
  assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
  assert.equal(state.credits + state.ecomAdoptions, 1);
  const rejection = results.find((result) => result.status === "rejected");
  assert.match(rejection.reason.message, /already been claimed/);
});

test("shared claim model accepts wallet claims and old checkout claims without a migration", () => {
  const mongoose = require("mongoose");
  const Claim = require("../models/other/ecomPaymentClaim");
  const base = { _id: "pay_synthetic", user: new mongoose.Types.ObjectId(),
    gatewayOrderId: "order_synthetic", amountPaise: 12345, currency: "INR", verifiedAt: new Date() };
  assert.equal(new Claim({ ...base, order: new mongoose.Types.ObjectId() }).validateSync(), undefined);
  assert.equal(new Claim({ ...base, purpose: "wallet_topup", walletTransaction: new mongoose.Types.ObjectId() }).validateSync(), undefined);
  assert.ok(new Claim({ ...base, purpose: "wallet_topup" }).validateSync().errors.walletTransaction);
  assert.ok(new Claim({ ...base, purpose: "ecom" }).validateSync().errors.order);
});

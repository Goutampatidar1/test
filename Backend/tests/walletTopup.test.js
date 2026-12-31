process.env.NODE_ENV = "test";
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const express = require("express");
const mongoose = require("mongoose");
const { AppConfig } = require("../models");
const User = require("../models/entity/user");
const WalletTransaction = require("../models/other/walletTransaction");
const WalletPaymentClaim = require("../models/other/walletPaymentClaim");
const EcomPaymentClaim = require("../models/other/ecomPaymentClaim");
const Transaction = require("../models/other/transaction");
const razorpay = require("../utils/razorpay");
const userWallet = require("../utils/userWallet");
const { listUserWalletTransactions } = require("../utils/walletTransactionHistory");

const credentials = { key_id: "rzp_test_wallet", key_secret: "wallet_secret_key" };

function mockRazorpayGateway(context, paymentOverrides = {}) {
  context.mock.method(require("../utils/walletDatabase"), "assertWalletTransactionsSupported", async () => {});
  // Unit tests mock atomic persistence; rollback/concurrency use the real replica-set integration suite.
  context.mock.method(mongoose.connection, "transaction", async callback => callback({}));
  context.mock.method(EcomPaymentClaim, "findById", () => ({ lean: async () => null }));
  context.mock.method(AppConfig, "findOne", () => ({
    select: () => ({
      lean: async () => ({
        payment_methods: [{ type: "online", isActive: true }],
        payment_gateways: [{ provider: "razorpay", credentials }],
      }),
    }),
  }));
  context.mock.method(globalThis, "fetch", async (url) => {
    if (url === "https://api.razorpay.com/v1/orders") {
      return new Response(
        JSON.stringify({ id: "order_wallet123", currency: "INR", status: "created" }),
        { status: 200 }
      );
    }
    return new Response(
      JSON.stringify({
        id: "pay_wallet123",
        order_id: "order_wallet123",
        amount: 50000,
        currency: "INR",
        status: "captured",
        captured: true,
        amount_refunded: 0,
        notes: {},
        ...paymentOverrides,
      }),
      { status: 200 }
    );
  });
}

test("user wallet routes require authentication", async (context) => {
  const app = express();
  app.use("/user", require("../routes/userRoutes/profileRoutes"));
  app.use((error, req, res, next) =>
    res.status(error.statusCode || 500).json({ message: error.message })
  );
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  context.after(() => new Promise((resolve) => server.close(resolve)));

  const base = `http://127.0.0.1:${server.address().port}`;
  for (const [method, url] of [
    ["GET", "/user/wallet"],
    ["GET", "/user/wallet/transactions"],
    ["POST", "/user/wallet/topup/order"],
    ["POST", "/user/wallet/add"],
  ]) {
    assert.equal((await fetch(base + url, { method })).status, 401);
  }
});

test("wallet top-up rejects fake or unverified transaction IDs", async (context) => {
  const userId = new mongoose.Types.ObjectId();
  context.mock.method(WalletTransaction, "findOne", () => ({ lean: async () => null }));
  await assert.rejects(
    userWallet.addWalletTopUp(userId, "fake_txn_999", 500),
    /Valid Razorpay payment ID is required/
  );
});

test("wallet top-up rejects captured payments without a stored top-up session", async (context) => {
  const userId = new mongoose.Types.ObjectId();
  mockRazorpayGateway(context);
  context.mock.method(WalletTransaction, "findOne", () => ({ lean: async () => null }));
  context.mock.method(EcomPaymentClaim, "findById", () => ({
    select: () => ({ lean: async () => ({ _id: "pay_wallet123" }) }),
  }));
  context.mock.method(Transaction, "findOne", () => ({
    select: () => ({ lean: async () => null }),
  }));

  await assert.rejects(
    userWallet.addWalletTopUp(userId, { transactionId: "pay_wallet123", amount: 500 }),
    /Create a wallet top-up order/
  );
});

test("wallet top-up verifies Razorpay order, signature, capture, and credits balance once", async (context) => {
  const userId = new mongoose.Types.ObjectId();
  mockRazorpayGateway(context, { notes: { purpose: "wallet_topup", userId: String(userId) } });

  const initiatedRow = {
    _id: new mongoose.Types.ObjectId(),
    user: userId,
    transactionId: "order_wallet123",
    gatewayOrderId: "order_wallet123",
    type: "topup",
    status: "initiated",
    amount: 500,
  };

  let createdCount = 0;
  context.mock.method(User, "findById", () => ({
    select: () => ({ lean: async () => ({ _id: userId, walletBalance: 100 }) }),
  }));
  context.mock.method(WalletTransaction, "create", async (doc) => {
    createdCount += 1;
    assert.equal(doc.status, "initiated");
    assert.equal(doc.gatewayOrderId, "order_wallet123");
    return doc;
  });

  const orderRes = await userWallet.createWalletTopUpOrder(userId, 500);
  assert.equal(orderRes.orderId, "order_wallet123");
  assert.equal(orderRes.amount, 500);
  assert.equal(createdCount, 1);

  const signature = crypto
    .createHmac("sha256", credentials.key_secret)
    .update("order_wallet123|pay_wallet123")
    .digest("hex");

  context.mock.method(WalletTransaction, "findOne", (query) => ({
    lean: async () => {
      if (query?.$or?.some((q) => q.gatewayOrderId === "order_wallet123")) {
        return initiatedRow;
      }
      return null;
    },
  }));
  context.mock.method(EcomPaymentClaim, "findById", () => ({
    lean: async () => null,
    select: () => ({ lean: async () => null }),
  }));
  context.mock.method(WalletPaymentClaim, "findById", () => ({ lean: async () => null }));
  context.mock.method(Transaction, "findOne", () => ({
    select: () => ({ lean: async () => null }),
  }));
  context.mock.method(EcomPaymentClaim, "findOneAndUpdate", () => ({
    lean: async () => ({
      _id: "pay_wallet123",
      purpose: "wallet_topup",
      user: userId,
      walletTransaction: initiatedRow._id,
      gatewayOrderId: "order_wallet123",
      amountPaise: 50000,
      currency: "INR",
    }),
  }));
  context.mock.method(WalletTransaction, "findOneAndUpdate", () => ({
    lean: async () => ({
      ...initiatedRow,
      transactionId: "pay_wallet123",
      gatewayPaymentId: "pay_wallet123",
      status: "success",
    }),
  }));
  let credited = 0;
  context.mock.method(User, "findOneAndUpdate", () => ({
    select: async () => {
      credited += 1;
      return { walletBalance: 600 };
    },
  }));

  const res = await userWallet.addWalletTopUp(userId, {
    razorpayOrderId: "order_wallet123",
    razorpayPaymentId: "pay_wallet123",
    razorpaySignature: signature,
    amount: 500,
  });
  assert.equal(res.alreadyCredited, false);
  assert.equal(res.walletBalance, 600);
  assert.equal(credited, 1);

  await assert.rejects(
    razorpay.verifyCapturedWalletPayment({
      razorpayOrderId: "order_wallet123",
      razorpayPaymentId: "pay_wallet123",
      razorpaySignature: "bad_sig",
      amountRupees: 500,
    }),
    /Invalid Razorpay payment signature/
  );
});

test("wallet transaction history excludes abandoned initiated topups by default", async (context) => {
  const userId = new mongoose.Types.ObjectId();
  let capturedFilter = null;
  context.mock.method(WalletTransaction, "find", (filter) => {
    if (filter.type === "topup") capturedFilter = filter;
    return {
      sort: () => ({ limit: () => ({ lean: async () => [] }) }),
    };
  });
  context.mock.method(Transaction, "find", () => ({
    sort: () => ({ limit: () => ({ lean: async () => [] }) }),
  }));

  await listUserWalletTransactions(userId, { page: 1, limit: 20 });
  assert.deepEqual(capturedFilter.status, { $ne: "initiated" });
});

function setupTopUpSession(context, { claim = null, ecomSession = null } = {}) {
  const userId = new mongoose.Types.ObjectId();
  const session = { _id: new mongoose.Types.ObjectId(), user: userId, type: "topup",
    transactionId: "order_wallet123", gatewayOrderId: "order_wallet123",
    amount: 500, currency: "INR", status: "initiated" };
  const state = { claim, credits: 0, balance: 100 };
  mockRazorpayGateway(context, { notes: { purpose: "wallet_topup", userId: String(userId) } });
  context.mock.method(EcomPaymentClaim, "findById", () => ({ lean: async () => state.claim }));
  context.mock.method(WalletTransaction, "findOne", (query) => ({ lean: async () => {
    const match = query.$or.some((part) => Object.entries(part).some(([key, value]) => session[key] === value));
    return match ? { ...session } : null;
  } }));
  context.mock.method(WalletTransaction, "findOneAndUpdate", (query, update) => ({ lean: async () => {
    if (!query.status.$in.includes(session.status)) return null;
    Object.assign(session, update.$set);
    return { ...session };
  } }));
  context.mock.method(WalletTransaction, "findById", () => ({ lean: async () => ({ ...session }) }));
  context.mock.method(WalletPaymentClaim, "findById", () => ({ lean: async () => null }));
  context.mock.method(Transaction, "findOne", (query) => ({ select: () => ({ lean: async () => {
    assert.ok(query.$or.some((part) => part.gatewayOrderId === "order_wallet123"));
    return ecomSession;
  } }) }));
  context.mock.method(EcomPaymentClaim, "findOneAndUpdate", (query, update) => ({ lean: async () => {
    state.claim ||= { _id: query._id, ...update.$setOnInsert };
    return { ...state.claim };
  } }));
  context.mock.method(User, "findById", () => ({ select: () => ({ lean: async () => ({ walletBalance: state.balance }) }) }));
  context.mock.method(User, "findOneAndUpdate", () => ({ select: async () => {
    state.credits += 1;
    state.balance += 500;
    return { walletBalance: state.balance };
  } }));
  return { userId, session, state };
}

test("mobile payment-ID-only confirmation resolves its stored top-up and retries credit only once", async (context) => {
  const { userId, state } = setupTopUpSession(context);
  const first = await userWallet.addWalletTopUp(userId, "pay_wallet123", 500);
  const retry = await userWallet.addWalletTopUp(userId, "pay_wallet123", 500);
  assert.equal(first.walletBalance, 600);
  assert.equal(retry.alreadyCredited, true);
  assert.equal(state.credits, 1);
  assert.equal(state.claim.purpose, "wallet_topup");
  await assert.rejects(userWallet.addWalletTopUp(userId, {
    transactionId: "pay_wallet123", amount: 500, razorpayOrderId: "order_other",
  }), /Payment order does not match/);
});

test("wallet rejects an initiated checkout session even before its payment ID is saved", async (context) => {
  const { userId, state } = setupTopUpSession(context, { ecomSession: {
    status: "initiated", gatewayOrderId: "order_wallet123", gatewayPaymentId: "",
  } });
  await assert.rejects(userWallet.addWalletTopUp(userId, "pay_wallet123", 500), /already been used for an order/);
  assert.equal(state.credits, 0);
  assert.equal(state.claim, null);
});

test("legacy e-commerce claims without a purpose cannot be adopted by wallet", async (context) => {
  const { userId, state } = setupTopUpSession(context, { claim: {
    _id: "pay_wallet123", order: new mongoose.Types.ObjectId(),
  } });
  await assert.rejects(userWallet.addWalletTopUp(userId, "pay_wallet123", 500), /already been claimed/);
  assert.equal(state.credits, 0);
});

test("wallet rejects a shared claim bound to another user or top-up session", async (context) => {
  const { userId, session, state } = setupTopUpSession(context);
  const valid = { purpose: "wallet_topup", user: userId, walletTransaction: session._id,
    gatewayOrderId: "order_wallet123", amountPaise: 50000, currency: "INR" };
  for (const change of [{ user: new mongoose.Types.ObjectId() },
    { walletTransaction: new mongoose.Types.ObjectId() }, { gatewayOrderId: "order_other" }]) {
    state.claim = { ...valid, ...change };
    await assert.rejects(userWallet.addWalletTopUp(userId, "pay_wallet123", 500), /already been claimed/);
  }
  assert.equal(state.credits, 0);
});

test("concurrent confirmations for one wallet session increment balance once", async (context) => {
  const { userId, state } = setupTopUpSession(context);
  const results = await Promise.all([
    userWallet.addWalletTopUp(userId, "pay_wallet123", 500),
    userWallet.addWalletTopUp(userId, "pay_wallet123", 500),
  ]);
  assert.equal(state.credits, 1);
  assert.equal(results.filter((result) => !result.alreadyCredited).length, 1);
});

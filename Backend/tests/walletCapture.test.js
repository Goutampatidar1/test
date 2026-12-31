process.env.NODE_ENV = "test";
const test = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const mongoose = require("mongoose");
const express = require("express");
const { AppConfig } = require("../models");
const User = require("../models/entity/user");
const WalletTransaction = require("../models/other/walletTransaction");
const Claim = require("../models/other/ecomPaymentClaim");
const LegacyClaim = require("../models/other/walletPaymentClaim");
const Transaction = require("../models/other/transaction");
const { signAccessToken } = require("../utils/jwt");
const { errorHandler } = require("../middleware/errorHandler");

test("legacy wallet capture and atomic credit integration", {
  skip: process.env.RUN_WALLET_CAPTURE_DB_TEST !== "1",
}, async t => {
  // Explicit isolated replica set; never use the application's configured database.
  const dbName = `oho_wallet_capture_qa_${process.pid}_${Date.now()}`;
  await mongoose.connect(`mongodb://127.0.0.1:27018/${dbName}?replicaSet=ohoWalletQa`, { serverSelectionTimeoutMS: 5000 });
  let server;
  const realFetch = globalThis.fetch;
  try {
    await Promise.all([WalletTransaction.init(), Claim.init(), LegacyClaim.init(), Transaction.init()]);
    const user = new mongoose.Types.ObjectId(), other = new mongoose.Types.ObjectId();
    await User.collection.insertMany([
      { _id: user, name: "Fixture customer", phone: "9000000101", status: "active", walletBalance: 0 },
      { _id: other, name: "Other fixture", phone: "9000000102", status: "active", walletBalance: 0 },
    ]);
    await AppConfig.collection.insertOne({ payment_methods: [{ type: "online", isActive: true }],
      payment_gateways: [{ provider: "razorpay", credentials: { key_id: "rzp_test_fixture", key_secret: "fixture_only" } }] });
    const token = signAccessToken({ sub: String(user), role: "user" });
    const otherToken = signAccessToken({ sub: String(other), role: "user" });
    const payments = new Map(), calls = [], logs = [];
    t.mock.method(console, "error", (...args) => logs.push(args));
    t.mock.method(globalThis, "fetch", async (url, options = {}) => {
      const parsed = new URL(String(url));
      assert.equal(parsed.origin, "https://api.razorpay.com", "External provider calls must stay mocked");
      const match = parsed.pathname.match(/^\/v1\/payments\/(pay_[a-zA-Z0-9]+)(\/capture)?$/);
      assert.ok(match);
      const payment = payments.get(match[1]);
      assert.ok(payment);
      const capture = !!match[2];
      assert.equal(options.method || "GET", capture ? "POST" : "GET");
      calls.push({ id: payment.id, capture });
      if (!capture && payment.fetchFailure) throw Error("Fixture fetch outage");
      if (capture) {
        assert.deepEqual(JSON.parse(options.body), { amount: payment.amount, currency: "INR" });
        if (payment.captureFailure || payment.status !== "authorized") {
          return new Response(JSON.stringify({ error: { code: "BAD_REQUEST_ERROR", description: "Fixture rejection" } }), { status: 400 });
        }
        payment.status = "captured"; payment.captured = true;
        if (payment.lostResponse) throw Error("Fixture lost capture response");
      }
      return new Response(JSON.stringify(payment), { status: 200 });
    });
    const app = express(); app.use(express.json());
    app.use("/api/user", require("../routes/userRoutes/profileRoutes")); app.use(errorHandler);
    server = app.listen(0, "127.0.0.1"); await once(server, "listening");
    const base = `http://127.0.0.1:${server.address().port}/api/user`;
    async function call(path, body, auth = token) {
      const response = await realFetch(base + path, { method: body ? "POST" : "GET",
        headers: { "Content-Type": "application/json", ...(auth ? { Authorization: `Bearer ${auth}` } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}) });
      return { status: response.status, body: await response.json() };
    }
    function fixture(overrides = {}) {
      const id = "pay_" + new mongoose.Types.ObjectId();
      const payment = { id, order_id: null, currency: "INR", amount: 12345,
        status: "authorized", captured: false, amount_refunded: 0, refund_status: null, notes: {}, ...overrides };
      payments.set(id, payment); return payment;
    }
    const balance = async () => Math.round((await User.findById(user).lean()).walletBalance * 100) / 100;
    const add = (p, amount = p.amount / 100, path = "/wallet/add", auth = token) =>
      call(path, { transaction_id: p.id, amount }, auth);
    const captures = p => calls.filter(c => c.id === p.id && c.capture).length;
    async function unchanged(p, before) {
      assert.equal(await balance(), before);
      assert.equal(await WalletTransaction.countDocuments({ transactionId: p.id }), 0);
      assert.equal(await Claim.countDocuments({ _id: p.id }), 0);
    }

    await t.test("orderless authorized payment captures before atomic credit and keeps the API contract", async () => {
      const p = fixture(); const result = await add(p);
      assert.equal(result.status, 200); assert.equal(result.body.status, true);
      const row = result.body.data[0];
      assert.equal(row.walletBalance, 123.45); assert.equal(row.alreadyCredited, false);
      assert.equal(typeof row.walletBalanceLabel, "string"); assert.equal(row.razorpay_order_id, "");
      const ledger = await WalletTransaction.findOne({ transactionId: p.id }).lean();
      assert.equal(ledger.status, "success"); assert.equal(ledger.direction, "credit");
      assert.equal(ledger.source, "razorpay"); assert.equal(ledger.reference, p.id);
      assert.equal(captures(p), 1); assert.equal(await Claim.countDocuments({ _id: p.id }), 1);
      const retry = await add(p); assert.equal(retry.status, 200);
      assert.equal(retry.body.data[0].alreadyCredited, true); assert.equal(await balance(), 123.45);
      assert.equal(captures(p), 1);
      const fresh = await call("/wallet"); assert.equal(fresh.body.data[0].walletBalance, 123.45);
      const history = await call("/wallet/transactions"); assert.ok(history.body.data.some(tx => tx.transactionId === p.id));
    });
    await t.test("already captured payments are credited without another capture", async () => {
      const p = fixture({ status: "captured", captured: true });
      assert.equal((await add(p)).status, 200); assert.equal(captures(p), 0);
    });
    await t.test("concurrent duplicate callbacks credit once despite capture races", async () => {
      const before = await balance(), p = fixture();
      const results = await Promise.all(Array.from({ length: 4 }, () => add(p)));
      assert.deepEqual(results.map(r => r.status), [200, 200, 200, 200]);
      assert.equal(results.filter(r => !r.body.data[0].alreadyCredited).length, 1);
      assert.equal(await balance(), Math.round((before + 123.45) * 100) / 100);
      assert.equal(await WalletTransaction.countDocuments({ transactionId: p.id }), 1);
      assert.equal(await Claim.countDocuments({ _id: p.id }), 1);
    });
    await t.test("invalid amount, currency, state, ownership and refund never capture or credit", async () => {
      for (const overrides of [{ currency: "USD" }, { status: "failed" }, { status: "refunded" },
        { amount_refunded: 1 }, { refund_status: "partial" }, { notes: { userId: String(other) } },
        { notes: { purpose: "ecom" } }]) {
        const before = await balance(), p = fixture(overrides);
        assert.ok([400, 403, 409].includes((await add(p)).status));
        assert.equal(captures(p), 0); await unchanged(p, before);
      }
      const before = await balance(), p = fixture();
      assert.equal((await add(p, 124)).status, 400); assert.equal(captures(p), 0); await unchanged(p, before);
      assert.equal((await add(p, 0)).status, 400);
      assert.equal((await add(p, 123.45, "/wallet/add", "")).status, 401);
    });
    await t.test("provider fetch/capture failures log redacted metadata and never credit", async () => {
      for (const overrides of [{ fetchFailure: true }, { captureFailure: true }]) {
        const p = fixture(overrides), before = await balance();
        const result = await add(p); assert.equal(result.status, 502);
        assert.match(result.body.message, /verification|capture/i); await unchanged(p, before);
      }
      assert.ok(logs.length > 0);
      assert.ok(logs.every(args => Object.keys(args[1]).sort().join(",") === "code,operation,status"));
    });
    await t.test("lost capture response rechecks captured state before credit", async () => {
      const p = fixture({ lostResponse: true }); assert.equal((await add(p)).status, 200);
      assert.equal(captures(p), 1); assert.equal((await add(p)).body.data[0].alreadyCredited, true);
    });
    await t.test("balance write failure rolls back ledger and claim; captured payment can retry safely", async sub => {
      const p = fixture(), before = await balance();
      const mock = sub.mock.method(User, "findOneAndUpdate", () => { throw Error("Fixture DB failure"); });
      assert.equal((await add(p)).status, 500); await unchanged(p, before);
      assert.equal(p.status, "captured"); mock.mock.restore();
      assert.equal((await add(p)).status, 200); assert.equal(captures(p), 1);
    });
    await t.test("credit committed before another top-up makes replay return the current balance", async () => {
      const p = fixture(); await add(p); await add(fixture());
      const replay = await add(p); assert.equal(replay.body.data[0].walletBalance, await balance());
      assert.equal((await add(p, 999)).status, 400);
      assert.equal((await add(p, 123.45, "/wallet/add", otherToken)).status, 400);
    });
    await t.test("checkout payment reuse and existing shared claims are rejected before capture", async () => {
      const p = fixture(), before = await balance();
      await Transaction.collection.insertOne({ type: "payment", gatewayPaymentId: p.id });
      assert.equal((await add(p)).status, 409); assert.equal(captures(p), 0); await unchanged(p, before);
      const claimed = fixture(); await Claim.collection.insertOne({ _id: claimed.id, purpose: "ecom", user });
      assert.equal((await add(claimed)).status, 409); assert.equal(captures(claimed), 0);
    });
    await t.test("Orders API top-up and add-to-wallet checkout alias use the same capture logic", async () => {
      const p = fixture({ order_id: "order_" + new mongoose.Types.ObjectId(), notes: { userId: String(user), purpose: "wallet_topup" } });
      await WalletTransaction.create({ user, transactionId: p.order_id, gatewayOrderId: p.order_id,
        type: "topup", status: "initiated", amount: 123.45, currency: "INR" });
      const result = await add(p, 123.45, "/wallet/topup/confirm");
      assert.equal(result.status, 200); assert.equal(captures(p), 1);
      assert.equal(result.body.data[0].razorpay_order_id, p.order_id);
      const unbound = fixture({ order_id: "order_" + new mongoose.Types.ObjectId() });
      assert.equal((await add(unbound)).status, 409); assert.equal(captures(unbound), 0);
    });
    await t.test("simultaneous claims from different customers cannot credit two wallets", async () => {
      const p = fixture(), before = await balance();
      const otherBefore = (await User.findById(other).lean()).walletBalance;
      const results = await Promise.all([add(p), add(p, 123.45, "/wallet/add", otherToken)]);
      assert.equal(results.filter(r => r.status === 200).length, 1);
      assert.ok(results.some(r => [400, 409].includes(r.status)));
      const otherAfter = (await User.findById(other).lean()).walletBalance;
      assert.equal(Math.round(((await balance()) - before + otherAfter - otherBefore) * 100), 12345);
      assert.equal(await WalletTransaction.countDocuments({ transactionId: p.id }), 1);
    });
    await t.test("standalone database is rejected before provider capture", async sub => {
      const { assertWalletTransactionsSupported } = require("../utils/walletDatabase");
      const standalone = { db: { admin: () => ({ command: async () => ({ ok: 1 }) }) } };
      await assert.rejects(assertWalletTransactionsSupported(standalone), error => error.statusCode === 503);
      sub.mock.method(require("../utils/walletDatabase"), "assertWalletTransactionsSupported",
        () => assertWalletTransactionsSupported(standalone));
      const p = fixture(), before = await balance();
      assert.equal((await add(p)).status, 503); assert.equal(captures(p), 0); await unchanged(p, before);
    });
  } finally {
    if (server) await new Promise(resolve => server.close(resolve));
    await mongoose.connection.dropDatabase(); await mongoose.disconnect();
  }
});

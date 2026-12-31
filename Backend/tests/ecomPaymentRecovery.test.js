const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const express = require('express');
const crypto = require('crypto');
const { once } = require('node:events');
const Order = require('../models/other/order');
const Transaction = require('../models/other/transaction');
const Otp = require('../models/other/deliveryOrderOtp');
const Claim = require('../models/other/ecomPaymentClaim');
const WalletClaim = require('../models/other/walletPaymentClaim');
const User = require('../models/entity/user');
const Admin = require('../models/entity/admin');
const { AppConfig } = require('../models');
const { signAccessToken } = require('../utils/jwt');
const { errorHandler } = require('../middleware/errorHandler');
const { reconcileEcomPayment } = require('../utils/ecomPaymentRecovery');

test('missed online payment callback recovery and delivery OTP', { skip: process.env.RUN_ECOM_RECOVERY_DB_TEST !== '1' }, async t => {
  const dbName = `oho_ecom_recovery_qa_${process.pid}_${Date.now()}`;
  await mongoose.connect(`mongodb://127.0.0.1:27017/${dbName}`, { serverSelectionTimeoutMS: 5000 });
  let server;
  const realFetch = globalThis.fetch;
  try {
    await Otp.init(); await Transaction.init();
    const user = new mongoose.Types.ObjectId(), other = new mongoose.Types.ObjectId(), admin = new mongoose.Types.ObjectId();
    await User.collection.insertMany([{ _id: user, name: 'Fixture user', status: 'active' }, { _id: other, name: 'Other fixture', status: 'active' }]);
    await Admin.collection.insertOne({ _id: admin, name: 'Fixture admin', status: 'active' });
    await AppConfig.collection.insertOne({ payment_methods: [{ type: 'online', isActive: true }], payment_gateways: [{ provider: 'razorpay', isActive: true, credentials: { key_id: 'rzp_test_fixture', key_secret: 'fixture_only_secret', webhook_secret: 'webhook_fixture_secret' } }] });
    const payments = new Map(), calls = [];
    t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
      const parsed = new URL(String(url));
      // Never permit these tests to reach a payment provider or any external network.
      assert.equal(parsed.hostname, 'api.razorpay.com'); assert.equal(options.method || 'GET', 'GET');
      calls.push(parsed.pathname);
      const parts = parsed.pathname.split('/');
      let payment;
      if (parts[2] === 'orders' && parts[4] === 'payments') payment = payments.get(parts[3]);
      else if (parts[2] === 'payments') payment = [...payments.values()].find(p => p?.id === parts[3]);
      if (payment?.offline) throw Error('Fixture provider offline');
      if (!payment) return new Response(JSON.stringify({ error: 'Fixture missing' }), { status: 404 });
      return new Response(JSON.stringify(parts[2] === 'orders' ? { items: [payment] } : payment), { status: 200, headers: { 'Content-Type': 'application/json' } });
    });
    async function fixture(overrides = {}, orderOverrides = {}) {
      const _id = new mongoose.Types.ObjectId(), suffix = String(_id);
      const order = await Order.create({ _id, user, orderNumber: `QA-${suffix}`, paymentMethod: 'online', paymentStatus: 'pending', orderStatus: 'pending', subTotal: 100, grandTotal: 100,
        items: [{ product: new mongoose.Types.ObjectId(), name: 'Fixture product', quantity: 1, unitPrice: 100, totalPrice: 100 }], ...orderOverrides });
      const gatewayOrderId = `order_${suffix}`, gatewayPaymentId = `pay_${suffix}`;
      await Transaction.create({ order: order._id, user, transactionId: `QA-TX-${suffix}`, gateway: 'razorpay', gatewayOrderId, type: 'payment', paymentMethod: 'online', status: 'initiated', amount: 100, currency: 'INR' });
      payments.set(gatewayOrderId, { id: gatewayPaymentId, order_id: gatewayOrderId, amount: 10000, currency: 'INR', status: 'captured', captured: true, amount_refunded: 0, refund_status: null, ...overrides });
      return { order, gatewayOrderId, gatewayPaymentId };
    }
    const app = express();
    app.use('/api/payments/razorpay', require('../routes/razorpayWebhookRoutes'));
    app.use(express.json());
    app.use('/user', require('../routes/userRoutes/checkoutRoutes'));
    app.use('/user', require('../routes/userRoutes/ecomOrderRoutes'));
    app.use('/admin/orders/ecom', require('../routes/adminRoutes/ecomOrderRoutes')); app.use(errorHandler);
    server = app.listen(0, '127.0.0.1'); await once(server, 'listening');
    const base = `http://127.0.0.1:${server.address().port}`;
    const userToken = signAccessToken({ sub: String(user), role: 'user' }), otherToken = signAccessToken({ sub: String(other), role: 'user' }), adminToken = signAccessToken({ sub: String(admin), role: 'admin' });
    async function get(path, token = userToken) {
      const res = await realFetch(base + path, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
      return { status: res.status, body: await res.json() };
    }
    await t.test('customer fresh order GET recovers captured payment and creates one OTP', async () => {
      const f = await fixture();
      const response = await get(`/user/order/${f.order.id}`);
      assert.equal(response.status, 200); assert.equal(response.body.data[0].paymentStatus, 'paid');
      assert.match(response.body.data[0].deliveryOtp.otp, /^\d{4,6}$/);
      assert.equal((await Transaction.findOne({ order: f.order._id }).lean()).status, 'success');
      const otp = await Otp.findOne({ order: f.order._id }).lean();
      const count = calls.length; await get(`/user/order/${f.order.id}`);
      assert.equal(calls.length, count); assert.equal(await Otp.countDocuments({ order: f.order._id }), 1);
      assert.equal((await Otp.findOne({ order: f.order._id }).lean()).otp, otp.otp);
    });
    await t.test('admin detail recovers payment and displays the OTP without a client proof', async () => {
      const f = await fixture(); const res = await get(`/admin/orders/ecom/${f.order.id}`, adminToken);
      assert.equal(res.status, 200); assert.equal(res.body.order.paymentStatus, 'paid');
      assert.ok(res.body.order.deliveryOtp.otp); assert.equal(await Claim.countDocuments({ order: f.order._id }), 1);
    });
    await t.test('parallel reads share recovery and cannot duplicate payment/OTP', async () => {
      const f = await fixture(); const start = calls.length;
      await Promise.all(Array.from({ length: 10 }, () => reconcileEcomPayment(f.order.toObject())));
      assert.equal((await Order.findById(f.order._id)).paymentStatus, 'paid');
      assert.equal(await Claim.countDocuments({ order: f.order._id }), 1); assert.equal(await Otp.countDocuments({ order: f.order._id }), 1);
      assert.equal(calls.length - start, 2);
    });
    await t.test('unpaid/authorized, refunded, wrong amount/currency/order and provider failure stay pending with no OTP', async () => {
      for (const payment of [{ status: 'authorized', captured: false }, { status: 'failed', captured: false }, { amount_refunded: 1 }, { refund_status: 'partial' }, { amount: 9999 }, { currency: 'USD' }, { order_id: 'order_unrelated' }, { offline: true }]) {
        const f = await fixture(payment); assert.equal(await reconcileEcomPayment(f.order.toObject()), false);
        assert.equal((await Order.findById(f.order._id)).paymentStatus, 'pending'); assert.equal(await Otp.countDocuments({ order: f.order._id }), 0);
      }
    });
    await t.test('cancelled orders and wallet-claimed payments cannot be adopted', async () => {
      const cancelled = await fixture({}, { orderStatus: 'cancelled' });
      assert.equal(await reconcileEcomPayment(cancelled.order.toObject()), false);
      const f = await fixture(); await WalletClaim.collection.insertOne({ _id: f.gatewayPaymentId });
      assert.equal(await reconcileEcomPayment(f.order.toObject()), false);
      assert.equal((await Order.findById(f.order._id)).paymentStatus, 'pending'); assert.equal(await Otp.countDocuments({ order: f.order._id }), 0);
    });
    await t.test('missing OTP after paid state is repaired through verified existing payment', async () => {
      const f = await fixture({}, { paymentStatus: 'paid' });
      await Transaction.updateOne({ order: f.order._id }, { $set: { gatewayPaymentId: f.gatewayPaymentId, status: 'success' } });
      assert.equal(await reconcileEcomPayment(f.order.toObject()), true); assert.equal(await Otp.countDocuments({ order: f.order._id }), 1);
    });
    async function webhook(f, event = 'payment.captured', signatureOverride) {
      const body = JSON.stringify({ event, payload: { payment: { entity: payments.get(f.gatewayOrderId) } } });
      const signature = signatureOverride ?? crypto.createHmac('sha256', 'webhook_fixture_secret').update(body).digest('hex');
      const response = await realFetch(base + '/api/payments/razorpay/webhook', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Razorpay-Signature': signature }, body });
      return { status: response.status, body: await response.json() };
    }
    await t.test('signed captured event immediately persists paid plus OTP without reopening order', async () => {
      const f = await fixture(); const response = await webhook(f);
      assert.equal(response.status, 200); assert.equal(response.body.status, true);
      assert.equal((await Order.findById(f.order._id)).paymentStatus, 'paid');
      assert.equal(await Otp.countDocuments({ order: f.order._id }), 1);
      assert.equal(await Claim.countDocuments({ order: f.order._id }), 1);
    });
    await t.test('order.paid event and simultaneous client callback/webhooks are idempotent', async () => {
      const f = await fixture();
      const callback = () => realFetch(base + '/user/confirm-order-payment/' + f.order.id, { method: 'POST', headers: { Authorization: `Bearer ${userToken}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ razorpay_order_id: f.gatewayOrderId, razorpay_payment_id: f.gatewayPaymentId }) });
      const results = await Promise.all([webhook(f, 'order.paid'), webhook(f), webhook(f), callback()]);
      assert.ok(results.every(result => result.status === 200));
      assert.equal(await Otp.countDocuments({ order: f.order._id }), 1); assert.equal(await Claim.countDocuments({ order: f.order._id }), 1);
    });
    await t.test('missing/invalid signatures and authorized events cannot update payment', async () => {
      const f = await fixture(), start = calls.length;
      assert.equal((await webhook(f, 'payment.captured', '')).status, 401);
      assert.equal((await webhook(f, 'payment.captured', '0'.repeat(64))).status, 401);
      assert.equal((await webhook(f, 'payment.authorized')).status, 200);
      assert.equal(calls.length, start); assert.equal((await Order.findById(f.order._id)).paymentStatus, 'pending');
      assert.equal(await Otp.countDocuments({ order: f.order._id }), 0);
    });
    await t.test('provider verification failure is non-success and event retry finishes payment', async () => {
      const f = await fixture({ offline: true });
      assert.equal((await webhook(f)).status, 503);
      assert.equal((await Order.findById(f.order._id)).paymentStatus, 'pending'); assert.equal(await Otp.countDocuments({ order: f.order._id }), 0);
      delete payments.get(f.gatewayOrderId).offline;
      assert.equal((await webhook(f)).status, 200);
      assert.equal((await Order.findById(f.order._id)).paymentStatus, 'paid'); assert.equal(await Otp.countDocuments({ order: f.order._id }), 1);
    });
    await t.test('webhook signature does not bypass capture/amount checks or cancelled state', async () => {
      for (const payment of [{ amount: 9999 }, { currency: 'USD' }, { status: 'authorized', captured: false }, { amount_refunded: 1 }]) {
        const f = await fixture(payment); assert.equal((await webhook(f)).status, 503);
        assert.equal((await Order.findById(f.order._id)).paymentStatus, 'pending'); assert.equal(await Otp.countDocuments({ order: f.order._id }), 0);
      }
      const cancelled = await fixture({}, { orderStatus: 'cancelled' });
      assert.equal((await webhook(cancelled)).status, 200); assert.equal((await Order.findById(cancelled.order._id)).paymentStatus, 'pending');
    });
    await t.test('unauthenticated/foreign reads cannot trigger provider requests or change another order', async () => {
      const f = await fixture(), start = calls.length;
      assert.equal((await get(`/user/order/${f.order.id}`, '')).status, 401);
      assert.equal((await get(`/user/order/${f.order.id}`, otherToken)).status, 404);
      assert.equal(calls.length, start); assert.equal((await Order.findById(f.order._id)).paymentStatus, 'pending');
    });
  } finally {
    if (server) await new Promise(resolve => server.close(resolve));
    if (mongoose.connection.name === dbName) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
});

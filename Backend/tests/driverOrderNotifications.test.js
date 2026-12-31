process.env.NODE_ENV = "test";
const test = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const { setTimeout: delay } = require("node:timers/promises");
const express = require("express");
const mongoose = require("mongoose");
const Driver = require("../models/entity/deliveryboy");
const User = require("../models/entity/user");
const Admin = require("../models/entity/admin");
const Vendor = require("../models/entity/vendor");
const Product = require("../models/other/product");
const Order = require("../models/other/order");
const Notification = require("../models/other/appNotification");
const { signAccessToken, signRefreshToken } = require("../utils/jwt");
const { hashPassword } = require("../utils/password");
const { errorHandler } = require("../middleware/errorHandler");
const { readDeliveryFcmToken } = require("../utils/deliveryFcmToken");

test("driver FCM token aliases preserve omitted values and reject malformed updates", () => {
  assert.equal(readDeliveryFcmToken({}), undefined);
  for (const field of ["fcm_id", "fcmToken", "fcm_token"]) {
    assert.equal(readDeliveryFcmToken({ [field]: " fixture-device " }), "fixture-device");
    assert.equal(readDeliveryFcmToken({ [field]: null }), null);
    assert.equal(readDeliveryFcmToken({ [field]: "" }), null);
    for (const value of [123, {}, "x".repeat(4097), "bad token"]) {
      assert.throws(() => readDeliveryFcmToken({ [field]: value }), /Invalid Firebase/);
    }
  }
});

test("driver assignment, dispatch and refreshed Firebase token integration", {
  skip: process.env.RUN_DRIVER_NOTIFICATION_DB_TEST !== "1",
}, async t => {
  const dbName = `oho_driver_push_qa_${process.pid}_${Date.now()}`;
  await mongoose.connect(`mongodb://127.0.0.1:27017/${dbName}`, { serverSelectionTimeoutMS: 5000 });
  let server;
  const realFetch = globalThis.fetch;
  try {
    const pushes = [], warnings = [];
    let mode = "success";
    t.mock.method(globalThis, "fetch", async () => { throw Error("External requests are forbidden in notification tests"); });
    t.mock.method(console, "warn", (...args) => warnings.push(args));
    t.mock.method(require("../utils/pushNotification"), "sendFcmNotification", async (token, payload) => {
      pushes.push({ token, payload });
      if (mode === "throw") throw Error("Fixture transport failure");
      if (mode === "invalid") return { sent: false, reason: "messaging/registration-token-not-registered", result: { code: "messaging/registration-token-not-registered" } };
      if (mode === "unconfigured") return { sent: false, reason: "Firebase fixture private credential path" };
      return { sent: true };
    });
    delete require.cache[require.resolve("../utils/ecomOrderNotifications")];
    const notifications = require("../utils/ecomOrderNotifications");
    const admin = new mongoose.Types.ObjectId(), user = new mongoose.Types.ObjectId(), vendor = new mongoose.Types.ObjectId();
    await Admin.collection.insertOne({ _id: admin, name: "Fixture admin", status: "active" });
    await User.collection.insertOne({ _id: user, name: "Fixture customer", status: "active" });
    await Vendor.collection.insertOne({ _id: vendor, name: "Fixture vendor", status: "active", approvalStatus: "approved" });
    const password = "Fixture-password-123";
    const driver = await Driver.create({ name: "Fixture driver", email: "driver@fixture.invalid", phone: "9000000201",
      passwordHash: await hashPassword(password), status: "active", approvalStatus: "approved",
      subDistrict: "Fixture Tehsil", fcm_id: "fixture-driver-old-token" });
    const other = await Driver.create({ name: "Other driver", email: "other@fixture.invalid", phone: "9000000202",
      status: "active", approvalStatus: "approved", subDistrict: "Fixture Tehsil", fcm_id: "fixture-other-token" });
    const tokens = { admin: signAccessToken({ sub: String(admin), role: "admin" }),
      driver: signAccessToken({ sub: driver.id, role: "deliveryBoy" }),
      other: signAccessToken({ sub: other.id, role: "deliveryBoy" }) };
    const app = express(); app.use(express.json());
    app.use("/api/admin/orders/ecom", require("../routes/adminRoutes/ecomOrderRoutes"));
    app.use("/api/delivery/auth", require("../routes/deliveryBoyRoutes/authRoutes"));
    app.use("/api/delivery/profile", require("../routes/deliveryBoyRoutes/profileRoutes"));
    app.use("/api/delivery", require("../routes/deliveryBoyRoutes/notificationRoutes"));
    app.use(errorHandler);
    server = app.listen(0, "127.0.0.1"); await once(server, "listening");
    const base = `http://127.0.0.1:${server.address().port}/api`;
    async function call(path, body, token = tokens.admin, method = "PATCH") {
      const response = await realFetch(base + path, { method, headers: { "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
      return { status: response.status, body: await response.json() };
    }
    async function fixture(vendorOwned = false) {
      const product = new mongoose.Types.ObjectId();
      await Product.collection.insertOne({ _id: product, sku: "QA-" + product, name: "Fixture product", role: vendorOwned ? "Vendor" : "Admin",
        addedById: vendorOwned ? vendor : admin, price: 100 });
      return Order.create({ orderNumber: "QA-" + new mongoose.Types.ObjectId(), user, paymentMethod: "cod",
        paymentStatus: "pending", orderStatus: "confirmed", subTotal: 100, grandTotal: 100,
        addressSnapshot: { subDistrict: "Fixture Tehsil", city: "Fixture City" },
        items: [{ product, ...(vendorOwned ? { vendor } : {}), name: "Fixture product", quantity: 1, unitPrice: 100, totalPrice: 100 }],
        ...(vendorOwned ? { vendorFulfillments: [{ vendor, status: "confirmed" }] } : {}) });
    }
    async function waitFor(check) {
      for (let i = 0; i < 60; i++) { if (await check()) return; await delay(25); }
      assert.fail("Queued notification did not complete");
    }
    const forOrder = order => pushes.filter(p => p.payload.data.orderId === String(order._id));
    async function assign(order, id = driver.id) {
      const result = await call(`/admin/orders/ecom/${order._id}/assign-driver`, { deliveryBoyId: id });
      assert.equal(result.status, 200, result.body.message);
      await waitFor(() => forOrder(order).some(p => p.payload.data.type === "delivery_order_assigned"));
    }
    await t.test("saved driver assignment creates the inbox entry and correct Firebase order payload", async () => {
      const order = await fixture(); await assign(order);
      const push = forOrder(order)[0];
      assert.equal(push.token, "fixture-driver-old-token");
      assert.equal(push.payload.data.type, "delivery_order_assigned");
      assert.equal(push.payload.data.linkPath, `/orders/${order._id}`);
      assert.equal(push.payload.data.referenceId, String(order._id));
      assert.equal(await Notification.countDocuments({ order: order._id, recipient: driver._id, type: "delivery_order_assigned" }), 1);
      await call(`/admin/orders/ecom/${order._id}/assign-driver`, { deliveryBoyId: driver.id });
      await delay(50); assert.equal(forOrder(order).length, 1);
      const inbox = await call("/delivery/notifications", null, tokens.driver, "GET");
      assert.equal(inbox.status, 200); assert.ok(inbox.body.data.some(n => String(n.orderId) === String(order._id)));
      const otherInbox = await call("/delivery/notifications", null, tokens.other, "GET");
      assert.ok(!otherInbox.body.data.some(n => String(n.orderId) === String(order._id)));
    });
    await t.test("admin Out for delivery and generic status updates push the assigned driver", async () => {
      for (const path of ["/status", ""]) {
        const order = await fixture(); await assign(order);
        const result = await call(`/admin/orders/ecom/${order._id}${path}`, path ? { status: "out_for_delivery" } : { orderStatus: "shipped" });
        assert.equal(result.status, 200, result.body.message);
        await waitFor(() => forOrder(order).some(p => p.payload.data.type === "delivery_order_status_updated"));
        const push = forOrder(order).find(p => p.payload.data.type === "delivery_order_status_updated");
        assert.equal(push.token, "fixture-driver-old-token"); assert.equal(push.payload.data.orderStatus, "shipped");
        assert.equal(await Notification.countDocuments({ order: order._id, recipient: driver._id }), 2);
      }
    });
    await t.test("vendor dispatch uses the same driver push path", async () => {
      const order = await fixture(true); await assign(order);
      await require("../utils/ecomVendorOrder").markVendorOrderOutForDelivery(vendor, order._id);
      await waitFor(() => forOrder(order).some(p => p.payload.data.type === "delivery_order_status_updated"));
    });
    await t.test("profile, login and refresh persist rotated tokens without changing other drivers", async () => {
      assert.equal((await call("/delivery/profile", { fcm_id: "fixture-profile-token" }, tokens.driver)).status, 200);
      assert.equal((await Driver.findById(driver._id)).fcm_id, "fixture-profile-token");
      assert.equal((await call("/delivery/auth/login", { email: driver.email, password, fcmToken: "fixture-login-token" }, "", "POST")).status, 200);
      assert.equal((await Driver.findById(driver._id)).fcm_id, "fixture-login-token");
      assert.equal((await call("/delivery/auth/refresh", { refreshToken: signRefreshToken({ sub: driver.id, role: "deliveryBoy" }),
        fcm_token: "fixture-refreshed-token" }, "", "POST")).status, 200);
      const order = await fixture(); await assign(order);
      assert.equal(forOrder(order)[0].token, "fixture-refreshed-token");
      await call("/delivery/auth/me", { name: "Fixture renamed" }, tokens.driver);
      assert.equal((await Driver.findById(driver._id)).fcm_id, "fixture-refreshed-token");
      assert.equal((await Driver.findById(other._id)).fcm_id, "fixture-other-token");
      assert.equal((await call("/delivery/profile", { fcm_id: {} }, tokens.driver)).status, 400);
      assert.equal((await call("/delivery/profile", { fcm_id: "fixture-bad" }, "")).status, 401);
    });
    await t.test("reassignment targets the current driver and dispatch does not notify the old one", async () => {
      const order = await fixture(); await assign(order); await assign(order, other.id);
      const updated = await Order.findById(order._id).lean();
      await notifications.notifyOrderStatusUpdated(updated, { previousStatus: "confirmed", newStatus: "shipped", source: "admin" });
      const sent = forOrder(order).filter(p => p.payload.data.type === "delivery_order_status_updated");
      assert.deepEqual(sent.map(p => p.token), ["fixture-other-token"]);
    });
    await t.test("no-op statuses, unassigned orders and driver-originated changes do not push drivers", async () => {
      const order = await fixture();
      await notifications.notifyOrderStatusUpdated(order.toObject(), { previousStatus: "confirmed", newStatus: "shipped", source: "admin" });
      const assigned = { ...order.toObject(), deliveryBoy: driver._id };
      await notifications.notifyOrderStatusUpdated(assigned, { previousStatus: "shipped", newStatus: "shipped", source: "admin" });
      await notifications.notifyOrderStatusUpdated(assigned, { previousStatus: "confirmed", newStatus: "shipped", source: "delivery" });
      assert.equal(forOrder(order).length, 0);
    });
    await t.test("driver targets are deduplicated, cancelled fulfillments excluded and customer failure isolated", async sub => {
      const order = await fixture();
      const original = Notification.create;
      sub.mock.method(Notification, "create", function (value, ...args) {
        if (value.recipientType === "user") throw Error("Fixture customer inbox unavailable");
        return original.call(this, value, ...args);
      });
      const assigned = { ...order.toObject(), deliveryBoy: { _id: driver._id }, vendorFulfillments: [
        { deliveryBoy: driver._id, status: "shipped" }, { deliveryBoy: other._id, status: "cancelled" },
      ] };
      await assert.rejects(notifications.notifyOrderStatusUpdated(assigned,
        { previousStatus: "confirmed", newStatus: "shipped", source: "vendor" }), /customer inbox unavailable/);
      assert.deepEqual(forOrder(order).map(p => p.token), ["fixture-refreshed-token"]);
      assert.equal(await Notification.countDocuments({ order: order._id, recipientType: "deliveryBoy" }), 1);
    });
    await t.test("Firebase failures keep the assignment/inbox and emit only safe diagnostics", async () => {
      for (const value of ["invalid", "unconfigured", "throw"]) {
        mode = value; const order = await fixture(); await assign(order);
        await waitFor(() => warnings.length > 0);
        assert.equal(await Notification.countDocuments({ order: order._id, recipient: driver._id }), 1);
        assert.equal(String((await Order.findById(order._id)).deliveryBoy), driver.id);
      }
      mode = "success";
      assert.ok(warnings.every(args => Object.keys(args[1]).sort().join(",") === "reason,type"));
      assert.ok(!JSON.stringify(warnings).includes("private credential path"));
      await call("/delivery/profile", { fcm_id: null }, tokens.driver);
      const order = await fixture();
      assert.equal((await call(`/admin/orders/ecom/${order._id}/assign-driver`, { driverId: driver.id })).status, 200);
      await waitFor(() => warnings.some(args => args[1].reason === "missing_token"));
      assert.equal(await Notification.countDocuments({ order: order._id, recipient: driver._id }), 1);
      assert.equal(forOrder(order).length, 0);
    });
  } finally {
    if (server) await new Promise(resolve => server.close(resolve));
    await mongoose.connection.dropDatabase(); await mongoose.disconnect();
  }
});

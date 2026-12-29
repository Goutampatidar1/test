const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const { toPublicAppNotification } = require("../utils/appNotification");

test("placed, status and delivered pushes/list items expose the same order mongo ID", async context => {
  const N = require("../models/other/appNotification");
  const User = require("../models/entity/user");
  const push = require("../utils/pushNotification");
  let stored, pushed;
  context.mock.method(N, "create", async row => { stored = { ...row, _id: new mongoose.Types.ObjectId() }; return stored; });
  context.mock.method(User, "findById", () => ({ select: () => ({ lean: async () => ({ fcm_id: "synthetic-device" }) }) }));
  context.mock.method(push, "sendFcmNotification", async (_token, payload) => { pushed = payload.data; });
  delete require.cache[require.resolve("../utils/ecomOrderNotifications")];
  const { deliverNotification } = require("../utils/ecomOrderNotifications");
  const order = { _id: new mongoose.Types.ObjectId(), orderNumber: "ORD-QA", orderStatus: "pending" };
  for (const [type, status, canonical] of [["ecom_order_placed", "pending", "order_placed"], ["ecom_order_status_updated", "processing", "order_status"], ["ecom_order_status_updated", "delivered", "order_status"]]) {
    await deliverNotification({ recipientType: "user", recipientId: new mongoose.Types.ObjectId(), type, title: "QA order", message: "Synthetic", order, orderStatus: status });
    const item = toPublicAppNotification(stored);
    assert.equal(stored.type, type, "database type retained for existing consumers");
    for (const payload of [item, pushed]) {
      assert.equal(payload.type, canonical);
      assert.equal(payload.legacyType, type);
      assert.equal(payload.orderId, String(order._id));
      assert.equal(payload.referenceId, String(order._id));
      assert.equal(payload.orderStatus, status);
    }
  }
});

test("legacy customer notifications support populated orders and metadata IDs without using display numbers", () => {
  const id = new mongoose.Types.ObjectId();
  const base = { recipientType: "user", type: "ecom_order_status_updated" };
  assert.equal(toPublicAppNotification({ ...base, order: { _id: id } }).orderId, String(id));
  assert.equal(toPublicAppNotification({ ...base, metadata: { orderId: String(id) } }).referenceId, String(id));
  assert.equal(toPublicAppNotification({ ...base, orderNumber: "ORD-123" }).orderId, null);
  assert.equal(toPublicAppNotification({ ...base, recipientType: "vendor", order: id }).type, "ecom_order_status_updated");
});

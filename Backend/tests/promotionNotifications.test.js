const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const Subscription = require("../models/other/promotionSubscription");
const AppNotification = require("../models/other/appNotification");
const notify = require("../utils/appNotify");
const { approvePromotionRequest, rejectPromotionRequest } = require("../utils/promotionEngine");

test("promotion review notifies the correct shop/service owner only after saving", async context => {
  context.mock.method(require("../utils/linkedVendorApproval"), "assertServicePromotionOwnerApproved", async () => {});
  const sent = [];
  let saved = false;
  context.mock.method(notify, "queueAppNotification", payload => { assert.equal(saved, true); sent.push(payload); });
  let row;
  context.mock.method(Subscription, "findById", async () => row);
  for (const name of ["vendor", "venueVendor"]) context.mock.method(require("../models/entity/" + name), "findOne", () => ({ select: () => ({ lean: async () => ({ _id: row.vendor || row.venueVendor }) }) }));
  for (const ownerType of ["ecom", "venue"]) {
    row = { _id: new mongoose.Types.ObjectId(), ownerType, vendor: ownerType === "ecom" ? new mongoose.Types.ObjectId() : null, venueVendor: ownerType === "venue" ? new mongoose.Types.ObjectId() : null,
      planType: "banner", paymentStatus: "paid", planName: "QA banner", approvalStatus: "pending", status: "pending_review", startDate: new Date(), expiryDate: new Date(Date.now() + 86400000), save: async () => { saved = true; } };
    saved = false;
    await approvePromotionRequest(String(row._id));
    assert.equal(sent.at(-1).recipientType, ownerType === "venue" ? "venueVendor" : "vendor");
    assert.equal(new AppNotification({ ...sent.at(-1), recipient: sent.at(-1).recipientId }).validateSync(), undefined);
    await rejectPromotionRequest(String(row._id), null, "Please replace the image");
    assert.match(sent.at(-1).message, /Please replace the image/);
    const count = sent.length;
    await rejectPromotionRequest(String(row._id), null, "Same reason");
    assert.equal(sent.length, count);
  }
});

test("failed approval persistence never sends a notification", async context => {
  const id = new mongoose.Types.ObjectId();
  context.mock.method(Subscription, "findById", async () => ({ _id: id, vendor: id, status: "pending_review", approvalStatus: "pending", save: async () => { throw Error("Save failed"); } }));
  const queued = context.mock.method(notify, "queueAppNotification", () => {});
  await assert.rejects(() => approvePromotionRequest(String(id)), /Save failed/);
  assert.equal(queued.mock.callCount(), 0);
});

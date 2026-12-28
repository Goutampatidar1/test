const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const Notification = require("../models/other/appNotification");
const { applyVendorApprovalStatus } = require("../utils/vendorApproval");

test("shop and service approval notifications are valid and scoped to the affected vendor", () => {
  for (const recipientType of ["vendor", "venueVendor"]) {
    for (const approvalStatus of ["approved", "rejected"]) {
      const entity = { _id: new mongoose.Types.ObjectId(), approvalStatus: "pending" };
      const payload = applyVendorApprovalStatus(entity, { approvalStatus, rejectionReason: "Documents are unclear" }, { recipientType });
      assert.equal(payload.recipientType, recipientType);
      assert.equal(payload.recipientId, entity._id);
      assert.equal(payload.type, `account_${approvalStatus}`);
      if (approvalStatus === "rejected") assert.match(payload.message, /Documents are unclear/);
      const row = new Notification({ ...payload, recipient: payload.recipientId });
      assert.equal(row.validateSync(), undefined);
      assert.equal(applyVendorApprovalStatus(entity, { approvalStatus, rejectionReason: "Documents are unclear" }, { recipientType }), undefined);
    }
  }
});

test("invalid rejection never generates a notification or changes approval", () => {
  const entity = { _id: new mongoose.Types.ObjectId(), approvalStatus: "pending" };
  assert.throws(() => applyVendorApprovalStatus(entity, { approvalStatus: "rejected", rejectionReason: "" }), /reason is required/);
  assert.equal(entity.approvalStatus, "pending");
});

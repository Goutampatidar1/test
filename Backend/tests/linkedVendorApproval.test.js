const test = require("node:test");
const assert = require("node:assert/strict");
const Vendor = require("../models/entity/vendor");
const VenueVendor = require("../models/entity/venueVendor");
const { assertServicePromotionOwnerApproved, syncLinkedVendorApproval } = require("../utils/linkedVendorApproval");

test("a pending service account inherits approval from its approved both-account shop", async context => {
  let saved = 0;
  const service = { phone: "9000000001", vendorPanelType: "both", status: "active", approvalStatus: "pending", save: async () => saved++ };
  context.mock.method(VenueVendor, "findById", async () => service);
  context.mock.method(Vendor, "findOne", async () => ({ vendorPanelType: "both", status: "active", approvalStatus: "approved" }));
  await assertServicePromotionOwnerApproved("synthetic-id");
  assert.equal(service.approvalStatus, "approved");
  assert.equal(saved, 1);
});

test("service-only, rejected, suspended and blocked accounts cannot inherit shop approval", async context => {
  let service;
  context.mock.method(VenueVendor, "findById", async () => service);
  context.mock.method(Vendor, "findOne", async () => ({ vendorPanelType: "ecom", status: "active", approvalStatus: "approved" }));
  for (const [vendorPanelType, status, approvalStatus] of [["service", "active", "pending"], ["both", "active", "rejected"], ["both", "active", "suspended"], ["both", "blocked", "pending"]]) {
    service = { phone: "9000000001", vendorPanelType, status, approvalStatus, save: async () => assert.fail("must not save") };
    await assert.rejects(() => assertServicePromotionOwnerApproved("synthetic-id"), /Approve the active service account/);
  }
});

test("admin review synchronizes the linked counterpart in either direction", async context => {
  let saved = 0;
  const other = { vendorPanelType: "both", approvalStatus: "pending", save: async () => saved++ };
  context.mock.method(Vendor, "findOne", async () => other);
  context.mock.method(VenueVendor, "findOne", async () => other);
  await syncLinkedVendorApproval({ phone: "9000000001", vendorPanelType: "both", approvalStatus: "approved" }, "ecom");
  assert.equal(other.approvalStatus, "approved");
  await syncLinkedVendorApproval({ phone: "9000000001", vendorPanelType: "both", approvalStatus: "rejected", rejectionReason: "Incomplete documents" }, "venue");
  assert.equal(other.approvalStatus, "rejected");
  assert.equal(other.status, "inactive");
  assert.equal(saved, 2);
});

const test = require("node:test");
const assert = require("node:assert/strict");
const Vendor = require("../models/entity/vendor");
const VenueVendor = require("../models/entity/venueVendor");
const { assertServicePromotionOwnerApproved, syncLinkedVendorApproval } = require("../utils/linkedVendorApproval");

test("banner approval never approves a pending service account even if its shop is approved", async context => {
  let saved = 0;
  const service = { phone: "9000000001", vendorPanelType: "both", status: "active", approvalStatus: "pending", save: async () => saved++ };
  context.mock.method(VenueVendor, "findById", async () => service);
  context.mock.method(Vendor, "findOne", async () => ({ vendorPanelType: "both", status: "active", approvalStatus: "approved" }));
  await assert.rejects(() => assertServicePromotionOwnerApproved("synthetic-id"), /Approve the active service account/);
  assert.equal(service.approvalStatus, "pending");
  assert.equal(saved, 0);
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

test("admin registration approval activates both accounts in either direction", async context => {
  let saved = 0;
  const other = { vendorPanelType: "both", approvalStatus: "pending", save: async () => saved++ };
  context.mock.method(Vendor, "findOne", async () => other);
  context.mock.method(VenueVendor, "findOne", async () => other);
  await syncLinkedVendorApproval({ phone: "9000000001", vendorPanelType: "both", approvalStatus: "approved" }, "ecom");
  assert.equal(other.approvalStatus, "approved");
  assert.equal(other.status, "active");
  other.approvalStatus = "pending";
  await syncLinkedVendorApproval({ phone: "9000000001", vendorPanelType: "both", approvalStatus: "approved" }, "venue");
  assert.equal(other.approvalStatus, "approved");
  assert.equal(other.status, "active");
  assert.equal(saved, 2);
});

test("single-mode approval and other review actions do not alter a counterpart", async context => {
  const other = { vendorPanelType: "service", approvalStatus: "pending", save: async () => assert.fail("must not save") };
  context.mock.method(VenueVendor, "findOne", async () => other);
  await syncLinkedVendorApproval({ phone: "9000000001", vendorPanelType: "ecom", approvalStatus: "approved" }, "ecom");
  for (const approvalStatus of ["pending", "rejected", "suspended"]) {
    await syncLinkedVendorApproval({ phone: "9000000001", vendorPanelType: "both", approvalStatus }, "ecom");
  }
  assert.equal(other.approvalStatus, "pending");
});

process.env.NODE_ENV = "test";
const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const mongoose = require("mongoose");
const Subscription = require("../models/other/promotionSubscription");
const Admin = require("../models/entity/admin");
const Vendor = require("../models/entity/vendor");
const VenueVendor = require("../models/entity/venueVendor");
const notify = require("../utils/appNotify");
const controller = require("../controllers/adminControllers/promotionRequestController");
const { signAccessToken } = require("../utils/jwt");
const { startOfIstDay, addIstCalendarDays } = require("../utils/dateOnly");

function query(producer, projections = []) {
  const q = {
    populate(field, fields) { projections.push({ field, fields }); return q; },
    select() { return q; }, sort() { return q; }, skip() { return q; }, limit() { return q; },
    lean: async () => producer(),
    then: (resolve, reject) => Promise.resolve().then(producer).then(resolve, reject),
  };
  return q;
}

function invoke(handler, request) {
  return new Promise((resolve, reject) => handler(request, {
    status() { return this; }, json: resolve,
  }, reject));
}

test("admin request list exposes separate shop/service account approval states", async context => {
  const projections = [];
  const serviceId = new mongoose.Types.ObjectId();
  const shopId = new mongoose.Types.ObjectId();
  const rows = [
    { _id: new mongoose.Types.ObjectId(), ownerType: "venue", planType: "banner", status: "pending_review",
      approvalStatus: "pending", paymentStatus: "free",
      venueVendor: { _id: serviceId, businessName: "QA service", status: "active", approvalStatus: "pending" } },
    { _id: new mongoose.Types.ObjectId(), ownerType: "ecom", planType: "banner", status: "pending_review",
      approvalStatus: "pending", paymentStatus: "paid",
      vendor: { _id: shopId, businessName: "QA shop", status: "active", approvalStatus: "approved", isOpen: false } },
  ];
  context.mock.method(Subscription, "find", filter => query(() => filter.status?.$in ? [] : rows, projections));
  context.mock.method(Subscription, "countDocuments", async () => rows.length);
  const result = await invoke(controller.listRequests, { query: {}, protocol: "http", get: () => "localhost" });
  assert.equal(result.requests[0].vendor.kind, "venue");
  assert.equal(String(result.requests[0].vendor._id), String(serviceId));
  assert.equal(result.requests[0].vendor.approvalStatus, "pending");
  assert.equal(result.requests[0].vendor.status, "active");
  assert.equal(result.requests[1].vendor.approvalStatus, "approved");
  assert.equal(result.requests[1].vendor.isOpen, false);
  for (const field of ["vendor", "venueVendor"]) {
    const projection = projections.find(p => p.field === field)?.fields || "";
    assert.match(projection, /approvalStatus/);
    assert.match(projection, /status/);
  }
});

test("admin request detail includes its service owner for account review", async context => {
  const owner = { _id: new mongoose.Types.ObjectId(), businessName: "QA service", status: "active", approvalStatus: "pending" };
  const row = { _id: new mongoose.Types.ObjectId(), ownerType: "venue", planType: "banner", status: "pending_review",
    approvalStatus: "pending", paymentStatus: "free", venueVendor: owner };
  context.mock.method(Subscription, "findById", () => query(() => row));
  const result = await invoke(controller.getRequestById, {
    params: { id: String(row._id) }, protocol: "http", get: () => "localhost",
  });
  assert.equal(result.request.vendor.kind, "venue");
  assert.equal(String(result.request.vendor._id), String(owner._id));
  assert.equal(result.request.vendor.approvalStatus, "pending");
});

test("only Admin can approve or reject a promotion through the moderation API", async context => {
  const adminId = new mongoose.Types.ObjectId();
  const ownerId = new mongoose.Types.ObjectId();
  let saves = 0;
  const start = startOfIstDay(new Date());
  const row = { _id: new mongoose.Types.ObjectId(), ownerType: "venue", venueVendor: ownerId,
    planType: "banner", planName: "QA review", status: "pending_review", approvalStatus: "pending",
    paymentStatus: "free", amount: 0, startDate: start, expiryDate: addIstCalendarDays(start, 2),
    async save() { saves += 1; return this; }, toObject() { return { ...this }; } };
  const owner = { _id: ownerId, status: "active", approvalStatus: "approved", isOpen: true };
  context.mock.method(Admin, "findById", () => query(() => ({ _id: adminId, status: "active" })));
  context.mock.method(Subscription, "findById", () => query(() => row));
  for (const Model of [Vendor, VenueVendor]) {
    context.mock.method(Model, "findOne", () => query(() => owner));
    context.mock.method(Model, "findById", () => query(() => owner));
  }
  const queued = context.mock.method(notify, "queueAppNotification", () => {});
  const app = express();
  app.use(express.json());
  app.use("/api/admin/promotion-requests", require("../routes/adminRoutes/promotionRequestsRoutes"));
  app.use(require("../middleware/errorHandler").errorHandler);
  const server = app.listen(0, "127.0.0.1");
  await new Promise(resolve => server.once("listening", resolve));
  context.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}/api/admin/promotion-requests/${row._id}`;

  for (const role of [null, "user", "vendor", "venueVendor"]) {
    for (const action of ["approve", "reject"]) {
      const headers = { "Content-Type": "application/json" };
      if (role) headers.Authorization = `Bearer ${signAccessToken({ sub: String(ownerId), role })}`;
      const response = await fetch(`${base}/${action}`, { method: "POST", headers,
        body: JSON.stringify({ reason: "QA rejected" }) });
      await response.json();
      assert.equal(response.status, role ? 403 : 401);
    }
  }
  assert.equal(saves, 0);
  assert.equal(queued.mock.callCount(), 0);
  const headers = { "Content-Type": "application/json",
    Authorization: `Bearer ${signAccessToken({ sub: String(adminId), role: "admin" })}` };
  const approved = await fetch(`${base}/approve`, { method: "POST", headers, body: "{}" });
  const payload = await approved.json();
  assert.equal(approved.status, 200);
  assert.equal(payload.request.approvalStatus, "approved");
  assert.equal(payload.request.status, "active");
  assert.equal(String(row.reviewedBy), String(adminId));
  const rejected = await fetch(`${base}/reject`, { method: "POST", headers,
    body: JSON.stringify({ reason: "Please replace this banner" }) });
  const rejection = await rejected.json();
  assert.equal(rejected.status, 200);
  assert.equal(rejection.request.approvalStatus, "rejected");
  assert.equal(rejection.request.rejectionReason, "Please replace this banner");
  assert.equal(saves, 2);
  assert.equal(queued.mock.callCount(), 2);
});

const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const Order = require("../models/other/venueOrder");
const Settlement = require("../models/other/venueVendorSettlement");
const { bookingSettlement, settleVenueBooking, activeSettlementPipeline } = require("../utils/venueVendorWallet");
const base = { _id: new mongoose.Types.ObjectId(), vendor: new mongoose.Types.ObjectId(), orderNumber: "BK-QA", grandTotal: 1000, subTotal: 1000, amountPaid: 1000, remainingAmount: 0, paymentStatus: "paid", paymentMethod: "online", orderStatus: "delivered", adminCommissionPercent: 10, adminCommissionAmount: 100 };

test("service settlement requires completion AND full payment, not a token or a status alone", () => {
  assert.equal(bookingSettlement(base).amount, 900);
  for (const orderStatus of ["pending", "confirmed", "processing", "cancelled", "refunded"]) assert.equal(bookingSettlement({ ...base, orderStatus }), null);
  for (const paymentStatus of ["pending", "partially_paid", "failed", "refunded", "partially_refunded"]) assert.equal(bookingSettlement({ ...base, paymentStatus }), null);
  assert.equal(bookingSettlement({ ...base, tokenAmount: 200, amountPaid: 200, remainingAmount: 800, paymentStatus: "partially_paid" }), null);
  assert.equal(bookingSettlement({ ...base, amountPaid: 200, remainingAmount: 800 }), null);
  assert.equal(bookingSettlement({ ...base, vendor: null }), null);
});

test("service earnings use the saved commission, including zero, with currency rounding", () => {
  assert.equal(bookingSettlement({ ...base, adminCommissionPercent: 0, adminCommissionAmount: 0 }).amount, 1000);
  assert.equal(bookingSettlement({ ...base, grandTotal: 199.99, amountPaid: 199.99, adminCommissionAmount: 20 }).amount, 179.99);
  assert.equal(bookingSettlement({ ...base, adminCommissionPercent: 100, adminCommissionAmount: 1000 }).amount, 0);
});

test("concurrent/repeated settlement inserts only one immutable booking credit", async context => {
  context.mock.method(require("../utils/serviceWalletBridge"), "projectSharedServiceCredit", async () => {});
  let stored;
  context.mock.method(Order, "findById", () => ({ lean: async () => base }));
  context.mock.method(Settlement, "updateOne", async (filter, update, options) => {
    assert.equal(String(filter._id), String(base._id));
    assert.equal(options.upsert, true);
    assert.equal(update.$set, undefined);
    stored ||= update.$setOnInsert;
  });
  await Promise.all(Array.from({ length: 20 }, () => settleVenueBooking(base._id)));
  assert.equal(stored.amount, 900);
  assert.equal(stored.status, "success");
});

test("cancellation/refund reverses existing service settlement instead of crediting again", async context => {
  context.mock.method(require("../utils/serviceWalletBridge"), "projectSharedServiceCredit", async () => {});
  context.mock.method(Order, "findById", () => ({ lean: async () => ({ ...base, paymentStatus: "refunded" }) }));
  let reversed = false;
  context.mock.method(Settlement, "updateOne", async (filter, update, options) => {
    assert.equal(options, undefined);
    assert.equal(filter.status, "success");
    assert.equal(update.$set.status, "cancelled");
    reversed = true;
  });
  assert.equal(await settleVenueBooking(base._id), null);
  assert.equal(reversed, true);
});

test("wallet query scopes service vendor and live completion/payment state, including cancellation races", () => {
  const pipeline = activeSettlementPipeline(base.vendor);
  assert.equal(String(pipeline[0].$match.vendor), String(base.vendor));
  const match = pipeline.at(-1).$match;
  assert.equal(match["booking.orderStatus"], "delivered");
  assert.equal(match["booking.paymentStatus"], "paid");
  assert.equal(String(match["booking.vendor"]), String(base.vendor));
  assert.equal(match.$expr.$and.length, 2);
});

test("service wallet requires service authentication; shop token cannot cross into service wallet", async context => {
  const express = require("express");
  const { signAccessToken } = require("../utils/jwt");
  const { errorHandler } = require("../middleware/errorHandler");
  const app = express(); app.use("/wallet", require("../routes/venueVendorRoutes/walletRoutes")); app.use(errorHandler);
  const server = app.listen(0, "127.0.0.1");
  context.after(() => new Promise(resolve => server.close(resolve)));
  await new Promise(resolve => server.once("listening", resolve));
  const url = `http://127.0.0.1:${server.address().port}/wallet`;
  assert.equal((await fetch(url)).status, 401);
  const token = signAccessToken({ sub: String(base.vendor), role: "vendor" });
  assert.equal((await fetch(url, { headers: { Authorization: `Bearer ${token}` } })).status, 403);
});

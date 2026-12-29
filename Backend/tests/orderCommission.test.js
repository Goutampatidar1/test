const test = require("node:test");
const assert = require("node:assert/strict");
const AppConfig = require("../models/bussiness/appConfig");
const Order = require("../models/other/order");
const { orderCommissionPercent, snapshotVendorCommissionPercent } = require("../utils/orderCommission");

test("commission setting changes apply to future snapshots, including an explicit zero rate", async (context) => {
  let percentage = 0;
  context.mock.method(AppConfig, "findOne", () => ({ select: () => ({ lean: async () => ({ commissions: [{ type: "Vendor", percentage }] }) }) }));
  const oldOrder = { vendorCommissionPercent: await snapshotVendorCommissionPercent() };
  percentage = 10;
  const nextOrder = { vendorCommissionPercent: await snapshotVendorCommissionPercent() };
  percentage = 25;
  assert.equal(orderCommissionPercent(oldOrder), 0);
  assert.equal(orderCommissionPercent(nextOrder), 10);
  assert.equal(await snapshotVendorCommissionPercent(), 25);
  assert.equal(orderCommissionPercent({}), 0);
  assert.equal(Order.schema.path("vendorCommissionPercent").options.immutable, true);
});

test("admin financial summaries calculate each order using its own saved commission", async (context) => {
  const mongoose = require("mongoose");
  const Product = require("../models/other/product");
  const Vendor = require("../models/entity/vendor");
  const vendor = new mongoose.Types.ObjectId();
  const product = new mongoose.Types.ObjectId();
  context.mock.method(Product, "find", () => ({ select: () => ({ lean: async () => [{ _id: product, addedById: vendor, role: "Vendor" }] }) }));
  context.mock.method(Vendor, "find", () => ({ select: () => ({ lean: async () => [{ _id: vendor, name: "Demo" }] }) }));
  context.mock.method(AppConfig, "findOne", () => { throw new Error("Historical calculations must not read current settings"); });
  const makeOrder = (rate) => ({ _id: new mongoose.Types.ObjectId(), ...(rate === undefined ? {} : { vendorCommissionPercent: rate }),
    items: [{ product, vendor, quantity: 1, unitPrice: 199, totalPrice: 199 }], subTotal: 199, shippingCharge: 40, grandTotal: 239 });
  const orders = [makeOrder(), makeOrder(0), makeOrder(10)];
  const { buildAdminEcomPaymentSummariesForOrders } = require("../utils/ecomOrderVendorEarnings");
  const summaries = await buildAdminEcomPaymentSummariesForOrders(orders);
  assert.deepEqual(orders.map((order) => summaries.get(String(order._id)).adminCommission), [0, 0, 19.9]);
  assert.deepEqual(orders.map((order) => summaries.get(String(order._id)).vendorAmount), [239, 239, 219.1]);
  for (const orderStatus of ["cancelled", "refunded"]) {
    const cancelled = { ...makeOrder(10), orderStatus };
    const summary = (await buildAdminEcomPaymentSummariesForOrders([cancelled])).get(String(cancelled._id));
    assert.equal(summary.adminCommission, 0);
    assert.equal(summary.vendorAmount, 0);
    assert.equal(summary.originalAdminCommission, 19.9);
    assert.equal(summary.adminCommissionPercent, 10);
    assert.equal(summary.settlementStatus, "cancelled");
  }
});

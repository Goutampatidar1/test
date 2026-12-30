const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const Vendor = require("../models/entity/vendor");
const Service = require("../models/entity/venueVendor");
const Order = require("../models/other/venueOrder");
const Settlement = require("../models/other/venueVendorSettlement");
const Transaction = require("../models/other/vendorWalletTransaction");
const { projectSharedServiceCredit, linkedShopVendorId } = require("../utils/serviceWalletBridge");

function fixture(context) {
  const entry = { _id: new mongoose.Types.ObjectId(), vendor: new mongoose.Types.ObjectId(), walletVendor: new mongoose.Types.ObjectId(), amount: 900, orderNumber: "BK-QA", status: "success", processedAt: new Date() };
  const order = { _id: entry._id, vendor: entry.vendor, orderNumber: entry.orderNumber, orderStatus: "delivered", paymentStatus: "paid", paymentMethod: "online", grandTotal: 1000, subTotal: 1000, amountPaid: 1000, remainingAmount: 0, adminCommissionPercent: 10, adminCommissionAmount: 100 };
  const credits = new Set(), reversals = new Set(), journal = new Map();
  const wallet = { balance: 100 };
  context.mock.method(Settlement, "findById", () => ({ lean: async () => ({ ...entry }) }));
  context.mock.method(Order, "findById", () => ({ lean: async () => ({ ...order }) }));
  context.mock.method(Vendor, "updateOne", async (filter, update) => {
    assert.equal(String(filter._id), String(entry.walletVendor));
    const key = String(entry._id);
    if (update.$addToSet.serviceWalletCredits && !credits.has(key) && !reversals.has(key)) { wallet.balance += update.$inc.walletBalance; credits.add(key); }
    if (update.$addToSet.serviceWalletReversals && credits.has(key) && !reversals.has(key)) { wallet.balance += update.$inc.walletBalance; reversals.add(key); }
  });
  context.mock.method(Vendor, "exists", async filter => {
    const key = String(entry._id);
    if (typeof filter.serviceWalletReversals === "object" && filter.serviceWalletReversals.$ne) return credits.has(key) && !reversals.has(key);
    return reversals.has(key);
  });
  const saveJournal = async (filter, update) => {
    if (update.$setOnInsert && !journal.has(filter.transactionId)) journal.set(filter.transactionId, { ...update.$setOnInsert });
    if (update.$set && journal.has(filter.transactionId)) Object.assign(journal.get(filter.transactionId), update.$set);
  };
  context.mock.method(Transaction, "updateOne", saveJournal);
  return { entry, order, wallet, journal, saveJournal };
}

test("both-account service earning updates the real shop wallet and history once under concurrent retries", async context => {
  const f = fixture(context);
  await Promise.all(Array.from({ length: 20 }, () => projectSharedServiceCredit(f.entry._id)));
  assert.equal(f.wallet.balance, 1000);
  assert.equal(f.journal.size, 1);
  assert.equal([...f.journal.values()][0].category, "service_earning");
  assert.equal(String([...f.journal.values()][0].venueOrder), String(f.entry._id));
  f.entry.status = "cancelled"; f.order.orderStatus = "cancelled"; f.order.paymentStatus = "refunded";
  await Promise.all(Array.from({ length: 20 }, () => projectSharedServiceCredit(f.entry._id)));
  assert.equal(f.wallet.balance, 100);
  assert.equal(f.journal.size, 2);
  assert.equal(f.journal.get(`SVW-${f.entry._id}`).status, "cancelled");
  assert.equal(f.journal.get(`SVR-${f.entry._id}`).amount, 900);
});

test("interrupted history write can retry without crediting the vendor balance again", async context => {
  const f = fixture(context); let fail = true;
  context.mock.method(Transaction, "updateOne", async (...args) => { if (fail) { fail = false; throw Error("simulated journal interruption"); } return f.saveJournal(...args); });
  await assert.rejects(projectSharedServiceCredit(f.entry._id), /simulated journal/);
  assert.equal(f.wallet.balance, 1000);
  assert.equal(f.journal.size, 0);
  await projectSharedServiceCredit(f.entry._id);
  assert.equal(f.wallet.balance, 1000);
  assert.equal(f.journal.size, 1);
});

test("wallet link requires explicit both mode and a single exact-phone match", async context => {
  let mode = "service", queryCount = 0, matches = [];
  context.mock.method(Service, "findById", () => ({ select: () => ({ lean: async () => ({ phone: "9876543210", vendorPanelType: mode }) }) }));
  context.mock.method(Vendor, "find", filter => { queryCount++; assert.equal(filter.vendorPanelType, "both"); assert.deepEqual(filter.phone.$in, ["9876543210", "919876543210", "+919876543210", "09876543210"]); return { select: () => ({ limit: () => ({ lean: async () => matches }) }) }; });
  assert.equal(await linkedShopVendorId(new mongoose.Types.ObjectId()), null); assert.equal(queryCount, 0);
  mode = "both"; assert.equal(await linkedShopVendorId(new mongoose.Types.ObjectId()), null);
  const id = new mongoose.Types.ObjectId(); matches = [{ _id: id }]; assert.equal(await linkedShopVendorId(new mongoose.Types.ObjectId()), id);
  matches.push({ _id: new mongoose.Types.ObjectId() }); assert.equal(await linkedShopVendorId(new mongoose.Types.ObjectId()), null);
});

const Vendor = require("../models/entity/vendor");
const VenueVendor = require("../models/entity/venueVendor");
const Order = require("../models/other/venueOrder");
const Settlement = require("../models/other/venueVendorSettlement");
const Transaction = require("../models/other/vendorWalletTransaction");
const { phoneLookupValues } = require("./phone");

async function linkedAccount(account, Model) {
  if (account?.vendorPanelType !== "both" || !account.phone) return null;
  let phones;
  try { phones = phoneLookupValues(account.phone); } catch { return null; }
  // Match only explicit both registrations with an exact canonical phone. Never
  // guess a wallet owner from a name, email, or a partial phone match.
  const rows = await Model.find({ vendorPanelType: "both", phone: { $in: phones } }).select("_id").limit(2).lean();
  return rows.length === 1 ? rows[0]._id : null;
}
async function linkedShopVendorId(serviceVendorId) {
  const service = await VenueVendor.findById(serviceVendorId).select("phone vendorPanelType").lean();
  return linkedAccount(service, Vendor);
}

async function reverseSharedCredit(entry) {
  if (!entry?.walletVendor || entry.amount <= 0) return;
  await Vendor.updateOne({ _id: entry.walletVendor, serviceWalletCredits: entry._id, serviceWalletReversals: { $ne: entry._id } }, {
    $inc: { walletBalance: -entry.amount }, $addToSet: { serviceWalletReversals: entry._id },
  });
  const reversed = await Vendor.exists({ _id: entry.walletVendor, serviceWalletReversals: entry._id });
  if (!reversed) return;
  await Transaction.updateOne({ transactionId: `SVW-${entry._id}`, vendor: entry.walletVendor }, { $set: { status: "cancelled" } });
  try { await Transaction.updateOne({ transactionId: `SVR-${entry._id}` }, { $setOnInsert: {
    vendor: entry.walletVendor, transactionId: `SVR-${entry._id}`, venueOrder: entry._id,
    direction: "debit", category: "service_earning_reversal", amount: entry.amount, status: "success",
    title: "Service earning reversed", remarks: `Reversal for ${entry.orderNumber}`, processedAt: new Date(),
  } }, { upsert: true }); } catch (error) { if (error.code !== 11000) throw error; }
}

async function projectSharedServiceCredit(bookingId) {
  let entry = await Settlement.findById(bookingId).lean();
  if (!entry) return;
  if (!entry.walletVendor && entry.status === "success") {
    const walletVendor = await linkedShopVendorId(entry.vendor);
    if (walletVendor) {
      await Settlement.updateOne({ _id: entry._id, walletVendor: null }, { $set: { walletVendor } });
      entry = await Settlement.findById(bookingId).lean();
    }
  }
  if (!entry?.walletVendor || entry.amount <= 0) return;
  const order = await Order.findById(bookingId).lean();
  const eligible = require("./venueVendorWallet").bookingSettlement(order);
  if (entry.status !== "success" || !eligible) {
    if (["cancelled", "refunded"].includes(order?.orderStatus) || ["refunded", "partially_refunded"].includes(order?.paymentStatus)) await reverseSharedCredit(entry);
    return;
  }
  // Credit and record its replay key in one atomic wallet-document update.
  await Vendor.updateOne({ _id: entry.walletVendor, serviceWalletCredits: { $ne: entry._id }, serviceWalletReversals: { $ne: entry._id } }, {
    $inc: { walletBalance: entry.amount }, $addToSet: { serviceWalletCredits: entry._id },
  });
  const credited = await Vendor.exists({ _id: entry.walletVendor, serviceWalletCredits: entry._id, serviceWalletReversals: { $ne: entry._id } });
  if (!credited) return;
  try {
    await Transaction.updateOne({ transactionId: `SVW-${entry._id}` }, { $setOnInsert: {
      vendor: entry.walletVendor, transactionId: `SVW-${entry._id}`, venueOrder: entry._id,
      direction: "credit", category: "service_earning", amount: entry.amount, status: "success",
      title: "Service booking earning", remarks: `Earning for ${entry.orderNumber} after saved commission`, processedAt: entry.processedAt,
    } }, { upsert: true });
  } catch (error) { if (error.code !== 11000) throw error; }
  // Recheck after credit so a cancellation racing the projection is reversed.
  const fresh = await Order.findById(bookingId).lean();
  if (["cancelled", "refunded"].includes(fresh?.orderStatus) || ["refunded", "partially_refunded"].includes(fresh?.paymentStatus)) await reverseSharedCredit(entry);
}

async function reconcileServiceWalletForShop(vendorId) {
  const shop = await Vendor.findById(vendorId).select("phone vendorPanelType").lean();
  const serviceId = await linkedAccount(shop, VenueVendor);
  const existing = await Settlement.find({ walletVendor: vendorId }).select("_id").lean();
  const orders = serviceId ? await Order.find({ vendor: serviceId, orderStatus: "delivered", paymentStatus: "paid" }).select("_id").lean() : [];
  const ids = new Set([...existing, ...orders].map(row => String(row._id)));
  for (const id of ids) {
    await require("./venueVendorWallet").settleVenueBooking(id);
    await projectSharedServiceCredit(id);
  }
}
module.exports = { linkedShopVendorId, projectSharedServiceCredit, reconcileServiceWalletForShop };

const mongoose = require("mongoose");
const VenueOrder = require("../models/other/venueOrder");
const Settlement = require("../models/other/venueVendorSettlement");
const { buildBookingPaymentSummary } = require("./venueBooking");
const { money } = require("./venueCommission");

function bookingSettlement(order) {
  if (!order?.vendor) return null; // Admin-owned bookings have no vendor payout.
  const payment = buildBookingPaymentSummary(order);
  if (order.orderStatus !== "delivered" || order.paymentStatus !== "paid" ||
      payment.paymentStatus !== "paid" || payment.remainingAmount > 0.001 ||
      payment.amountPaid + 0.001 < payment.grandTotal || payment.grandTotal <= 0) return null;
  const grossAmount = money(payment.grandTotal);
  // Snapshot only: never read today's AppConfig or the edited service price.
  const percent = Math.min(100, Math.max(0, Number(order.adminCommissionPercent) || 0));
  const commission = order.adminCommissionAmount != null && Number.isFinite(Number(order.adminCommissionAmount))
    ? money(order.adminCommissionAmount) : money(grossAmount * percent / 100);
  const adminCommissionAmount = Math.min(grossAmount, Math.max(0, commission));
  return { vendor: order.vendor, orderNumber: order.orderNumber, grossAmount,
    adminCommissionPercent: percent, adminCommissionAmount, amount: money(grossAmount - adminCommissionAmount) };
}

async function settleVenueBooking(orderRef) {
  // Always load current persisted state, including when called with an old document.
  const order = await VenueOrder.findById(orderRef?._id ?? orderRef).lean();
  if (!order) return null;
  const cancelled = ["cancelled", "refunded"].includes(order.orderStatus) ||
    ["refunded", "partially_refunded"].includes(order.paymentStatus);
  if (cancelled) {
    await Settlement.updateOne({ _id: order._id, status: "success" }, { $set: { status: "cancelled", reversedAt: new Date() } });
    await require("./serviceWalletBridge").projectSharedServiceCredit(order._id);
    return null;
  }
  const snapshot = bookingSettlement(order);
  if (!snapshot) return null;
  try {
    await Settlement.updateOne({ _id: order._id }, { $setOnInsert: {
      ...snapshot, status: "success", processedAt: new Date(),
    } }, { upsert: true });
  } catch (error) {
    if (error.code !== 11000) throw error; // A concurrent call inserted the same booking.
  }
  await require("./serviceWalletBridge").projectSharedServiceCredit(order._id);
  return snapshot;
}

function activeSettlementPipeline(vendorId) {
  return [
    { $match: { vendor: new mongoose.Types.ObjectId(String(vendorId)), status: "success" } },
    { $lookup: { from: VenueOrder.collection.name, localField: "_id", foreignField: "_id", as: "booking" } },
    { $unwind: "$booking" },
    // Recheck live booking state even if a cancellation races with settlement.
    { $match: { "booking.vendor": new mongoose.Types.ObjectId(String(vendorId)), "booking.orderStatus": "delivered", "booking.paymentStatus": "paid",
      $expr: { $and: [ { $gte: ["$booking.amountPaid", "$booking.grandTotal"] }, { $lte: ["$booking.remainingAmount", 0] } ] } } },
  ];
}

async function getVenueVendorWallet(vendorId) {
  // Recover eligible historical bookings and interrupted settlement retries. No
  // current commission is applied and each booking keeps its unique ledger key.
  const orders = await VenueOrder.find({ vendor: vendorId, orderStatus: "delivered", paymentStatus: "paid" }).select("_id").lean();
  for (const order of orders) await settleVenueBooking(order._id);
  const [summary] = await Settlement.aggregate([...activeSettlementPipeline(vendorId),
    { $group: { _id: null, total: { $sum: "$amount" }, commission: { $sum: "$adminCommissionAmount" }, count: { $sum: 1 } } }]);
  return { walletBalance: money(summary?.total), totalEarnings: money(summary?.total), adminCommissionAmount: money(summary?.commission), settledBookings: summary?.count || 0, settlementPolicy: "completed_and_fully_paid" };
}

async function listVenueVendorWalletTransactions(vendorId, { page = 1, limit = 20 } = {}) {
  const result = await Settlement.aggregate([...activeSettlementPipeline(vendorId), { $sort: { processedAt: -1, _id: -1 } },
    { $facet: { rows: [{ $skip: (page - 1) * limit }, { $limit: limit }, { $project: { booking: 0 } }], count: [{ $count: "total" }] } }]);
  const total = result[0]?.count[0]?.total || 0;
  return { transactions: (result[0]?.rows || []).map(row => ({ ...row, orderId: row._id, bookingId: row._id, transactionId: `SVW-${row._id}`, title: `Service booking ${row.orderNumber}`, direction: "credit", category: "booking_earning", signedAmount: row.amount })), pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) } };
}
module.exports = { bookingSettlement, settleVenueBooking, activeSettlementPipeline, getVenueVendorWallet, listVenueVendorWalletTransactions };

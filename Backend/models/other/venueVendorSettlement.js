const mongoose = require("mongoose");
// One settlement per booking. The ledger, rather than an independently incremented
// balance, is authoritative so retries cannot pay the same booking twice.
const schema = new mongoose.Schema({
  _id: { type: mongoose.Schema.Types.ObjectId, ref: "VenueOrder" },
  vendor: { type: mongoose.Schema.Types.ObjectId, ref: "VenueVendor", required: true, index: true },
  walletVendor: { type: mongoose.Schema.Types.ObjectId, ref: "Vendor", default: null, index: true },
  orderNumber: { type: String, required: true },
  grossAmount: { type: Number, required: true, min: 0 },
  adminCommissionPercent: { type: Number, required: true, min: 0, max: 100 },
  adminCommissionAmount: { type: Number, required: true, min: 0 },
  amount: { type: Number, required: true, min: 0 },
  status: { type: String, enum: ["success", "cancelled"], required: true },
  processedAt: { type: Date, required: true },
  reversedAt: { type: Date, default: null },
}, { timestamps: true, versionKey: false });
module.exports = mongoose.model("VenueVendorSettlement", schema);

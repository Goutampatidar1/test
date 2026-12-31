const mongoose = require("mongoose");

// Shared by checkout and wallet: the intrinsic _id index fences cross-flow reuse
// on standalone MongoDB. Legacy rows without purpose remain checkout claims.
const schema = new mongoose.Schema({
  _id: { type: String, required: true },
  purpose: { type: String, enum: ["ecom", "wallet_topup"], immutable: true },
  order: { type: mongoose.Schema.Types.ObjectId, ref: "Order", required: function () { return this.purpose !== "wallet_topup"; }, immutable: true },
  walletTransaction: { type: mongoose.Schema.Types.ObjectId, ref: "WalletTransaction", required: function () { return this.purpose === "wallet_topup"; }, immutable: true },
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
  gatewayOrderId: { type: String, required: function () { return this.purpose !== "wallet_topup"; }, immutable: true },
  amountPaise: { type: Number, required: true, immutable: true },
  currency: { type: String, required: true, immutable: true },
  verifiedAt: { type: Date, required: true },
  notificationScheduledAt: Date,
}, { timestamps: true, versionKey: false });

module.exports = mongoose.model("EcomPaymentClaim", schema);

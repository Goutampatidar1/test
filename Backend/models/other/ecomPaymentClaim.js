const mongoose = require("mongoose");

// The intrinsic _id index fences concurrent payment reuse on standalone MongoDB.
const schema = new mongoose.Schema({
  _id: { type: String, required: true },
  order: { type: mongoose.Schema.Types.ObjectId, ref: "Order", required: true, immutable: true },
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
  gatewayOrderId: { type: String, required: true, immutable: true },
  amountPaise: { type: Number, required: true, immutable: true },
  currency: { type: String, required: true, immutable: true },
  verifiedAt: { type: Date, required: true },
  notificationScheduledAt: Date,
}, { timestamps: true, versionKey: false });

module.exports = mongoose.model("EcomPaymentClaim", schema);

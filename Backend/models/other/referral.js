const mongoose = require("mongoose");
const schema = new mongoose.Schema({
  referrer: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  invitee: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, unique: true },
  inviteePhone: { type: String, required: true, unique: true, select: false },
  code: { type: String, required: true },
  rules: { type: {
    referrerReward: Number, inviteeReward: Number, minOrderAmount: Number,
    holdDays: Number, attributionWindowDays: Number, expiryDays: Number, terms: String,
  }, required: true, _id: false },
  status: { type: String, enum: ["pending", "holding", "ready", "credited", "rejected", "expired", "needs_review", "reversed"], default: "pending", index: true },
  reason: { type: String, default: "Complete your first eligible paid and delivered order" },
  attributedAt: { type: Date, default: Date.now },
  readyAt: Date,
  expiresAt: { type: Date, required: true },
  order: { type: { id: mongoose.Schema.Types.ObjectId, source: String, orderNumber: String, amount: Number, qualifiedAt: Date }, _id: false },
  approvedAt: Date,
  approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "Admin" },
  closedStatus: { type: String, enum: ["rejected", "expired", "reversed"] },
  closedReason: String,
  audit: { type: [{ _id: false, action: String, admin: mongoose.Schema.Types.ObjectId, reason: String, at: Date }], default: [] },
}, { timestamps: true, versionKey: false });
module.exports = mongoose.model("Referral", schema, "referrals");

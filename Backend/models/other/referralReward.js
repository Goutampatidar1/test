const mongoose = require("mongoose");
const schema = new mongoose.Schema({
  referral: { type: mongoose.Schema.Types.ObjectId, ref: "Referral", required: true, index: true },
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  role: { type: String, enum: ["referrer", "invitee"], required: true },
  amount: { type: Number, required: true, min: 0 },
  status: { type: String, enum: ["pending", "credited", "reversed", "needs_review"], default: "pending" },
  creditedAt: Date,
  reversedAt: Date,
  reason: String,
}, { timestamps: true, versionKey: false });
schema.index({ referral: 1, role: 1 }, { unique: true });
module.exports = mongoose.model("ReferralReward", schema, "referralrewards");

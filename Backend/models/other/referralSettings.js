const mongoose = require("mongoose");
const schema = new mongoose.Schema({
  key: { type: String, default: "global", unique: true },
  enabled: { type: Boolean, default: false },
  referrerReward: { type: Number, default: 0, min: 0 },
  inviteeReward: { type: Number, default: 0, min: 0 },
  minOrderAmount: { type: Number, default: 0, min: 0 },
  holdDays: { type: Number, default: 7, min: 0 },
  attributionWindowDays: { type: Number, default: 7, min: 1 },
  expiryDays: { type: Number, default: 30, min: 1 },
  terms: { type: String, default: "", maxlength: 5000 },
  firstEnabledAt: Date,
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "Admin" },
}, { timestamps: true, optimisticConcurrency: true });
module.exports = mongoose.model("ReferralSettings", schema, "referralsettings");

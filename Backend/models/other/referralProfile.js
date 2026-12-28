const mongoose = require("mongoose");
const schema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, unique: true },
  code: { type: String, required: true, unique: true },
}, { timestamps: true, versionKey: false });
module.exports = mongoose.model("ReferralProfile", schema, "referralprofiles");

const mongoose = require("mongoose");

const schema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  product: { type: mongoose.Schema.Types.ObjectId, ref: "AllIndiaProduct", required: true },
  variantSku: { type: String, default: "", trim: true },
  quantity: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
}, { timestamps: true, versionKey: false });
schema.index({ user: 1, product: 1, variantSku: 1 }, { unique: true });
module.exports = mongoose.model("AllIndiaCart", schema, "allindiacarts");

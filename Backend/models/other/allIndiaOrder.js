const mongoose = require("mongoose");

const schema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  checkoutKey: { type: String, required: true },
  orderNumber: { type: String, required: true, unique: true },
  requestHash: { type: String, required: true },
  customer: { name: String, phone: String },
  shippingAddress: { type: {
    fullName: String, phone: String, houseNoBuilding: String, roadAreaColony: String,
    city: String, state: String, pincode: String,
  }, required: true, _id: false },
  items: { type: [{
    _id: false,
    productId: { type: mongoose.Schema.Types.ObjectId, ref: "AllIndiaProduct", required: true },
    productName: String, variantSku: String, quantity: Number, unitPrice: Number,
    thumbnail: String, taxValue: Number, isDemo: Boolean,
    selectedAttributes: [{ _id: false, title: String, value: String }],
    cartLineId: mongoose.Schema.Types.ObjectId,
    cartVersion: Date,
  }], required: true },
  summary: { subTotal: Number, taxTotal: Number, shippingCharge: Number, grandTotal: Number },
  isTestOrder: { type: Boolean, default: false },
  paymentMethod: { type: String, enum: ["test", "cod", "online"], required: true },
  paymentStatus: { type: String, enum: ["test", "unpaid", "paid"], default: "unpaid" },
  payment: { keyId: String, orderId: String, amount: Number, amountPaise: Number, currency: String, paymentId: String },
  status: { type: String, enum: ["reserving", "awaiting_payment", "placed", "processing", "shipped", "delivered", "cancelling", "cancelled", "failed"], default: "reserving", index: true },
  leaseToken: String,
  leaseVersion: { type: Number, default: 0 },
  leaseUntil: Date,
}, { timestamps: true, versionKey: false });
schema.index({ user: 1, checkoutKey: 1 }, { unique: true });
module.exports = mongoose.model("AllIndiaOrder", schema, "allindiaorders");

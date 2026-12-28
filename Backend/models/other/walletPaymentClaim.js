const mongoose = require("mongoose");

// The intrinsic _id index fences concurrent wallet top-up payment reuse on standalone MongoDB.
const schema = new mongoose.Schema(
  {
    _id: { type: String, required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
    walletTransaction: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "WalletTransaction",
      default: null,
    },
    gatewayOrderId: { type: String, default: "", immutable: true },
    amountPaise: { type: Number, required: true, immutable: true },
    currency: { type: String, required: true, immutable: true },
    verifiedAt: { type: Date, required: true },
  },
  { timestamps: true, versionKey: false }
);

module.exports = mongoose.model("WalletPaymentClaim", schema);

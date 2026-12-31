const express = require("express");
const crypto = require("crypto");
const { AppConfig } = require("../models");
const Order = require("../models/other/order");
const Transaction = require("../models/other/transaction");
const AppError = require("../utils/AppError");
const { asyncHandler } = require("../utils/asyncHandler");

const router = express.Router();

// Mount before express.json(): Razorpay authenticates the exact original bytes.
router.post("/webhook", express.raw({ type: "application/json", limit: "256kb" }), asyncHandler(async (req, res) => {
  const signature = String(req.headers["x-razorpay-signature"] || "");
  if (!Buffer.isBuffer(req.body) || !/^[a-fA-F0-9]{64}$/.test(signature)) {
    throw new AppError("Invalid payment webhook signature", 401);
  }
  const config = await AppConfig.findOne().select("payment_gateways.provider payment_gateways.credentials.webhook_secret").lean();
  const gateway = config?.payment_gateways?.find(row => row.provider === "razorpay");
  const secret = String(gateway?.credentials?.webhook_secret || "").trim();
  if (!secret) throw new AppError("Payment webhook is not configured", 503);
  const expected = crypto.createHmac("sha256", secret).update(req.body).digest();
  if (!crypto.timingSafeEqual(expected, Buffer.from(signature, "hex"))) {
    throw new AppError("Invalid payment webhook signature", 401);
  }
  let event;
  try { event = JSON.parse(req.body.toString("utf8")); }
  catch { throw new AppError("Invalid payment webhook payload", 400); }
  if (!["payment.captured", "order.paid"].includes(event.event)) {
    return res.json({ status: true, message: "Event ignored", data: [] });
  }
  const payment = event.payload?.payment?.entity;
  if (!/^pay_[a-zA-Z0-9]+$/.test(payment?.id || "") || !/^order_[a-zA-Z0-9]+$/.test(payment?.order_id || "")) {
    throw new AppError("Payment webhook references are required", 400);
  }
  const matches = await Transaction.find({ gatewayOrderId: payment.order_id, paymentMethod: "online", type: "payment" }).limit(2).lean();
  // This merchant may also use Razorpay for wallet top-ups and venue bookings.
  if (!matches.length) return res.json({ status: true, message: "No ecommerce checkout for this event", data: [] });
  if (matches.length !== 1) throw new AppError("Payment session requires support review", 409);
  const transaction = matches[0];
  const order = await Order.findOne({ _id: transaction.order, user: transaction.user }).lean();
  if (!order) throw new AppError("Payment order requires support review", 409);
  if (["cancelled", "refunded", "delivered"].includes(order.orderStatus) || ["refunded", "partially_refunded"].includes(order.paymentStatus)) {
    return res.json({ status: true, message: "Terminal order event ignored", data: [] });
  }
  try {
    // Signature alone never marks an order paid. Re-fetch capture/amount/currency,
    // enforce the existing replay claims, then persist Paid + the delivery OTP.
    await require("../utils/ecomCheckout").confirmEcomOrderPayment(order.user, order._id, {
      razorpay_order_id: payment.order_id, razorpay_payment_id: payment.id,
    }, { paymentVerificationTimeoutMs: 5000 });
  } catch {
    // Do not acknowledge incomplete processing as success: provider delivery can retry.
    throw new AppError("Payment confirmation incomplete; retry this event", 503, "PAYMENT_CONFIRMATION_RETRY");
  }
  return res.json({ status: true, message: "Payment confirmed and delivery OTP generated", data: [{ processed: true }] });
}));

module.exports = router;

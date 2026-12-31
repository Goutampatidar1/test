const Transaction = require("../models/other/transaction");
const { getDeliveryOtpForOrder } = require("./deliveryOrderOtp");

// Avoid parallel gateway checks on one order and repeated refreshes during an outage.
const checks = new Map();
const RETRY_MS = 15000;

/** Called only after the order detail route has established customer/admin access. */
async function reconcileEcomPayment(order) {
  if (!order?._id || order.paymentMethod !== "online" ||
      !["pending", "failed", "paid"].includes(order.paymentStatus) ||
      ["cancelled", "refunded", "delivered"].includes(order.orderStatus)) return false;
  const key = String(order._id);
  const prior = checks.get(key);
  if (prior && prior.until > Date.now()) return prior.promise;
  if (checks.size >= 500) {
    for (const [id, check] of checks) if (check.until <= Date.now()) checks.delete(id);
    if (checks.size >= 500) return false;
  }
  const promise = (async () => {
    try {
      if (order.paymentStatus === "paid" && await getDeliveryOtpForOrder(order._id)) return false;
      const userId = order.user?._id || order.user;
      if (!userId) return false;
      const transaction = await Transaction.findOne({ order: order._id, user: userId, type: "payment", paymentMethod: "online" }).lean();
      if (!transaction?.gatewayOrderId || !["initiated", "pending", "success"].includes(transaction.status) ||
          transaction.currency !== "INR" || Math.round(Number(transaction.amount) * 100) !== Math.round(Number(order.grandTotal) * 100)) return false;
      const { findCapturedEcomPayment } = require("./razorpay");
      const paymentId = transaction.gatewayPaymentId || await findCapturedEcomPayment(transaction.gatewayOrderId, order.grandTotal);
      if (!paymentId) return false;
      // Existing confirmation rechecks captured status, ownership, amount and shared replay claims.
      await require("./ecomCheckout").confirmEcomOrderPayment(userId, order._id, {
        razorpay_order_id: transaction.gatewayOrderId, razorpay_payment_id: paymentId,
      }, { paymentVerificationTimeoutMs: 5000 });
      return true;
    } catch {
      // An unreadable/uncaptured/unmatched payment must never become paid or gain an OTP.
      // Keep order details usable; a later refresh or normal confirmation can retry.
      return false;
    }
  })();
  checks.set(key, { until: Date.now() + RETRY_MS, promise });
  return promise;
}

module.exports = { reconcileEcomPayment };

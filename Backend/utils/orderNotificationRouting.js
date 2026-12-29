const mongoose = require("mongoose");

function orderNotificationRouting({ type, order, metadata = {} }) {
  const orderType = { ecom_order_placed: "order_placed", ecom_order_status_updated: "order_status", order_placed: "order_placed", order_status: "order_status" }[type];
  if (!orderType) return null;
  const value = order?._id ?? order ?? metadata.orderId ?? metadata.referenceId;
  const orderId = value && mongoose.isValidObjectId(value) ? String(value) : "";
  return { type: orderType, legacyType: type, orderId: orderId || null, referenceId: orderId || null,
    ...(orderId ? { linkPath: `/orders/${orderId}`, screen: "order_details" } : {}) };
}

module.exports = { orderNotificationRouting };

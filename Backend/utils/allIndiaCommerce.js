const crypto = require("node:crypto");
const Product = require("../models/other/allIndiaProduct");
require("../models/other/attributeTitle");
require("../models/other/attributeValue");
const Cart = require("../models/other/allIndiaCart");
const Order = require("../models/other/allIndiaOrder");
const ShippingAddress = require("../models/other/shippingAddress");
const AppError = require("./AppError");
const { assertObjectId } = require("./assertObjectId");
const { resolveCartVariant } = require("./cart");
const { toAbsoluteUploadUrl } = require("./mediaUrl");
const settings = require("./appCommerceSettings");
const razorpay = require("./razorpay");

function money(number) {
  const paise = Math.round(Number(number) * 100);
  if (!Number.isSafeInteger(paise) || paise < 0) throw new AppError("A cart amount is outside the supported monetary range", 400);
  return paise / 100;
}
const LEASE_MS = 60000;

async function gatewayDeadline(operation) {
  let timer;
  try {
    return await Promise.race([operation, new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(new AppError("Payment gateway timed out. Retry checkout with a new checkoutKey", 504)), 25000);
    })]);
  } finally {
    clearTimeout(timer);
  }
}

function quantity(value) {
  const result = Number(value);
  if (!Number.isSafeInteger(result) || result < 1) throw new AppError("Quantity must be a positive whole number", 400);
  return result;
}

function validateAddress(value = {}) {
  const address = {};
  for (const field of ["fullName", "phone", "houseNoBuilding", "roadAreaColony", "city", "state", "pincode"]) {
    const text = String(value[field] || "").trim();
    if (!text || text.length > 200) throw new AppError(`A valid ${field} is required`, 400);
    address[field] = text;
  }
  address.phone = address.phone.replace(/^\+91[ -]?/, "").replace(/[ -]/g, "");
  if (!/^[6-9]\d{9}$/.test(address.phone)) throw new AppError("A valid Indian mobile number is required", 400);
  if (!/^[1-9]\d{5}$/.test(address.pincode)) throw new AppError("A valid six-digit Indian pincode is required", 400);
  return address;
}

async function resolveAddress(userId, body) {
  if (!body.addressId) return validateAddress(body.shippingAddress);
  assertObjectId(body.addressId, "Invalid address id");
  const row = await ShippingAddress.findOne({ _id: body.addressId, user: userId, status: "active" }).lean();
  if (!row) throw new AppError("Shipping address not found", 404);
  return validateAddress({
    fullName: row.fullName, phone: row.phone,
    houseNoBuilding: [row.houseNo, row.buildingName].filter(Boolean).join(", "),
    roadAreaColony: [row.roadName, row.areaColony, row.landmark].filter(Boolean).join(", "),
    city: row.city, state: row.state, pincode: row.pincode,
  });
}

async function availableMethods(isTestOrder) {
  if (isTestOrder) return ["test"];
  const methods = await settings.getPaymentMethodsConfig();
  return ["cod", "online"].filter((method) => settings.isPaymentMethodEnabled(methods, method));
}

async function getCart(userId, baseUrl) {
  const entries = await Cart.find({ user: userId }).sort({ createdAt: 1 }).lean();
  const products = await Product.find({ _id: { $in: entries.map((entry) => entry.product) } })
    .populate("combinations.attributes.attributeTitle", "title")
    .populate("combinations.attributes.attributeValue", "value colorCode").lean();
  const map = new Map(products.map((product) => [String(product._id), product]));
  const lines = entries.map((entry) => {
    const product = map.get(String(entry.product));
    let variant;
    try { if (product) variant = resolveCartVariant(product, { variantSku: entry.variantSku }); } catch { /* Unavailable line remains removable. */ }
    const available = Boolean(product && variant && product.status === "active" && product.adminApproved &&
      variant.stock >= entry.quantity && entry.quantity >= Number(product.moq || 1));
    const unitPrice = money(variant?.unitPrice || 0);
    const taxValue = product?.taxType === "exclusive" ? money(unitPrice * Number(product.taxValue || 0) / 100) : 0;
    return {
      productId: String(entry.product), productName: product?.name || "Unavailable product",
      variantSku: entry.variantSku, quantity: entry.quantity, unitPrice,
      thumbnail: toAbsoluteUploadUrl(product?.thumbnail || "", baseUrl),
      stock: variant?.stock || 0, isDemo: Boolean(product?.isDemo), available,
      taxValue, selectedAttributes: variant?.selectedAttributes || [],
      cartLineId: entry._id, cartVersion: entry.updatedAt,
    };
  });
  const subTotal = money(lines.reduce((total, item) => total + item.quantity * item.unitPrice, 0));
  const taxTotal = money(lines.reduce((total, item) => total + item.quantity * item.taxValue, 0));
  const shippingCharge = lines.length ? money(await settings.getConfiguredShippingCharge()) : 0;
  const isTestOrder = lines.some((item) => item.isDemo);
  return {
    lines,
    summary: { subTotal, taxTotal, shippingCharge, grandTotal: money(subTotal + taxTotal + shippingCharge),
      isTestOrder, isTest: isTestOrder, paymentMethods: await availableMethods(isTestOrder) },
  };
}

async function setCartLine(userId, productId, body) {
  assertObjectId(productId, "Invalid product id");
  const qty = quantity(body.quantity ?? 1);
  const product = await Product.findOne({ _id: productId, status: "active", adminApproved: true }).lean();
  if (!product) throw new AppError("Product is unavailable", 404);
  const variant = resolveCartVariant(product, { variantSku: body.variantSku });
  if (qty < Number(product.moq || 1)) throw new AppError(`Minimum order quantity is ${product.moq}`, 400);
  if (qty > variant.stock) throw new AppError(`Only ${variant.stock} items are in stock`, 400);
  const filter = { user: userId, product: productId, variantSku: variant.variantSku || "" };
  try {
    await Cart.updateOne(filter, { $set: { quantity: qty } }, { upsert: true, runValidators: true });
  } catch (error) {
    if (error.code !== 11000) throw error;
    await Cart.updateOne(filter, { $set: { quantity: qty } }, { runValidators: true });
  }
}

function marker(order, index, operation = "reserve") {
  return `${order._id}:${index}:${operation}`;
}

function stockPath(line) {
  return line.variantSku ? "combinations.$[variant].stock" : "stock";
}

function variantUpdateOptions(line, filters = []) {
  const arrayFilters = [...filters];
  if (line.variantSku) arrayFilters.push({ "variant.sku": line.variantSku });
  return arrayFilters.length ? { arrayFilters } : {};
}

async function reserveLine(order, line, index) {
  const ownsLease = await Order.exists({ _id: order._id, status: "reserving", leaseToken: order.leaseToken,
    leaseUntil: { $gt: new Date() } });
  if (!ownsLease) throw new AppError("Checkout reservation lease is no longer active", 409);
  const key = marker(order, index);
  const filter = { _id: line.productId, status: "active", adminApproved: true,
    "inventoryReservations.key": { $ne: key } };
  if (line.variantSku) filter.combinations = { $elemMatch: { sku: line.variantSku, stock: { $gte: line.quantity }, status: { $ne: "inactive" } } };
  else filter.stock = { $gte: line.quantity };
  const result = await Product.updateOne(filter, {
    $inc: { [stockPath(line)]: -line.quantity },
    $push: { inventoryReservations: { key, quantity: line.quantity, variantSku: line.variantSku,
      leaseVersion: order.leaseVersion || 0, state: "held" } },
  }, variantUpdateOptions(line));
  if (result.modifiedCount) return;
  // Transfer an interrupted reservation to the newer lease without moving stock.
  const held = await Product.updateOne({ _id: line.productId, inventoryReservations: { $elemMatch: {
    key, state: "held", leaseVersion: { $lte: order.leaseVersion || 0 },
  } } }, { $set: { "inventoryReservations.$.leaseVersion": order.leaseVersion || 0 } });
  if (!held.matchedCount) throw new AppError(`${line.productName} no longer has sufficient stock`, 409);
}

async function rollbackLine(order, line, index) {
  const key = marker(order, index);
  const receipt = { key, state: "held", leaseVersion: { $lte: order.leaseVersion || 0 } };
  const filter = { _id: line.productId, inventoryReservations: { $elemMatch: receipt } };
  if (line.variantSku) filter["combinations.sku"] = line.variantSku;
  await Product.updateOne(filter, {
    $inc: { [stockPath(line)]: line.quantity },
    $set: { "inventoryReservations.$[receipt].state": "released" },
  }, variantUpdateOptions(line, [{ "receipt.key": key, "receipt.state": "held", "receipt.leaseVersion": { $lte: order.leaseVersion || 0 } }]));
}

async function clearCheckedOutLines(order) {
  // A cart update made during checkout is preserved for the next purchase.
  for (const line of order.items) {
    await Cart.deleteOne({ _id: line.cartLineId, user: order.user, quantity: line.quantity, updatedAt: line.cartVersion });
  }
}

async function finishCommittedOrder(order) {
  // Committed movement receipts remain in the same atomic stock document.
  // They fence a paused worker after another worker has completed this order.
  await clearCheckedOutLines(order);
}

function allowedStatuses(order) {
  if (order.status === "cancelling") return ["cancelled"];
  if (order.paymentMethod === "online" && order.paymentStatus !== "paid") return [];
  const transitions = { placed: ["processing"], processing: ["shipped"], shipped: ["delivered"] };
  const statuses = [...(transitions[order.status] || [])];
  if ((order.isTestOrder || order.paymentMethod === "cod") && ["placed", "processing"].includes(order.status)) statuses.push("cancelled");
  return statuses;
}

function presentOrder(order, baseUrl) {
  const row = typeof order.toObject === "function" ? order.toObject() : order;
  return {
    _id: String(row._id), orderId: String(row._id), orderNumber: row.orderNumber,
    customer: row.customer, shippingAddress: row.shippingAddress, summary: row.summary,
    status: row.status, paymentMethod: row.paymentMethod, paymentStatus: row.paymentStatus,
    isTestOrder: row.isTestOrder, createdAt: row.createdAt, updatedAt: row.updatedAt,
    allowedStatuses: allowedStatuses(row),
    requiresPayment: row.status === "awaiting_payment" && row.paymentStatus !== "paid",
    payment: row.payment?.orderId ? {
      keyId: row.payment.keyId, orderId: row.payment.orderId, amount: row.payment.amount,
      amountPaise: row.payment.amountPaise, currency: row.payment.currency,
    } : undefined,
    items: row.items.map((item) => ({
      productId: String(item.productId), productName: item.productName, variantSku: item.variantSku,
      quantity: item.quantity, unitPrice: item.unitPrice, taxValue: item.taxValue,
      thumbnail: toAbsoluteUploadUrl(item.thumbnail, baseUrl), isDemo: item.isDemo,
      selectedAttributes: item.selectedAttributes,
    })),
  };
}

async function checkout(user, body, baseUrl) {
  const checkoutKey = String(body.checkoutKey || "");
  if (!/^[a-zA-Z0-9_-]{12,100}$/.test(checkoutKey)) throw new AppError("A unique checkoutKey of 12–100 characters is required", 400);
  const paymentMethod = String(body.paymentMethod || "");
  if (!["test", "cod", "online"].includes(paymentMethod)) throw new AppError("Choose test, cod or online payment", 400);
  const shippingAddress = await resolveAddress(user._id, body);
  const requestHash = crypto.createHash("sha256").update(JSON.stringify({ paymentMethod, shippingAddress })).digest("hex");
  let order = await Order.findOne({ user: user._id, checkoutKey });
  if (!order) {
    const cart = await getCart(user._id, baseUrl);
    if (!cart.lines.length) throw new AppError("Your All India cart is empty", 400);
    if (cart.lines.some((line) => !line.available)) throw new AppError("Update unavailable items in your cart before checkout", 409);
    if (cart.summary.isTestOrder && cart.lines.some((line) => !line.isDemo)) {
      throw new AppError("Place demonstration products in a separate test order", 400);
    }
    if (!cart.summary.paymentMethods.includes(paymentMethod)) {
      throw new AppError(cart.summary.isTestOrder ? "Demonstration products require test payment. No money will be charged." : "This payment method is unavailable", 400);
    }
    const id = new Product.base.Types.ObjectId();
    try {
      order = await Order.create({
        _id: id, user: user._id, checkoutKey, requestHash,
        orderNumber: `AI-${id.toString().toUpperCase()}`,
        customer: { name: user.name, phone: user.phone }, shippingAddress,
        items: cart.lines, summary: cart.summary, isTestOrder: cart.summary.isTestOrder,
        paymentMethod, paymentStatus: paymentMethod === "test" ? "test" : "unpaid",
      });
    } catch (error) {
      if (error.code !== 11000) throw error;
      order = await Order.findOne({ user: user._id, checkoutKey });
      if (!order) throw error;
    }
  }
  if (order.requestHash !== requestHash) throw new AppError("This checkoutKey belongs to a different checkout request", 409);
  if (["placed", "processing", "shipped", "delivered", "awaiting_payment"].includes(order.status)) {
    await finishCommittedOrder(order);
    return presentOrder(order, baseUrl);
  }
  if (order.status !== "reserving") throw new AppError("This checkout attempt has ended. Use a new checkoutKey to try again", 409);
  const leaseToken = crypto.randomUUID();
  order = await Order.findOneAndUpdate({ _id: order._id, status: "reserving", $or: [
    { leaseUntil: { $exists: false } }, { leaseUntil: { $lt: new Date() } },
  ] }, { $set: { leaseToken, leaseUntil: new Date(Date.now() + LEASE_MS) }, $inc: { leaseVersion: 1 } }, { new: true });
  if (!order) throw new AppError("This checkout is being processed. Retry with the same checkoutKey", 409);
  try {
    for (let index = 0; index < order.items.length; index++) await reserveLine(order, order.items[index], index);
    let payment;
    if (paymentMethod === "online") {
      payment = await gatewayDeadline(razorpay.createRazorpayOrder({ amountRupees: order.summary.grandTotal,
        receipt: order.orderNumber, notes: { allIndiaOrderId: String(order._id) } }));
    }
    const committed = await Order.findOneAndUpdate({ _id: order._id, status: "reserving", leaseToken }, {
      $set: { status: paymentMethod === "online" ? "awaiting_payment" : "placed", ...(payment ? { payment } : {}) },
      $unset: { leaseToken: 1, leaseUntil: 1 },
    }, { new: true });
    if (!committed) throw new AppError("Checkout state changed. Retry with the same checkoutKey", 409);
    order = committed;
  } catch (error) {
    // Only the worker that still owns this draft can roll back its inventory.
    const ownsDraft = await Order.exists({ _id: order._id, status: "reserving", leaseToken });
    if (ownsDraft) {
      for (let index = 0; index < order.items.length; index++) await rollbackLine(order, order.items[index], index);
      await Order.updateOne({ _id: order._id, status: "reserving", leaseToken }, {
        $set: { status: "failed" }, $unset: { leaseToken: 1, leaseUntil: 1 },
      });
    }
    throw error;
  }
  await finishCommittedOrder(order);
  return presentOrder(order, baseUrl);
}

async function confirmPayment(userId, orderId, body, baseUrl) {
  assertObjectId(orderId, "Invalid order id");
  const order = await Order.findOne({ _id: orderId, user: userId });
  if (!order) throw new AppError("Order not found", 404);
  if (order.paymentMethod !== "online" || order.isTestOrder) throw new AppError("This order does not require online payment", 400);
  if (order.paymentStatus === "paid") return presentOrder(order, baseUrl);
  if (order.status !== "awaiting_payment") throw new AppError("This order is not awaiting payment", 409);
  const gatewayOrderId = String(body.razorpay_order_id || "");
  const gatewayPaymentId = String(body.razorpay_payment_id || "");
  if (gatewayOrderId !== order.payment.orderId) throw new AppError("Payment order does not match this order", 400);
  await razorpay.verifyRazorpayCheckoutPayment({ razorpayOrderId: gatewayOrderId,
    razorpayPaymentId: gatewayPaymentId, razorpaySignature: body.razorpay_signature });
  const credentials = await razorpay.getRazorpayCredentials();
  const response = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(gatewayPaymentId)}`, {
    headers: { Authorization: "Basic " + Buffer.from(`${credentials.keyId}:${credentials.keySecret}`).toString("base64") },
    signal: AbortSignal.timeout(15000),
  });
  const payment = await response.json().catch(() => ({}));
  if (!response.ok || payment.status !== "captured" || payment.order_id !== gatewayOrderId ||
      payment.currency !== "INR" || payment.amount !== order.payment.amountPaise) {
    throw new AppError("Payment has not been captured for the expected amount", 400);
  }
  const paid = await Order.findOneAndUpdate({ _id: order._id, user: userId, status: "awaiting_payment", paymentStatus: "unpaid" }, {
    $set: { status: "placed", paymentStatus: "paid", "payment.paymentId": gatewayPaymentId },
  }, { new: true });
  return presentOrder(paid || await Order.findById(order._id), baseUrl);
}

async function updateOrderStatus(orderId, status) {
  assertObjectId(orderId, "Invalid order id");
  let order = await Order.findById(orderId);
  if (!order) throw new AppError("Order not found", 404);
  if (order.status === status) return order;
  if (!allowedStatuses(order).includes(status)) {
    if (order.paymentMethod === "online" && order.paymentStatus !== "paid") throw new AppError("Verify online payment before managing this order", 400);
    throw new AppError("Invalid order status transition", 409);
  }
  if (status !== "cancelled") {
    const changed = await Order.findOneAndUpdate({ _id: order._id, status: order.status }, { $set: { status } }, { new: true });
    if (!changed) throw new AppError("Order status changed. Refresh and try again", 409);
    return changed;
  }
  if (!["placed", "processing", "cancelling"].includes(order.status)) throw new AppError("This order cannot be cancelled", 409);
  const leaseToken = crypto.randomUUID();
  const filter = { _id: order._id, status: order.status };
  if (order.status === "cancelling") filter.$or = [{ leaseUntil: { $lt: new Date() } }, { leaseUntil: { $exists: false } }];
  order = await Order.findOneAndUpdate(filter, { $set: {
    status: "cancelling", leaseToken, leaseUntil: new Date(Date.now() + LEASE_MS),
  } }, { new: true });
  if (!order) throw new AppError("Order cancellation is being processed", 409);
  for (let index = 0; index < order.items.length; index++) {
    const line = order.items[index];
    const key = marker(order, index, "restock");
    const productFilter = { _id: line.productId, "inventoryReservations.key": { $ne: key } };
    if (line.variantSku) productFilter["combinations.sku"] = line.variantSku;
    const result = await Product.updateOne(productFilter, {
      $inc: { [stockPath(line)]: line.quantity },
      $push: { inventoryReservations: { key, quantity: line.quantity, variantSku: line.variantSku } },
    }, variantUpdateOptions(line));
    if (!result.matchedCount && !await Product.exists({ _id: line.productId, "inventoryReservations.key": key })) {
      throw new AppError("The original inventory record is unavailable for cancellation", 409);
    }
  }
  order = await Order.findOneAndUpdate({ _id: order._id, status: "cancelling", leaseToken }, {
    $set: { status: "cancelled" }, $unset: { leaseToken: 1, leaseUntil: 1 },
  }, { new: true });
  if (!order) throw new AppError("Cancellation state changed. Refresh and try again", 409);
  // Restock receipts similarly prevent a paused cancellation worker crediting twice.
  return order;
}

module.exports = { quantity, validateAddress, getCart, setCartLine, checkout, confirmPayment,
  presentOrder, updateOrderStatus, reserveLine, rollbackLine, allowedStatuses };

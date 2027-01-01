const Order = require("../models/other/order");
const { snapshotVendorCommissionPercent } = require("./orderCommission");
const Product = require("../models/other/product");
const Cart = require("../models/other/cart");
const Transaction = require("../models/other/transaction");
const PaymentClaim = require("../models/other/ecomPaymentClaim");
const WalletPaymentClaim = require("../models/other/walletPaymentClaim");
const WalletTransaction = require("../models/other/walletTransaction");
const Vendor = require("../models/entity/vendor");
const AppError = require("./AppError");
const { getUserShippingAddress, toShippingAddressItem } = require("./shippingAddress");
const { getOrCreateCart, refreshCartTotals, validateCartForCheckout } = require("./cart");
const { formatInrAmount } = require("./publicProductList");
const { roundMoney } = require("./ecomMoney");
const { resolveInvoiceUrls } = require("./ecomInvoiceUrls");
const { createEcomTransactionForOrder } = require("./ecomTransaction");
const { buildVendorFulfillmentsFromItems } = require("./ecomVendorFulfillment");
const { assertTotalAmount } = require("./venueBooking");
const {
  getPaymentMethodsConfig,
  isPaymentMethodEnabled,
} = require("./appCommerceSettings");
const {
  getUserWalletBalance,
  debitUserWallet,
  creditUserWallet,
  createWalletPaymentForOrder,
} = require("./userWallet");
const { queueOrderPlacedNotification } = require("./ecomOrderNotifications");
const {
  createDeliveryOtpForOrder,
  toUserDeliveryOtpPayload,
  cancelDeliveryOtpForOrder,
} = require("./deliveryOrderOtp");
const {
  createRazorpayOrder,
  verifyCapturedEcomPayment,
} = require("./razorpay");
const {
  readGatewayPaymentId,
  isVenuePaymentConfirmed,
} = require("./venueTransaction");
const { allocateUniqueRef } = require("./simpleRefNumber");

const PAYMENT_METHOD_LABELS = {
  cod: "Cash On Delivery",
  online: "Online Payment",
  wallet: "Wallet",
};

async function generateEcomOrderNumber() {
  return allocateUniqueRef(Order, "orderNumber", "ORD");
}

function normalizePaymentMethod(value) {
  const method = String(value || "cod").trim().toLowerCase();
  if (!["cod", "online", "wallet"].includes(method)) {
    throw new AppError("Invalid paymentMethod. Use cod, online, or wallet", 400);
  }
  return method;
}

function readRazorpayOrderId(body = {}) {
  return String(
    body.gatewayOrderId ??
      body.gateway_order_id ??
      body.razorpay_order_id ??
      body.razorpayOrderId ??
      ""
  ).trim();
}

function readRazorpaySignature(body = {}) {
  return String(body.razorpay_signature ?? body.razorpaySignature ?? body.signature ?? "").trim();
}

async function assertPaymentMethodAllowed(paymentMethod) {
  const methods = await getPaymentMethodsConfig();
  if (!isPaymentMethodEnabled(methods, paymentMethod)) {
    if (paymentMethod === "online") {
      throw new AppError(
        "Online payment is currently unavailable. Enable Online in Admin → App Settings → Payment methods.",
        400
      );
    }
    if (paymentMethod === "wallet") {
      throw new AppError("Wallet payment is currently unavailable", 400);
    }
    throw new AppError("Cash On Delivery is currently unavailable", 400);
  }
}

function withOnlinePaymentFields(payload, razorpayOrder, { requiresPayment }) {
  if (!razorpayOrder) {
    return {
      ...payload,
      requiresPayment: Boolean(requiresPayment),
    };
  }

  return {
    ...payload,
    requiresPayment: Boolean(requiresPayment),
    keyId: razorpayOrder.keyId,
    razorpayOrderId: razorpayOrder.orderId,
    razorpay: {
      keyId: razorpayOrder.keyId,
      orderId: razorpayOrder.orderId,
      amount: razorpayOrder.amount,
      amountPaise: razorpayOrder.amountPaise,
      currency: razorpayOrder.currency,
      receipt: razorpayOrder.receipt,
      status: razorpayOrder.status,
    },
  };
}

async function decrementProductStock(line) {
  if (line.variantSku) {
    const result = await Product.updateOne(
      {
        _id: line.product,
        combinations: {
          $elemMatch: { sku: line.variantSku, stock: { $gte: line.quantity } },
        },
      },
      { $inc: { "combinations.$[combo].stock": -line.quantity } },
      {
        arrayFilters: [{ "combo.sku": line.variantSku }],
      }
    );

    if (result.modifiedCount !== 1) {
      throw new AppError(`Insufficient stock for ${line.name}`, 400);
    }
    return;
  }

  const result = await Product.updateOne(
    { _id: line.product, stock: { $gte: line.quantity } },
    { $inc: { stock: -line.quantity } }
  );

  if (result.modifiedCount !== 1) {
    throw new AppError(`Insufficient stock for ${line.name}`, 400);
  }
}

async function restoreProductStock(line) {
  if (line.variantSku) {
    await Product.updateOne(
      { _id: line.product, "combinations.sku": line.variantSku },
      { $inc: { "combinations.$[combo].stock": line.quantity } },
      { arrayFilters: [{ "combo.sku": line.variantSku }] }
    );
    return;
  }

  await Product.updateOne({ _id: line.product }, { $inc: { stock: line.quantity } });
}

async function restoreDecrementedStock(lines) {
  for (const line of lines) {
    try {
      await restoreProductStock(line);
    } catch {
      // best-effort rollback for local/dev without replica-set transactions
    }
  }
}

function buildOrderItems(lines) {
  return lines.map((line) => ({
    product: line.product,
    name: line.name,
    sku: line.sku,
    variantSku: line.variantSku || "",
    quantity: line.quantity,
    unitPrice: line.unitPrice,
    discountValue: line.discountValue,
    taxValue: line.taxValue,
    taxType: line.taxType,
    taxPercent: line.taxPercent,
    totalPrice: line.totalPrice,
    ...(line.vendor ? { vendor: line.vendor } : {}),
  }));
}

async function buildAddressSnapshot(addressRow) {
  const address = await toShippingAddressItem(addressRow);
  return {
    addressId: address._id,
    ...address,
  };
}

function normalizeLocationToken(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function locationTokensMatch(a, b) {
  const left = normalizeLocationToken(a);
  const right = normalizeLocationToken(b);
  return Boolean(left && right && left === right);
}

/**
 * Local delivery only: every cart vendor must share the buyer's city AND tehsil (subDistrict).
 * Admin-owned lines (no vendor) are skipped.
 */
async function assertVendorsDeliverableToAddress(checkoutLines, addressSnapshot) {
  const vendorIds = [
    ...new Set(
      (checkoutLines || [])
        .map((line) => (line?.vendor ? String(line.vendor) : ""))
        .filter(Boolean)
    ),
  ];
  if (!vendorIds.length) return;

  const deliveryCity = normalizeLocationToken(addressSnapshot?.city);
  const deliveryTehsil = normalizeLocationToken(
    addressSnapshot?.subDistrict ?? addressSnapshot?.subDistrictName
  );

  if (!deliveryCity || !deliveryTehsil) {
    throw new AppError(
      "Order not deliverable. Delivery address must include city and tehsil.",
      400
    );
  }

  const vendors = await Vendor.find({ _id: { $in: vendorIds } })
    .select("businessName name city subDistrict")
    .lean();

  if (vendors.length !== vendorIds.length) {
    throw new AppError("One or more vendors in the cart were not found", 400);
  }

  const mismatched = vendors.filter(
    (vendor) =>
      !locationTokensMatch(vendor.city, deliveryCity) ||
      !locationTokensMatch(vendor.subDistrict, deliveryTehsil)
  );

  if (!mismatched.length) return;

  const names = mismatched
    .map((vendor) => String(vendor.businessName || vendor.name || "Vendor").trim())
    .filter(Boolean)
    .slice(0, 3);
  const who = names.length ? ` (${names.join(", ")}${mismatched.length > 3 ? ", …" : ""})` : "";

  const error = new AppError(
    `Order not deliverable${who}. Vendor city and tehsil must match the delivery address.`,
    400, "ORDER_NOT_DELIVERABLE"
  );
  error.vendorId = String(mismatched[0]._id);
  throw error;
}

async function validateOrderDelivery(userId, addressId) {
  const address = await buildAddressSnapshot(await getUserShippingAddress(userId, addressId));
  if (!address.ecomAvailable) throw new AppError(address.ecomUnavailableReason || "E-commerce is not available for this delivery address.", 400, "ORDER_NOT_DELIVERABLE");
  const cart = await Cart.findOne({ user: userId }).lean();
  if (!cart?.items?.length) throw new AppError("Cart is empty", 400, "CART_EMPTY");
  const lines = await validateCartForCheckout(cart);
  await assertVendorsDeliverableToAddress(lines, address);
  return { status: true, deliverable: true };
}

function buildCustomerSnapshot(userDoc, addressSnapshot) {
  const user = userDoc && typeof userDoc.toObject === "function" ? userDoc.toObject() : userDoc;

  return {
    userId: user?._id ?? null,
    name: user?.name || addressSnapshot?.fullName || "",
    phone: user?.phone || addressSnapshot?.phone || addressSnapshot?.mobileNumber || "",
    email: user?.email || "",
  };
}

function toCheckoutOrderPayload(order, addressSnapshot, transaction, customer, extras = {}) {
  const paymentMethod = String(order.paymentMethod || "cod").toLowerCase();
  const invoice = extras.invoice || resolveInvoiceUrls(order, extras.baseUrl || "");

  return {
    orderId: order._id,
    orderNumber: order.orderNumber,
    orderDisplayId: order.orderNumber || "",
    customer,
    placedBy: customer,
    paymentMethod,
    paymentMethodLabel: PAYMENT_METHOD_LABELS[paymentMethod] ?? paymentMethod,
    paymentStatus: order.paymentStatus,
    orderStatus: order.orderStatus,
    address: addressSnapshot,
    invoice,
    invoicePdfUrl: invoice.invoicePdfUrl || "",
    invoiceUrl: invoice.invoiceUrl || "",
    invoiceHtmlUrl: invoice.invoiceHtmlUrl || "",
    items: order.items.map((item) => ({
      productId: item.product,
      productName: item.name,
      sku: item.sku,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      unitPriceLabel: formatInrAmount(item.unitPrice),
      totalPrice: item.totalPrice,
      totalPriceLabel: formatInrAmount(item.totalPrice),
    })),
    subTotal: order.subTotal,
    subTotalLabel: formatInrAmount(order.subTotal),
    discountTotal: order.discountTotal,
    taxTotal: order.taxTotal,
    shippingCost: order.shippingCharge,
    shippingCostLabel: formatInrAmount(order.shippingCharge),
    totalAmount: order.grandTotal,
    totalAmountLabel: formatInrAmount(order.grandTotal),
    summary: {
      itemCount: order.items.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0),
      lineCount: order.items.length,
      subTotal: order.subTotal,
      subTotalLabel: formatInrAmount(order.subTotal),
      discountTotal: order.discountTotal,
      taxTotal: order.taxTotal,
      shippingCost: order.shippingCharge,
      shippingCostLabel: formatInrAmount(order.shippingCharge),
      shippingCharge: order.shippingCharge,
      shippingChargeLabel: formatInrAmount(order.shippingCharge),
      grandTotal: order.grandTotal,
      grandTotalLabel: formatInrAmount(order.grandTotal),
    },
    transaction: transaction
      ? {
          _id: transaction._id,
          transactionId: transaction.transactionId,
          status: transaction.status,
          amount: transaction.amount,
          amountLabel: formatInrAmount(transaction.amount),
          paymentMethod: transaction.paymentMethod,
        }
      : null,
    walletTransaction: extras.walletTransaction
      ? {
          _id: extras.walletTransaction._id,
          transactionId: extras.walletTransaction.transactionId,
          orderId: extras.walletTransaction.order ?? order._id,
          amount: extras.walletTransaction.amount,
          amountLabel: formatInrAmount(extras.walletTransaction.amount),
          type: extras.walletTransaction.type,
          status: extras.walletTransaction.status,
        }
      : null,
    walletBalance:
      extras.walletBalance != null ? extras.walletBalance : undefined,
    walletBalanceLabel:
      extras.walletBalance != null ? formatInrAmount(extras.walletBalance) : undefined,
    placedAt: order.placedAt,
    deliveryOtp: extras.deliveryOtp ?? null,
  };
}

async function prepareCheckout(userId, body = {}, options = {}) {
  const paymentMethod = normalizePaymentMethod(body.paymentMethod);
  await assertPaymentMethodAllowed(paymentMethod);
  if (String(body.couponCode || "").trim()) throw new AppError("Coupons are not supported for this checkout", 400, "COUPON_NOT_SUPPORTED");
  const addressId = body.addressId ?? body.shippingAddressId ?? body._id;
  if (!addressId) {
    throw new AppError("addressId is required", 400);
  }

  const addressRow = await getUserShippingAddress(userId, addressId);
  const addressSnapshot = await buildAddressSnapshot(addressRow);
  if (!addressSnapshot.ecomAvailable) {
    throw new AppError(
      addressSnapshot.ecomUnavailableReason ||
        "E-commerce is not available for this delivery address.",
      400
    );
  }
  const customer = buildCustomerSnapshot(options.user, addressSnapshot);
  const notes = String(body.notes || "").trim();

  const cart = options.readOnly ? await Cart.findOne({ user: userId }).lean() : await getOrCreateCart(userId);
  if (!cart) throw new AppError("Cart is empty", 400, "CART_EMPTY");
  await refreshCartTotals(cart);

  if (!cart.items?.length) {
    throw new AppError("Cart is empty", 400);
  }

  const checkoutLines = await validateCartForCheckout(cart);
  const testSellerId = process.env.ECOM_TEST_SELLER_ID;
  if (testSellerId && checkoutLines.some(line => String(line.vendor ?? "") === testSellerId)) {
    throw new AppError("Test store products can be added to your cart. Choose another seller to place an order.", 400, "TEST_STORE_ORDER_BLOCKED");
  }
  await assertVendorsDeliverableToAddress(checkoutLines, addressSnapshot);
  const orderItems = buildOrderItems(checkoutLines);

  let subTotal = 0;
  let discountTotal = 0;
  let taxTotal = 0;

  for (const line of checkoutLines) {
    subTotal += line.unitPrice * line.quantity;
    discountTotal += line.discountValue * line.quantity;
    taxTotal += line.taxValue * line.quantity;
  }

  subTotal = roundMoney(subTotal);
  discountTotal = roundMoney(discountTotal);
  taxTotal = roundMoney(taxTotal);
  const shippingCharge = roundMoney(cart.shippingCharge);
  const grandTotal = roundMoney(Math.max(0, subTotal + taxTotal + shippingCharge));

  const clientTotal = body.totalAmount ?? body.grandTotal ?? body.amount;
  assertTotalAmount(clientTotal, grandTotal);

  const isWalletPayment = paymentMethod === "wallet";
  const isOnlinePayment = paymentMethod === "online";

  if (isWalletPayment) {
    const walletBalance = await getUserWalletBalance(userId);
    if (walletBalance < grandTotal) {
      throw new AppError(
        `Insufficient wallet balance. Available balance is ${formatInrAmount(walletBalance)}`,
        400
      );
    }
  }

  return { paymentMethod, addressSnapshot, customer, notes, cart, checkoutLines, orderItems,
    subTotal, discountTotal, taxTotal, shippingCharge, grandTotal, isWalletPayment, isOnlinePayment };
}

async function validateCheckoutOrder(userId, body = {}, options = {}) {
  try {
    const checkout = await prepareCheckout(userId, body, { ...options, readOnly: true });
    return { orderAllowed: true, paymentMethod: checkout.paymentMethod, addressId: String(body.addressId || body.shippingAddressId || body._id),
      totals: { subTotal: checkout.subTotal, discountTotal: checkout.discountTotal, taxTotal: checkout.taxTotal,
        shippingCharge: checkout.shippingCharge, grandTotal: checkout.grandTotal },
      requiresCheckoutBeforePayment: true };
  } catch (error) {
    if (error.statusCode && !error.errorCode) error.errorCode = "CHECKOUT_VALIDATION_FAILED";
    throw error;
  }
}

async function placeCheckoutOrder(userId, body = {}, options = {}) {
  const paymentMethod = normalizePaymentMethod(body.paymentMethod);
  await assertPaymentMethodAllowed(paymentMethod);

  // Legacy callback aliases remain usable, but payment adoption requires a stored checkout.
  if (paymentMethod === "online" && isVenuePaymentConfirmed(body)) {
    const gatewayOrderId = readRazorpayOrderId(body);
    const gatewayPaymentId = readGatewayPaymentId(body);
    const lookup = gatewayOrderId ? { gatewayOrderId } : { gatewayPaymentId };
    const transaction = (gatewayOrderId || gatewayPaymentId) && await Transaction.findOne({
      ...lookup, user: userId, type: "payment", paymentMethod: "online",
    }).lean();
    if (!transaction) throw new AppError("Create checkout before confirming its online payment", 400);
    return confirmEcomOrderPayment(userId, transaction.order, body, options);
  }

  const { addressSnapshot, customer, notes, cart, checkoutLines, orderItems,
    subTotal, discountTotal, taxTotal, shippingCharge, grandTotal, isWalletPayment, isOnlinePayment } = await prepareCheckout(userId, body, options);

  const decrementedLines = [];
  let order = null;
  let debitedAmount = 0;
  let razorpayOrder = null;

  try {
    for (const line of checkoutLines) {
      await decrementProductStock(line);
      decrementedLines.push(line);
    }

    const paymentStatus = isWalletPayment ? "paid" : "pending";

    order = await Order.create({
      vendorCommissionPercent: await snapshotVendorCommissionPercent(),
      orderNumber: await generateEcomOrderNumber(),
      user: userId,
      items: orderItems,
      vendorFulfillments: await buildVendorFulfillmentsFromItems(orderItems),
      subTotal,
      discountTotal,
      taxTotal,
      shippingCharge,
      grandTotal,
      paymentMethod,
      paymentStatus,
      orderStatus: "pending",
      notes,
      addressSnapshot,
      placedAt: new Date(),
    });

    let walletBalance = null;
    let walletTransaction = null;

    if (isWalletPayment) {
      walletBalance = await debitUserWallet(userId, grandTotal);
      debitedAmount = grandTotal;
      walletTransaction = await createWalletPaymentForOrder(userId, order, grandTotal);
    }

    if (isOnlinePayment) {
      razorpayOrder = await createRazorpayOrder({
        amountRupees: grandTotal,
        receipt: `ecom_${String(order._id).slice(-10)}_${Date.now().toString().slice(-6)}`,
        notes: {
          orderId: String(order._id),
          orderNumber: order.orderNumber,
          userId: String(userId),
        },
      });
    }

    await Cart.updateOne(
      { user: userId },
      {
        $set: {
          items: [],
          subTotal: 0,
          discountTotal: 0,
          taxTotal: 0,
          shippingCharge: 0,
          grandTotal: 0,
        },
      }
    );

    const gateway =
      isOnlinePayment
        ? String(body.gateway || body.paymentGateway || "razorpay").trim() || "razorpay"
        : "";
    const gatewayOrderId = razorpayOrder?.orderId || "";
    const gatewayPaymentId = "";

    const transaction = await createEcomTransactionForOrder(order, {
      gateway,
      gatewayOrderId,
      gatewayPaymentId,
      providerResponse: body.providerResponse || {},
      remarks: isWalletPayment
        ? `Wallet payment for order ${order.orderNumber}`
        : isOnlinePayment
          ? `Online payment initiated for order ${order.orderNumber}`
          : `COD order ${order.orderNumber}`,
    });

    if (razorpayOrder?.orderId && transaction?._id) {
      await Transaction.updateOne(
        { _id: transaction._id },
        {
          $set: {
            gateway: "razorpay",
            gatewayOrderId: razorpayOrder.orderId,
            status: "initiated",
          },
        }
      );
      transaction.gateway = "razorpay";
      transaction.gatewayOrderId = razorpayOrder.orderId;
      transaction.status = "initiated";
    }

    const deliveryOtpRecord = isOnlinePayment ? null : await createDeliveryOtpForOrder(order._id, userId);
    const deliveryOtp = deliveryOtpRecord ? toUserDeliveryOtpPayload(deliveryOtpRecord, order.toObject()) : null;

    const baseUrl = options.baseUrl || "";
    let invoice = resolveInvoiceUrls(order.toObject(), baseUrl);

    try {
      const { ensureOrderInvoicePdf } = require("./ecomInvoice");
      const invoiceResult = await ensureOrderInvoicePdf(order._id, baseUrl);
      invoice = invoiceResult.invoice;
    } catch {
      // Checkout succeeds even if PDF generation fails; invoice can be generated on demand.
    }

    if (!isOnlinePayment) queueOrderPlacedNotification(order.toObject());

    const payload = toCheckoutOrderPayload(order.toObject(), addressSnapshot, transaction, customer, {
      walletBalance,
      walletTransaction,
      invoice,
      baseUrl,
      deliveryOtp,
    });

    return withOnlinePaymentFields(payload, razorpayOrder, {
      requiresPayment: isOnlinePayment,
    });
  } catch (err) {
    if (isOnlinePayment && order?._id && razorpayOrder?.orderId) {
      // A gateway session may already be used by a client: retain its order and reservation.
      // Recreate a missing transaction so the existing confirmation endpoint can recover it.
      await createEcomTransactionForOrder(order, {
        gateway: "razorpay", gatewayOrderId: razorpayOrder.orderId,
        remarks: `Online payment awaiting confirmation for order ${order.orderNumber}`,
      }).catch(() => {});
      err.errorCode = "CHECKOUT_PAYMENT_SESSION_RETAINED";
      err.statusCode = 503;
      err.message = `Checkout could not finish. Order ${order.orderNumber} and its payment session are retained. Check order history before retrying; do not pay again.`;
      throw err;
    }
    if (debitedAmount > 0) {
      await creditUserWallet(userId, debitedAmount).catch(() => {});
    }
    if (order?._id) {
      await cancelDeliveryOtpForOrder(order._id).catch(() => {});
      await Order.deleteOne({ _id: order._id }).catch(() => {});
    }
    await restoreDecrementedStock(decrementedLines);
    throw err;
  }
}

async function confirmEcomOrderPayment(userId, orderId, body = {}, options = {}) {
  const order = await Order.findOne({ _id: orderId, user: userId });
  if (!order) throw new AppError("Order not found", 404);

  const method = String(order.paymentMethod || "").toLowerCase();
  if (method !== "online") {
    throw new AppError("Only online orders require payment confirmation", 400);
  }

  if (["cancelled", "refunded"].includes(order.orderStatus) || ["refunded", "partially_refunded"].includes(order.paymentStatus)) {
    throw new AppError("This order cannot accept payment confirmation", 409);
  }
  let transaction = await Transaction.findOne({ order: order._id, user: userId, type: "payment" }).lean();
  if (!transaction?.gatewayOrderId || transaction.paymentMethod !== "online") {
    throw new AppError("This order has no stored online payment session. Contact support.", 409);
  }
  if (["cancelled", "refunded", "failed"].includes(transaction.status)) {
    throw new AppError("This payment session cannot be confirmed", 409);
  }
  if (transaction.currency !== "INR" || Math.round(Number(transaction.amount) * 100) !== Math.round(Number(order.grandTotal) * 100)) {
    throw new AppError("Stored payment session does not match this order amount. Contact support.", 409);
  }
  // Older paid records predate the capture marker. Revalidate their proof without
  // changing historical payment state when input or provider verification fails.
  const legacyPaid = order.paymentStatus === "paid" && !transaction.providerResponse?.ecomCaptureVerified;
  const suppliedOrderId = readRazorpayOrderId(body);
  if (suppliedOrderId && suppliedOrderId !== transaction.gatewayOrderId) {
    throw new AppError("Payment order does not match this checkout", 400);
  }
  const razorpayOrderId = transaction.gatewayOrderId;
  const razorpayPaymentId = readGatewayPaymentId(body) || transaction.gatewayPaymentId;
  const razorpaySignature = readRazorpaySignature(body);

  if (!razorpayPaymentId) {
    throw new AppError("razorpay_payment_id is required", 400);
  }

  if (transaction.gatewayPaymentId && transaction.gatewayPaymentId !== razorpayPaymentId) {
    throw new AppError("A different payment is already bound to this order", 409);
  }
  const proof = await verifyCapturedEcomPayment({ razorpayOrderId, razorpayPaymentId, razorpaySignature,
    amountRupees: order.grandTotal, timeoutMs: options.paymentVerificationTimeoutMs ?? 10000 });
  const reused = await Transaction.findOne({ gatewayPaymentId: razorpayPaymentId, type: "payment", order: { $ne: order._id } }).lean();
  if (reused) throw new AppError("This payment belongs to another order", 409);
  // Preserve the fence for wallet rows created before claims shared a namespace.
  const [walletClaim, walletSession] = await Promise.all([
    WalletPaymentClaim.findById(razorpayPaymentId).select("_id").lean(),
    WalletTransaction.findOne({ type: "topup", $or: [
      { gatewayPaymentId: razorpayPaymentId }, { transactionId: razorpayPaymentId },
      { gatewayOrderId: razorpayOrderId }, { transactionId: razorpayOrderId },
    ] }).select("_id").lean(),
  ]);
  if (walletClaim || walletSession) throw new AppError("This payment belongs to a wallet top-up", 409);
  let claim;
  try {
    claim = await PaymentClaim.findOneAndUpdate({ _id: razorpayPaymentId }, { $setOnInsert: {
      purpose: "ecom", order: order._id, user: userId, gatewayOrderId: razorpayOrderId,
      amountPaise: proof.amountPaise, currency: proof.currency, verifiedAt: proof.verifiedAt,
    } }, { upsert: true, new: true }).lean();
  } catch (error) {
    if (error.code !== 11000) throw error;
    claim = await PaymentClaim.findById(razorpayPaymentId).lean();
  }
  if (!claim || (claim.purpose && claim.purpose !== "ecom") || claim.walletTransaction ||
      String(claim.order) !== String(order._id) || String(claim.user) !== String(userId) ||
      claim.gatewayOrderId !== razorpayOrderId || claim.amountPaise !== proof.amountPaise || claim.currency !== "INR") {
    throw new AppError("This payment has already been claimed by another order", 409);
  }
  transaction = await Transaction.findOneAndUpdate({ _id: transaction._id, gatewayOrderId: razorpayOrderId,
    status: { $in: ["initiated", "pending", "success"] },
    gatewayPaymentId: { $in: [null, "", razorpayPaymentId] },
  }, { $set: {
    status: "success", gateway: "razorpay", gatewayPaymentId: razorpayPaymentId,
    providerResponse: { ecomCaptureVerified: true, ...proof }, processedAt: proof.verifiedAt,
    remarks: `Online payment for order ${order.orderNumber}`,
  } }, { new: true }).lean();
  if (!transaction) throw new AppError("Payment state changed. Contact support before retrying.", 409);
  const paidOrder = await Order.findOneAndUpdate({ _id: order._id, user: userId,
    orderStatus: { $nin: ["cancelled", "refunded"] }, paymentStatus: { $in: ["pending", "paid", "failed"] },
  }, { $set: { paymentStatus: "paid" } }, { new: true });
  if (!paidOrder) throw new AppError("Order state changed after capture. Contact support.", 409);
  const deliveryOtpRecord = await createDeliveryOtpForOrder(order._id, userId);
  const notify = await PaymentClaim.updateOne({ _id: razorpayPaymentId, notificationScheduledAt: { $exists: false } },
    { $set: { notificationScheduledAt: new Date() } });
  if (notify.modifiedCount === 1 && !legacyPaid) queueOrderPlacedNotification(paidOrder.toObject());

  const addressSnapshot = order.addressSnapshot || {};
  const customer = buildCustomerSnapshot(options.user, addressSnapshot);
  const payload = toCheckoutOrderPayload(paidOrder.toObject(), addressSnapshot, transaction, customer, {
    baseUrl: options.baseUrl || "",
    invoice: resolveInvoiceUrls(order.toObject(), options.baseUrl || ""),
    deliveryOtp: toUserDeliveryOtpPayload(deliveryOtpRecord, paidOrder.toObject()),
  });
  return withOnlinePaymentFields(payload, null, { requiresPayment: false });
}

module.exports = {
  validateOrderDelivery,
  validateCheckoutOrder,
  placeCheckoutOrder,
  confirmEcomOrderPayment,
  generateEcomOrderNumber,
  PAYMENT_METHOD_LABELS,
  restoreProductStock,
};

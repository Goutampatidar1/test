const crypto = require("crypto");
const { AppConfig } = require("../models");
const AppError = require("./AppError");
const { mergePaymentMethods } = require("./appCommerceSettings");

function isOnlinePaymentActive(config) {
  return mergePaymentMethods(config?.payment_methods).some(
    (row) => row.type === "online" && row.isActive
  );
}

async function getRazorpayCredentials() {
  const config = await AppConfig.findOne().select("payment_methods payment_gateways").lean();
  if (!config || !isOnlinePaymentActive(config)) {
    throw new AppError("Online payment is not enabled. Enable Online + Razorpay in admin settings.", 400);
  }

  const gateways = Array.isArray(config.payment_gateways) ? config.payment_gateways : [];
  const razorpay = gateways.find((row) => row?.provider === "razorpay");
  const keyId = String(razorpay?.credentials?.key_id || "").trim();
  const keySecret = String(razorpay?.credentials?.key_secret || "").trim();

  if (!keyId || !keySecret) {
    throw new AppError("Razorpay Key ID / Key secret is not configured in admin settings.", 400);
  }

  return { keyId, keySecret };
}

function toPaise(amountRupees) {
  const rupees = Number(amountRupees);
  if (!Number.isFinite(rupees) || rupees <= 0) {
    throw new AppError("Invalid payment amount", 400);
  }
  return Math.round(rupees * 100);
}

async function createRazorpayOrder({ amountRupees, receipt, notes = {} }) {
  const { keyId, keySecret } = await getRazorpayCredentials();
  const amount = toPaise(amountRupees);
  const auth = Buffer.from(`${keyId}:${keySecret}`).toString("base64");

  const response = await fetch("https://api.razorpay.com/v1/orders", {
    method: "POST",
    headers: {
      Authorization: `Basic ${auth}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      amount,
      currency: "INR",
      receipt: String(receipt || `rcpt_${Date.now()}`).slice(0, 40),
      notes: notes && typeof notes === "object" ? notes : {},
    }),
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const razorpayMessage =
      payload?.error?.description ||
      payload?.error?.reason ||
      payload?.message ||
      "Failed to create Razorpay order";

    // Razorpay returns "Authentication failed" when Key ID / Key secret are wrong or mismatched.
    if (
      response.status === 401 ||
      /authentication failed/i.test(String(razorpayMessage))
    ) {
      throw new AppError(
        "Razorpay authentication failed. Check Admin → App Settings → Online payment: use a matching Key ID + Key secret pair (both test or both live), with no extra spaces, then save.",
        502
      );
    }

    throw new AppError(razorpayMessage, 502);
  }

  return {
    keyId,
    orderId: payload.id,
    amount: amount / 100,
    amountPaise: amount,
    currency: payload.currency || "INR",
    receipt: payload.receipt || "",
    status: payload.status || "created",
  };
}

function verifyRazorpayPaymentSignature({
  razorpayOrderId,
  razorpayPaymentId,
  razorpaySignature,
  keySecret,
}) {
  const orderId = String(razorpayOrderId || "").trim();
  const paymentId = String(razorpayPaymentId || "").trim();
  const signature = String(razorpaySignature || "").trim();

  if (!orderId || !paymentId || !signature) {
    throw new AppError("Razorpay payment details are required", 400);
  }

  const expected = crypto
    .createHmac("sha256", keySecret)
    .update(`${orderId}|${paymentId}`)
    .digest("hex");

  const expectedBuf = Buffer.from(expected, "utf8");
  const signatureBuf = Buffer.from(signature, "utf8");
  if (
    expectedBuf.length !== signatureBuf.length ||
    !crypto.timingSafeEqual(expectedBuf, signatureBuf)
  ) {
    throw new AppError("Invalid Razorpay payment signature", 400);
  }

  return true;
}

async function verifyRazorpayCheckoutPayment({
  razorpayOrderId,
  razorpayPaymentId,
  razorpaySignature,
}) {
  const { keyId, keySecret } = await getRazorpayCredentials();
  verifyRazorpayPaymentSignature({
    razorpayOrderId,
    razorpayPaymentId,
    razorpaySignature,
    keySecret,
  });
  return { keyId };
}

/** Normal ecommerce confirmation must establish capture and the stored order amount. */
async function verifyCapturedEcomPayment({ razorpayOrderId, razorpayPaymentId, razorpaySignature, amountRupees, timeoutMs = 10000 }) {
  const orderId = String(razorpayOrderId || "").trim();
  const paymentId = String(razorpayPaymentId || "").trim();
  if (!/^order_[a-zA-Z0-9]+$/.test(orderId) || !/^pay_[a-zA-Z0-9]+$/.test(paymentId)) {
    throw new AppError("Valid Razorpay order and payment IDs are required", 400);
  }
  const { keyId, keySecret } = await getRazorpayCredentials();
  if (razorpaySignature) {
    verifyRazorpayPaymentSignature({ razorpayOrderId: orderId, razorpayPaymentId: paymentId, razorpaySignature, keySecret });
  }
  let response;
  let payment;
  try {
    response = await fetch("https://api.razorpay.com/v1/payments/" + encodeURIComponent(paymentId), {
      headers: { Authorization: "Basic " + Buffer.from(`${keyId}:${keySecret}`).toString("base64"), Accept: "application/json" },
      signal: AbortSignal.timeout(timeoutMs),
    });
    payment = await response.json();
  } catch {
    throw new AppError("Payment verification is temporarily unavailable. Retry confirmation for this order.", 502);
  }
  if (!response.ok) throw new AppError("Payment could not be verified with Razorpay", 502);
  const amountPaise = toPaise(amountRupees);
  if (payment.id !== paymentId || payment.order_id !== orderId || payment.currency !== "INR" || payment.amount !== amountPaise) {
    throw new AppError("Payment does not match this order or its amount", 400);
  }
  if (payment.status !== "captured" || payment.captured !== true || Number(payment.amount_refunded || 0) !== 0 || payment.refund_status) {
    throw new AppError("Payment has not been captured or has been refunded", 400);
  }
  return { paymentId, orderId, amountPaise, currency: "INR", status: "captured", verifiedAt: new Date() };
}

// Log only operational metadata; provider payloads can contain personal/payment details.
function logWalletGatewayError(operation, status, code) {
  console.error("[wallet-razorpay]", { operation, status: Number(status) || 0,
    code: /^[A-Z0-9_]{1,64}$/.test(String(code || "")) ? code : "PROVIDER_ERROR" });
}

/** Verify first, then capture authorized wallet payments, including legacy orderless payments. */
async function verifyCapturedWalletPayment({
  razorpayOrderId = "",
  razorpayPaymentId,
  razorpaySignature = "",
  amountRupees,
  beforeCapture = async () => {},
}) {
  const orderId = String(razorpayOrderId || "").trim();
  const paymentId = String(razorpayPaymentId || "").trim();
  if (!/^pay_[a-zA-Z0-9]+$/.test(paymentId)) {
    throw new AppError("Valid Razorpay payment ID is required", 400);
  }
  if (orderId && !/^order_[a-zA-Z0-9]+$/.test(orderId)) {
    throw new AppError("Valid Razorpay order ID is required", 400);
  }
  const { keyId, keySecret } = await getRazorpayCredentials();
  if (razorpaySignature) {
    if (!orderId) {
      throw new AppError("razorpay_order_id is required to verify payment signature", 400);
    }
    verifyRazorpayPaymentSignature({
      razorpayOrderId: orderId,
      razorpayPaymentId: paymentId,
      razorpaySignature,
      keySecret,
    });
  }
  const amountPaise = toPaise(amountRupees);
  const url = "https://api.razorpay.com/v1/payments/" + encodeURIComponent(paymentId);
  const headers = { Authorization: "Basic " + Buffer.from(`${keyId}:${keySecret}`).toString("base64"),
    Accept: "application/json", "Content-Type": "application/json" };
  async function providerRequest(operation, capture = false) {
    try {
      const response = await fetch(url + (capture ? "/capture" : ""), {
        method: capture ? "POST" : "GET", headers, signal: AbortSignal.timeout(10000),
        ...(capture ? { body: JSON.stringify({ amount: amountPaise, currency: "INR" }) } : {}),
      });
      const payload = await response.json();
      if (!response.ok) {
        logWalletGatewayError(operation, response.status, payload?.error?.code);
        throw new AppError("Razorpay wallet payment " + operation + " failed. Retry verification; do not pay again.", 502);
      }
      return payload;
    } catch (error) {
      if (error instanceof AppError) throw error;
      logWalletGatewayError(operation, 0, error?.name === "TimeoutError" ? "TIMEOUT" : "NETWORK_ERROR");
      throw new AppError("Payment verification is temporarily unavailable. Retry wallet verification; do not pay again.", 502);
    }
  }
  function validate(payment) {
    if (payment.id !== paymentId || (orderId && payment.order_id !== orderId) ||
        payment.currency !== "INR" || payment.amount !== amountPaise) {
      throw new AppError("Payment does not match this wallet top-up or its amount", 400);
    }
    if (Number(payment.amount_refunded || 0) !== 0 || payment.refund_status ||
        !["authorized", "captured"].includes(payment.status)) {
      throw new AppError("Payment must be authorized or captured and must not be refunded", 400);
    }
  }
  let payment = await providerRequest("fetch");
  validate(payment);
  // Check stored ownership and cross-flow reuse BEFORE any financial capture.
  await beforeCapture({ paymentId, orderId: String(payment.order_id || ""), amountPaise,
    currency: "INR", notes: payment.notes || {} });
  if (payment.status === "authorized") {
    try { payment = await providerRequest("capture", true); }
    catch (error) {
      // A concurrent request may have captured it, or the capture response was lost.
      // Re-fetch authoritative state; never assume a failed request means capture succeeded.
      const latest = await providerRequest("fetch");
      validate(latest);
      if (latest.status !== "captured" || latest.captured !== true) throw error;
      payment = latest;
    }
    validate(payment);
  }
  if (payment.status !== "captured" || payment.captured !== true) {
    throw new AppError("Payment capture is not complete. Retry wallet verification; do not pay again.", 400);
  }
  return {
    paymentId,
    orderId: String(payment.order_id || orderId || "").trim(),
    amountPaise,
    currency: "INR",
    status: "captured",
    notes: payment.notes && typeof payment.notes === "object" ? payment.notes : {},
    verifiedAt: new Date(),
  };
}

/** Recover a missed client callback using only the gateway order stored by checkout. */
async function findCapturedEcomPayment(razorpayOrderId, amountRupees) {
  const orderId = String(razorpayOrderId || "").trim();
  if (!/^order_[a-zA-Z0-9]+$/.test(orderId)) throw new AppError("Invalid stored Razorpay order", 409);
  const { keyId, keySecret } = await getRazorpayCredentials();
  let response, payload;
  try {
    response = await fetch(`https://api.razorpay.com/v1/orders/${encodeURIComponent(orderId)}/payments`, {
      headers: { Authorization: "Basic " + Buffer.from(`${keyId}:${keySecret}`).toString("base64"), Accept: "application/json" },
      signal: AbortSignal.timeout(5000),
    });
    payload = await response.json();
  } catch {
    throw new AppError("Payment verification is temporarily unavailable", 502);
  }
  if (!response.ok || !Array.isArray(payload.items)) throw new AppError("Payment could not be verified with Razorpay", 502);
  const amount = toPaise(amountRupees);
  const matches = payload.items.filter(payment => /^pay_[a-zA-Z0-9]+$/.test(payment.id || "") &&
    payment.order_id === orderId && payment.currency === "INR" && payment.amount === amount &&
    payment.status === "captured" && payment.captured === true && Number(payment.amount_refunded || 0) === 0 && !payment.refund_status);
  if (matches.length > 1) throw new AppError("Multiple captured payments require support review", 409);
  return matches[0]?.id || null;
}

module.exports = {
  getRazorpayCredentials,
  createRazorpayOrder,
  verifyRazorpayPaymentSignature,
  verifyRazorpayCheckoutPayment,
  verifyCapturedEcomPayment,
  findCapturedEcomPayment,
  verifyCapturedWalletPayment,
  toPaise,
};

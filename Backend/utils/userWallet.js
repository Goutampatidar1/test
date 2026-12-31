const mongoose = require("mongoose");
const User = require("../models/entity/user");
const WalletTransaction = require("../models/other/walletTransaction");
const WalletPaymentClaim = require("../models/other/walletPaymentClaim");
const EcomPaymentClaim = require("../models/other/ecomPaymentClaim");
const Transaction = require("../models/other/transaction");
const AppError = require("./AppError");
const { createEcomRefundTransaction } = require("./ecomTransaction");
const { createRazorpayOrder, verifyCapturedWalletPayment } = require("./razorpay");

function toObjectId(value) {
  return new mongoose.Types.ObjectId(String(value));
}

function normalizeAmount(value) {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0) return 0;
  return Math.round(amount * 100) / 100;
}

async function getUserWalletBalance(userId, session = null) {
  const user = await User.findById(userId, null, session ? { session } : {}).select("walletBalance").lean();
  if (!user) throw new AppError("User not found", 404);
  return normalizeAmount(user.walletBalance);
}

async function creditUserWallet(userId, amount, session = null) {
  const value = normalizeAmount(amount);
  if (value <= 0) {
    return getUserWalletBalance(userId);
  }

  const user = await User.findOneAndUpdate(
    { _id: toObjectId(userId) },
    { $inc: { walletBalance: value } },
    { new: true, ...(session ? { session } : {}) }
  ).select("walletBalance");

  if (!user) throw new AppError("User not found", 404);
  return normalizeAmount(user.walletBalance);
}

async function debitUserWallet(userId, amount) {
  const value = normalizeAmount(amount);
  if (value <= 0) {
    throw new AppError("Invalid wallet debit amount", 400);
  }

  const user = await User.findOneAndUpdate(
    { _id: toObjectId(userId), walletBalance: { $gte: value } },
    { $inc: { walletBalance: -value } },
    { new: true }
  ).select("walletBalance");

  if (!user) {
    const balance = await getUserWalletBalance(userId);
    throw new AppError(
      balance < value
        ? `Insufficient wallet balance. Available balance is ₹${balance.toLocaleString("en-IN")}`
        : "Unable to debit wallet",
      400
    );
  }

  return normalizeAmount(user.walletBalance);
}

function makeWalletOrderTransactionId(orderNumber) {
  const slug = String(orderNumber || "")
    .replace(/^(EO|ORD|BK|VO)-/i, "")
    .trim();
  return `WPO-${slug || String(Date.now()).slice(-8)}`;
}

async function createWalletPaymentForOrder(userId, order, amount) {
  if (!order?._id) throw new AppError("Invalid order for wallet payment", 400);

  const existing = await WalletTransaction.findOne({
    order: order._id,
    type: "payment",
  }).lean();

  if (existing) return existing;

  const value = normalizeAmount(amount ?? order.grandTotal);
  const transactionId = makeWalletOrderTransactionId(order.orderNumber);

  try {
    const walletTxn = await WalletTransaction.create({
      user: toObjectId(userId),
      order: order._id,
      transactionId,
      amount: value,
      type: "payment",
      status: "success",
      currency: "INR",
      remarks: `Wallet payment for order ${order.orderNumber}`,
      processedAt: new Date(),
    });
    return walletTxn.toObject ? walletTxn.toObject() : walletTxn;
  } catch (err) {
    if (err?.code === 11000) {
      const dup = await WalletTransaction.findOne({ order: order._id, type: "payment" }).lean();
      if (dup) return dup;
    }
    throw err;
  }
}

function normalizePaymentMethod(value) {
  return String(value || "").trim().toLowerCase();
}

function isCodPaymentMethod(value) {
  const method = normalizePaymentMethod(value);
  return (
    method === "cod" ||
    method === "cash" ||
    method === "cash_on_delivery" ||
    method === "cashondelivery"
  );
}

function emptyRefundResult(walletBalance = null) {
  return {
    refunded: false,
    alreadyRefunded: false,
    refundAmount: 0,
    walletBalance,
  };
}

/**
 * Wallet refunds only apply when money was actually collected digitally
 * (wallet or online). COD is collected at delivery, so cancelling an unpaid
 * COD order must not credit the user's wallet.
 */
function isDigitallyPaidOrder(order) {
  const paymentStatus = String(order.paymentStatus || "").toLowerCase();
  const paymentMethod = normalizePaymentMethod(order.paymentMethod);

  if (isCodPaymentMethod(paymentMethod)) return false;
  if (paymentStatus !== "paid" && paymentStatus !== "partially_paid") return false;
  return paymentMethod === "wallet" || paymentMethod === "online";
}

async function hasCollectedDigitalPayment(order) {
  if (!isDigitallyPaidOrder(order)) return false;

  const paymentMethod = normalizePaymentMethod(order.paymentMethod);
  if (paymentMethod === "wallet") {
    const debit = await WalletTransaction.findOne({
      order: order._id,
      type: "payment",
      status: "success",
    })
      .select("_id")
      .lean();
    return Boolean(debit);
  }

  const paidTx = await Transaction.findOne({
    order: order._id,
    type: "payment",
    status: "success",
  })
    .select("_id")
    .lean();
  return Boolean(paidTx);
}

async function shouldRefundOrderToWallet(order) {
  const paymentStatus = String(order.paymentStatus || "").toLowerCase();
  if (paymentStatus === "refunded") return false;
  if (isCodPaymentMethod(order.paymentMethod)) return false;
  if (!(await hasCollectedDigitalPayment(order))) return false;

  const existingRefund = await Transaction.findOne({
    order: order._id,
    type: "refund",
    status: "success",
  })
    .select("_id")
    .lean();

  if (existingRefund) return false;

  return normalizeAmount(order.grandTotal) > 0;
}

async function refundEcomOrderToWallet(order, reason = "") {
  if (isCodPaymentMethod(order.paymentMethod) || !(await hasCollectedDigitalPayment(order))) {
    return emptyRefundResult(await getUserWalletBalance(order.user));
  }

  const existingRefund = await Transaction.findOne({
    order: order._id,
    type: "refund",
    status: "success",
  }).lean();

  if (existingRefund) {
    return {
      refunded: false,
      alreadyRefunded: true,
      refundAmount: normalizeAmount(existingRefund.amount),
      walletBalance: await getUserWalletBalance(order.user),
    };
  }

  const refundAmount = normalizeAmount(order.grandTotal);
  if (refundAmount <= 0) {
    return emptyRefundResult(await getUserWalletBalance(order.user));
  }

  const walletBalance = await creditUserWallet(order.user, refundAmount);
  await createEcomRefundTransaction(order, {
    amount: refundAmount,
    reason: reason || `Refund for cancelled order ${order.orderNumber}`,
  });

  return {
    refunded: true,
    alreadyRefunded: false,
    refundAmount,
    walletBalance,
  };
}

function parseWalletTopUpAmount(value) {
  if (value === undefined || value === null || value === "") {
    throw new AppError("amount is required", 400);
  }
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 1) {
    throw new AppError("amount must be at least ₹1", 400);
  }
  return normalizeAmount(amount);
}

function parseWalletTransactionId(value) {
  const transactionId = String(value ?? "").trim();
  if (!transactionId) {
    throw new AppError("transaction_id is required", 400);
  }
  return transactionId;
}

async function createWalletTopUpOrder(userId, amountRaw) {
  const amount = parseWalletTopUpAmount(amountRaw);
  const user = await User.findById(userId).select("_id").lean();
  if (!user) throw new AppError("User not found", 404);

  const receipt = `wt_${String(userId).slice(-8)}_${Date.now().toString(36)}`.slice(0, 40);
  const razorpayOrder = await createRazorpayOrder({
    amountRupees: amount,
    receipt,
    notes: {
      purpose: "wallet_topup",
      userId: String(userId),
    },
  });

  await WalletTransaction.create({
    user: toObjectId(userId),
    transactionId: razorpayOrder.orderId,
    gateway: "razorpay",
    gatewayOrderId: razorpayOrder.orderId,
    type: "topup",
    status: "initiated",
    amount,
    currency: "INR",
    remarks: "Wallet top-up initiated",
  });

  return {
    amount,
    keyId: razorpayOrder.keyId,
    orderId: razorpayOrder.orderId,
    razorpay: razorpayOrder,
  };
}

async function addWalletTopUp(userId, transactionIdOrPayload, amountRaw) {
  const opts =
    transactionIdOrPayload && typeof transactionIdOrPayload === "object"
      ? transactionIdOrPayload
      : { transactionId: transactionIdOrPayload, amount: amountRaw };

  const paymentId = parseWalletTransactionId(
    opts.razorpayPaymentId || opts.transactionId
  );
  const orderId = String(opts.razorpayOrderId || "").trim();
  const signature = String(opts.razorpaySignature || "").trim();
  const hasExplicitAmount =
    opts.amount !== undefined && opts.amount !== null && opts.amount !== "";

  const existingByPayment = await WalletTransaction.findOne({
    $or: [{ transactionId: paymentId }, { gatewayPaymentId: paymentId }],
  }).lean();

  if (existingByPayment) {
    if (existingByPayment.type !== "topup" || String(existingByPayment.user) !== String(userId)) {
      throw new AppError("Invalid transaction_id", 400);
    }
    if (orderId && existingByPayment.gatewayOrderId !== orderId) {
      throw new AppError("Payment order does not match this top-up", 400);
    }
    if (
      hasExplicitAmount &&
      normalizeAmount(existingByPayment.amount) !== parseWalletTopUpAmount(opts.amount)
    ) {
      throw new AppError("amount does not match this transaction_id", 400);
    }
    if (existingByPayment.status === "success") {
      return {
        alreadyCredited: true,
        walletBalance: await getUserWalletBalance(userId),
        transaction: existingByPayment,
      };
    }
    throw new AppError("Transaction cannot be credited", 400);
  }

  let initiatedTx = null;
  if (orderId) {
    initiatedTx = await WalletTransaction.findOne({
      $or: [{ gatewayOrderId: orderId }, { transactionId: orderId }],
      type: "topup",
    }).lean();

    if (initiatedTx) {
      if (String(initiatedTx.user) !== String(userId)) {
        throw new AppError("This top-up order does not belong to your account", 403);
      }
      if (
        hasExplicitAmount &&
        normalizeAmount(initiatedTx.amount) !== parseWalletTopUpAmount(opts.amount)
      ) {
        throw new AppError("amount does not match this top-up order", 400);
      }
      if (initiatedTx.status === "success") {
        if (initiatedTx.gatewayPaymentId && initiatedTx.gatewayPaymentId !== paymentId) {
          throw new AppError("A different payment is already bound to this top-up", 409);
        }
        return {
          alreadyCredited: true,
          walletBalance: await getUserWalletBalance(userId),
          transaction: initiatedTx,
        };
      }
      if (!["initiated", "pending"].includes(initiatedTx.status)) {
        throw new AppError("This top-up session cannot be confirmed", 409);
      }
    }
  }

  const amount = initiatedTx
    ? normalizeAmount(initiatedTx.amount)
    : parseWalletTopUpAmount(opts.amount);

  if (!/^pay_[a-zA-Z0-9]+$/.test(paymentId)) throw new AppError("Valid Razorpay payment ID is required", 400);
  if (orderId && !/^order_[a-zA-Z0-9]+$/.test(orderId)) throw new AppError("Valid Razorpay order ID is required", 400);
  // Fail before a provider capture when this DB cannot commit ledger + balance atomically.
  await require("./walletDatabase").assertWalletTransactionsSupported();
  const proof = await verifyCapturedWalletPayment({
    razorpayOrderId: orderId,
    razorpayPaymentId: paymentId,
    razorpaySignature: signature,
    amountRupees: amount,
    beforeCapture: async (payment) => {
      if (payment.notes?.userId && String(payment.notes.userId) !== String(userId)) {
        throw new AppError("This payment does not belong to your account", 403);
      }
      if (payment.notes?.purpose && payment.notes.purpose !== "wallet_topup") {
        throw new AppError("This payment is not a wallet top-up", 409);
      }
      // Orders-API payments still require the original server-created session.
      // Only legacy payments with NO gateway order may use payment ID + amount alone.
      if (payment.orderId) {
        if (!/^order_[a-zA-Z0-9]+$/.test(payment.orderId) || (orderId && payment.orderId !== orderId)) {
          throw new AppError("Payment order does not match this top-up", 400);
        }
        if (!initiatedTx) initiatedTx = await WalletTransaction.findOne({
          type: "topup", $or: [{ gatewayOrderId: payment.orderId }, { transactionId: payment.orderId }],
        }).lean();
        if (!initiatedTx) throw new AppError("Create a wallet top-up order before confirming payment", 409);
        if (String(initiatedTx.user) !== String(userId)) {
          throw new AppError("This top-up order does not belong to your account", 403);
        }
        if ((initiatedTx.gatewayOrderId || initiatedTx.transactionId) !== payment.orderId ||
            Math.round(Number(initiatedTx.amount) * 100) !== payment.amountPaise ||
            normalizeAmount(initiatedTx.amount) !== amount ||
            (initiatedTx.currency && initiatedTx.currency !== "INR")) {
          throw new AppError("Payment does not match this top-up session or its amount", 400);
        }
        if (!["initiated", "pending"].includes(initiatedTx.status)) {
          // Another request can complete this session while the provider fetch is in flight.
          if (!(initiatedTx.status === "success" && initiatedTx.gatewayPaymentId === paymentId)) {
            throw new AppError("This top-up session cannot be confirmed", 409);
          }
        }
      }
      const usedEcomTx = await Transaction.findOne({ type: "payment", $or: [
        { gatewayPaymentId: paymentId }, ...(payment.orderId ? [{ gatewayOrderId: payment.orderId }] : []),
      ] }).select("_id").lean();
      if (usedEcomTx) throw new AppError("This payment has already been used for an order", 409);
      const legacyClaim = await WalletPaymentClaim.findById(paymentId).lean();
      if (legacyClaim && (!initiatedTx || String(legacyClaim.user) !== String(userId) ||
          String(legacyClaim.walletTransaction) !== String(initiatedTx._id) ||
          legacyClaim.gatewayOrderId !== payment.orderId ||
          legacyClaim.amountPaise !== payment.amountPaise || legacyClaim.currency !== "INR")) {
        throw new AppError("This payment has already been claimed", 409);
      }
      const sharedClaim = await EcomPaymentClaim.findById(paymentId).lean();
      if (sharedClaim && (sharedClaim.purpose !== "wallet_topup" || sharedClaim.order ||
          String(sharedClaim.user) !== String(userId) ||
          (initiatedTx && String(sharedClaim.walletTransaction) !== String(initiatedTx._id)) ||
          (sharedClaim.gatewayOrderId || "") !== payment.orderId ||
          sharedClaim.amountPaise !== payment.amountPaise || sharedClaim.currency !== "INR")) {
        throw new AppError("This payment has already been claimed", 409);
      }
    },
  });

  // Provider requests stay outside the DB transaction. Credit, ledger and shared
  // replay claim commit together, or all roll back. Never use a non-atomic fallback.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await mongoose.connection.transaction(async (session) => {
        let topup = initiatedTx;
        if (!topup) {
          topup = await WalletTransaction.findOneAndUpdate(
            { transactionId: paymentId },
            { $setOnInsert: { user: toObjectId(userId), transactionId: paymentId,
              gateway: "razorpay", gatewayOrderId: "", gatewayPaymentId: paymentId,
              type: "topup", status: "pending", amount, currency: "INR" } },
            { upsert: true, new: true, session, runValidators: true }
          ).lean();
        }
        if (!topup || topup.type !== "topup" || String(topup.user) !== String(userId) ||
            normalizeAmount(topup.amount) !== amount ||
            (topup.gatewayOrderId || "") !== proof.orderId) {
          throw new AppError("This payment has already been claimed", 409);
        }
        if (topup.status === "success") {
          return { alreadyCredited: true, walletBalance: await getUserWalletBalance(userId, session), transaction: topup };
        }
        const claim = await EcomPaymentClaim.findOneAndUpdate(
          { _id: paymentId }, { $setOnInsert: {
            purpose: "wallet_topup", user: toObjectId(userId), walletTransaction: topup._id,
            gatewayOrderId: proof.orderId, amountPaise: proof.amountPaise,
            currency: proof.currency, verifiedAt: proof.verifiedAt,
          } }, { upsert: true, new: true, session }
        ).lean();
        if (!claim || claim.purpose !== "wallet_topup" || claim.order ||
            String(claim.user) !== String(userId) || String(claim.walletTransaction) !== String(topup._id) ||
            claim.amountPaise !== proof.amountPaise || claim.currency !== "INR" ||
            (claim.gatewayOrderId || "") !== proof.orderId) {
          throw new AppError("This payment has already been claimed", 409);
        }
        const walletTxn = await WalletTransaction.findOneAndUpdate(
          { _id: topup._id, user: toObjectId(userId), type: "topup", status: { $in: ["initiated", "pending"] } },
          { $set: { transactionId: paymentId, gateway: "razorpay", gatewayOrderId: proof.orderId,
            gatewayPaymentId: paymentId, status: "success", direction: "credit", source: "razorpay", reference: paymentId,
            providerResponse: { walletCaptureVerified: true, ...proof }, remarks: "Wallet top-up", processedAt: proof.verifiedAt } },
          { new: true, session, runValidators: true }
        ).lean();
        if (!walletTxn) {
          const latest = await WalletTransaction.findById(topup._id, null, { session }).lean();
          if (latest?.status === "success" && latest.gatewayPaymentId === paymentId) {
            return { alreadyCredited: true, walletBalance: await getUserWalletBalance(userId, session), transaction: latest };
          }
          throw new AppError("Wallet top-up state changed. Refresh your wallet.", 409);
        }
        const walletBalance = await creditUserWallet(userId, amount, session);
        return { alreadyCredited: false, walletBalance, transaction: walletTxn };
      }, { readPreference: "primary", readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } });
    } catch (error) {
      // An upsert racing a committed duplicate can raise E11000 instead of a
      // transient transaction label. Retry from a fresh transaction/snapshot.
      if (error?.code === 11000 && attempt < 2) continue;
      throw error;
    }
  }
}

module.exports = {
  getUserWalletBalance,
  creditUserWallet,
  debitUserWallet,
  createWalletPaymentForOrder,
  createWalletTopUpOrder,
  isCodPaymentMethod,
  isDigitallyPaidOrder,
  shouldRefundOrderToWallet,
  refundEcomOrderToWallet,
  addWalletTopUp,
  parseWalletTopUpAmount,
  parseWalletTransactionId,
  makeWalletOrderTransactionId,
};

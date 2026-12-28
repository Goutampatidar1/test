const crypto = require("node:crypto");
const User = require("../models/entity/user");
const Order = require("../models/other/order");
const AllIndiaOrder = require("../models/other/allIndiaOrder");
const Product = require("../models/other/product");
const AllIndiaProduct = require("../models/other/allIndiaProduct");
const Settings = require("../models/other/referralSettings");
const Profile = require("../models/other/referralProfile");
const Referral = require("../models/other/referral");
const Reward = require("../models/other/referralReward");
const wallet = require("./referralWallet");
const AppError = require("./AppError");
const { normalizePhone, phoneLookupValues } = require("./phone");

const DAY = 86400000;
const DEFAULTS = Object.freeze({ enabled: false, referrerReward: 0, inviteeReward: 0, minOrderAmount: 0,
  holdDays: 7, attributionWindowDays: 7, expiryDays: 30, terms: "" });

function publicSettings(settings) {
  return { ...Object.fromEntries(Object.keys(DEFAULTS).map((key) => [key, settings[key] ?? DEFAULTS[key]])),
    currency: "INR", approvalMode: "manual" };
}

function validateSettings(input, current = DEFAULTS) {
  const next = { ...publicSettings(current) };
  for (const key of Object.keys(input)) {
    if (!(key in DEFAULTS)) throw new AppError(`Unknown referral setting ${key}`, 400);
    if (key === "enabled") {
      if (typeof input[key] !== "boolean") throw new AppError("enabled must be a boolean", 400);
    } else if (key === "terms") {
      if (typeof input[key] !== "string" || input[key].length > 5000) throw new AppError("Terms must be at most 5000 characters", 400);
    } else {
      const value = input[key];
      if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || !Number.isSafeInteger(Math.round(value * 100))) {
        throw new AppError(`Invalid ${key}`, 400);
      }
      if (key.endsWith("Days") && (!Number.isInteger(value) || value > 3650 || (key !== "holdDays" && value < 1))) {
        throw new AppError(`Invalid ${key}`, 400);
      }
      if (!key.endsWith("Days") && Math.abs(value * 100 - Math.round(value * 100)) > 0.000001) {
        throw new AppError(`${key} supports at most two decimal places`, 400);
      }
    }
    next[key] = input[key];
  }
  if (next.enabled && next.referrerReward + next.inviteeReward <= 0) {
    throw new AppError("Set at least one positive reward before enabling referrals", 400);
  }
  if (!Number.isSafeInteger(Math.round((next.referrerReward + next.inviteeReward) * 100))) throw new AppError("Combined rewards exceed the supported monetary range", 400);
  return Object.fromEntries(Object.keys(DEFAULTS).map((key) => [key, next[key]]));
}

async function getSettings() {
  return await Settings.findOne({ key: "global" }).lean() || { ...DEFAULTS };
}

async function saveSettings(input, adminId) {
  let row = await Settings.findOne({ key: "global" });
  if (!row) {
    try { row = await Settings.create({ key: "global" }); }
    catch (error) { if (error.code !== 11000) throw error; row = await Settings.findOne({ key: "global" }); }
  }
  const next = validateSettings(input, row);
  Object.assign(row, next, { updatedBy: adminId });
  if (next.enabled && !row.firstEnabledAt) row.firstEnabledAt = new Date();
  try { await row.save(); }
  catch (error) { if (error.name === "VersionError") throw new AppError("Settings changed. Refresh and try again", 409); throw error; }
  return publicSettings(row);
}

function normalizeCode(code) {
  const value = String(code || "").trim().toUpperCase();
  return /^[A-Z0-9]{10}$/.test(value) ? value : "";
}

async function getProfile(userId) {
  let profile = await Profile.findOne({ user: userId }).lean();
  for (let attempt = 0; !profile && attempt < 5; attempt++) {
    try {
      profile = (await Profile.create({ user: userId, code: crypto.randomBytes(8).toString("hex").slice(0, 10).toUpperCase() })).toObject();
    } catch (error) {
      if (error.code !== 11000) throw error;
      profile = await Profile.findOne({ user: userId }).lean();
    }
  }
  if (!profile) throw new AppError("Unable to allocate referral code. Try again", 503);
  return profile;
}

async function inspectPublicCode(code) {
  const settings = await getSettings();
  const normalized = normalizeCode(code);
  if (!settings.enabled || !normalized) return { enabled: Boolean(settings.enabled), valid: false, code: normalized };
  const profile = await Profile.findOne({ code: normalized }).lean();
  const owner = profile && await User.exists({ _id: profile.user, status: "active" });
  return { enabled: true, valid: Boolean(owner), code: normalized };
}

async function isDemoOrder(order, source) {
  if (order.isTestOrder || order.isDemo || order.paymentMethod === "test" || order.paymentStatus === "test") return true;
  if (!order.items?.length) return true;
  const testSeller = process.env.ECOM_TEST_SELLER_ID;
  if (order.items.some((item) => item.isDemo || (testSeller && String(item.vendor) === testSeller) ||
    /^(DEMO-|AMAN-CATALOG-|INDIA-DEMO-)/i.test(item.sku || ""))) return true;
  const ids = order.items.map((item) => source === "AllIndiaOrder" ? item.productId : item.product);
  const model = source === "AllIndiaOrder" ? AllIndiaProduct : Product;
  const products = await model.find({ _id: { $in: ids } }).select("isDemo demoSource sku").lean();
  return products.length !== new Set(ids.map(String)).size || products.some((product) => product.isDemo || product.demoSource || /^(DEMO-|AMAN-CATALOG-|INDIA-DEMO-)/i.test(product.sku || ""));
}

async function hasPriorPurchase(userId) {
  for (const [source, Model] of [["Order", Order], ["AllIndiaOrder", AllIndiaOrder]]) {
    const orders = await Model.find({ user: userId }).sort({ createdAt: 1 }).limit(100).lean();
    for (const order of orders) if (!await isDemoOrder(order, source)) return true;
    if (orders.length === 100) return true;
  }
  return false;
}

async function attributionEligibility(user, settings, now = new Date()) {
  if (!settings.enabled || !settings.firstEnabledAt) return "Referrals are currently unavailable";
  if (!user?.createdAt || new Date(user.createdAt) < new Date(settings.firstEnabledAt)) return "Referral codes are available to new registrations only";
  if (now - new Date(user.createdAt) > settings.attributionWindowDays * DAY) return "The referral attribution window has ended";
  if (await hasPriorPurchase(user._id)) return "Apply a referral before your first purchase";
  return "";
}

async function applyReferralCode(userId, code, { trustedNewRegistration = false } = {}) {
  const normalized = normalizeCode(code);
  if (!normalized) throw new AppError("Enter a valid referral code", 400);
  const [settings, user, profile] = await Promise.all([
    getSettings(), User.findById(userId).lean(), Profile.findOne({ code: normalized }).lean(),
  ]);
  if (!user || !profile) throw new AppError("Referral code not found", 404);
  const existing = await Referral.findOne({ invitee: userId });
  if (existing) {
    if (existing.code === normalized) return existing;
    throw new AppError("A referral is already applied and cannot be changed", 409);
  }
  const referrer = await User.findOne({ _id: profile.user, status: "active" }).lean();
  if (!referrer) throw new AppError("Referral code is unavailable", 400);
  const phone = normalizePhone(user.phone);
  if (String(profile.user) === String(user._id) || normalizePhone(referrer.phone) === phone) throw new AppError("You cannot refer yourself", 400);
  const oldAccount = await User.exists({ _id: { $ne: userId }, phone: { $in: phoneLookupValues(phone) }, createdAt: { $lt: user.createdAt } });
  if (oldAccount) throw new AppError("This phone number already has an account", 409);
  // The caller's signup hint never overrides persisted account age or order history.
  void trustedNewRegistration;
  const reason = await attributionEligibility(user, settings);
  if (reason) throw new AppError(reason, 400);
  const rules = Object.fromEntries(Object.keys(DEFAULTS).filter((key) => key !== "enabled").map((key) => [key, settings[key] ?? DEFAULTS[key]]));
  let referral;
  try {
    referral = await Referral.create({ referrer: profile.user, invitee: userId, inviteePhone: phone, code: normalized,
      rules, expiresAt: new Date(Date.now() + rules.expiryDays * DAY) });
  } catch (error) {
    if (error.code !== 11000) throw error;
    referral = await Referral.findOne({ invitee: userId, code: normalized });
    if (!referral) throw new AppError("This account or phone number already has a referral", 409);
  }
  await wallet.ensureRewards(referral);
  return referral;
}

function orderState(order, source) {
  return source === "AllIndiaOrder" ? order.status : order.orderStatus;
}

async function firstQualifyingOrder(referral) {
  if (referral.order?.id) {
    const source = referral.order.source;
    const Model = source === "AllIndiaOrder" ? AllIndiaOrder : Order;
    const order = await Model.findOne({ _id: referral.order.id, user: referral.invitee }).lean();
    return order ? { order, source } : null;
  }
  const candidates = [];
  for (const [source, Model] of [["Order", Order], ["AllIndiaOrder", AllIndiaOrder]]) {
    const filter = { user: referral.invitee, paymentStatus: "paid", [source === "AllIndiaOrder" ? "status" : "orderStatus"]: "delivered" };
    const orders = await Model.find(filter).sort({ createdAt: 1, _id: 1 }).limit(100).lean();
    for (const order of orders) if (!await isDemoOrder(order, source)) { candidates.push({ order, source }); break; }
  }
  return candidates.sort((a, b) => new Date(a.order.createdAt) - new Date(b.order.createdAt))[0] || null;
}

async function qualification(referral) {
  const [invitee, referrer] = await Promise.all([
    User.findById(referral.invitee).select("+referralPhoneVerifiedAt status phone").lean(),
    User.findById(referral.referrer).select("status phone").lean(),
  ]);
  if (!referral.approvedAt) {
    if (!invitee || !referrer || invitee.status !== "active" || referrer.status !== "active") return { valid: false, reason: "An account requires administrator review" };
    const snapshot = referral.inviteePhone || (await Referral.findById(referral._id).select("+inviteePhone").lean())?.inviteePhone;
    if (!snapshot || normalizePhone(invitee.phone) !== snapshot) return { valid: false, reason: "The referred phone number changed and requires review" };
    if (normalizePhone(referrer.phone) === snapshot) return { valid: false, reason: "Self-referrals are ineligible" };
    if (!invitee.referralPhoneVerifiedAt) return { valid: false, reason: "Phone verification is pending" };
  }
  const candidate = await firstQualifyingOrder(referral);
  if (!candidate) return { valid: false, reason: referral.order?.id ? "The qualifying order is no longer available" : "Complete your first eligible paid and delivered order" };
  const { order, source } = candidate;
  if (order.paymentStatus !== "paid" || orderState(order, source) !== "delivered" || await isDemoOrder(order, source)) {
    return { valid: false, invalidate: true, reason: "The qualifying order was cancelled, refunded or is no longer eligible" };
  }
  if (new Date(order.createdAt) < new Date(referral.attributedAt)) return { valid: false, invalidate: true, reason: "The purchase started before referral attribution" };
  const amount = Number(source === "AllIndiaOrder" ? order.summary?.subTotal : order.subTotal);
  if (!Number.isFinite(amount) || amount < referral.rules.minOrderAmount) return { valid: false, invalidate: true, reason: "The first qualifying order is below the required product subtotal" };
  const deliveredAt = source === "Order" ? order.driverDelivery?.deliveredAt : null;
  const observedAt = referral.order?.qualifiedAt || deliveredAt || order.updatedAt || new Date();
  if (!referral.readyAt && new Date(observedAt) > new Date(referral.expiresAt)) return { valid: false, invalidate: true, reason: "The first eligible order completed after the referral deadline" };
  return { valid: true, order: { id: order._id, source, orderNumber: order.orderNumber, amount, qualifiedAt: observedAt } };
}

async function reverseRewards(referral, reason) {
  const rewards = await wallet.ensureRewards(referral);
  const states = [];
  for (const reward of rewards) states.push(await wallet.reverseReward(reward, reason));
  return states.every((state) => state === "reversed") ? "reversed" : "needs_review";
}

async function reconcileReferral(id) {
  let referral = await Referral.findById(id);
  if (!referral) throw new AppError("Referral not found", 404);
  await wallet.ensureRewards(referral);
  if (referral.closedStatus || ["rejected", "expired", "reversed"].includes(referral.status)) {
    const state = await reverseRewards(referral, referral.closedReason || referral.reason);
    await Referral.updateOne({ _id: id }, { $set: {
      status: state === "needs_review" ? state : referral.closedStatus || referral.status,
    } });
    return Referral.findById(id);
  }
  const eligibility = await qualification(referral);
  if (!eligibility.valid) {
    if (eligibility.invalidate || referral.approvedAt) {
      const closedState = referral.approvedAt ? "reversed" : "rejected";
      await Referral.updateOne({ _id: id, closedStatus: { $exists: false } }, { $set: {
        closedStatus: closedState, closedReason: eligibility.reason,
      }, $push: { audit: { action: "invalidate", reason: eligibility.reason, at: new Date() } } });
      const state = await reverseRewards(referral, eligibility.reason);
      await Referral.updateOne({ _id: id, closedStatus: closedState }, { $set: {
        status: state === "needs_review" ? state : closedState, reason: eligibility.reason,
      } });
    } else if (Date.now() >= new Date(referral.expiresAt).getTime()) {
      const state = await reverseRewards(referral, "Referral expired before qualification");
      await Referral.updateOne({ _id: id, closedStatus: { $exists: false } }, { $set: { status: state === "reversed" ? "expired" : state,
        closedStatus: "expired", closedReason: "Referral expired before qualification", reason: "Referral expired before qualification" },
        $push: { audit: { action: "expire", reason: "Referral expired before qualification", at: new Date() } } });
    } else {
      await Referral.updateOne({ _id: id, closedStatus: { $exists: false } }, { $set: { status: "pending", reason: eligibility.reason } });
    }
    return Referral.findById(id);
  }
  const readyAt = referral.readyAt || new Date(new Date(eligibility.order.qualifiedAt).getTime() + referral.rules.holdDays * DAY);
  const expiresAt = referral.readyAt ? referral.expiresAt : new Date(readyAt.getTime() + referral.rules.expiryDays * DAY);
  if (Date.now() >= new Date(expiresAt).getTime() && !referral.approvedAt) {
    await reverseRewards(referral, "Reward approval window expired");
    await Referral.updateOne({ _id: id, closedStatus: { $exists: false } }, { $set: {
      status: "expired", closedStatus: "expired", closedReason: "Reward approval window expired", reason: "Reward approval window expired" },
      $push: { audit: { action: "expire", reason: "Reward approval window expired", at: new Date() } } });
    return Referral.findById(id);
  }
  if (referral.approvedAt) {
    for (const reward of await wallet.ensureRewards(referral)) await wallet.creditReward(reward);
  }
  const rewards = await Reward.find({ referral: id }).lean();
  const allCredited = rewards.length === 2 && rewards.every((reward) => reward.status === "credited");
  const needsReview = rewards.some((reward) => reward.status === "needs_review");
  const status = allCredited ? "credited" : needsReview ? "needs_review" : Date.now() < readyAt.getTime() ? "holding" : "ready";
  await Referral.updateOne({ _id: id, closedStatus: { $exists: false } }, { $set: {
    order: eligibility.order, readyAt, expiresAt, status,
    reason: status === "credited" ? "Referral rewards credited" : status === "needs_review" ? "A beneficiary wallet requires administrator review"
      : status === "holding" ? "Reward is in the order-completion hold period" : "Ready for administrator approval",
  } });
  return Referral.findById(id);
}

async function approveReferral(id, adminId) {
  let referral = await reconcileReferral(id);
  if (referral.status === "credited") return referral;
  if (referral.status !== "ready") throw new AppError(referral.reason || "Referral is not ready for approval", 409);
  // Preserve the first administrator decision as an immutable audit event.
  await Referral.updateOne({ _id: id, status: "ready", closedStatus: { $exists: false }, approvedAt: { $exists: false } }, {
    $set: { approvedAt: new Date(), approvedBy: adminId },
    $push: { audit: { action: "approve", admin: adminId, reason: "Eligible first order and hold verified", at: new Date() } },
  });
  referral = await Referral.findById(id);
  if (referral.status !== "ready" || !referral.approvedAt || referral.closedStatus) throw new AppError("Referral state changed. Refresh and try again", 409);
  const eligible = await qualification(referral);
  if (!eligible.valid) {
    await reconcileReferral(id);
    throw new AppError(eligible.reason, 409);
  }
  for (const reward of await wallet.ensureRewards(referral)) await wallet.creditReward(reward);
  return reconcileReferral(id);
}

async function rejectReferral(id, adminId, reason) {
  const text = String(reason || "").trim();
  if (!text || text.length > 1000) throw new AppError("A rejection reason of at most 1000 characters is required", 400);
  const referral = await Referral.findOneAndUpdate({ _id: id, closedStatus: { $exists: false } }, {
    $set: { status: "rejected", reason: text, closedStatus: "rejected", closedReason: text },
    $push: { audit: { action: "reject", admin: adminId, reason: text, at: new Date() } },
  }, { new: true });
  if (!referral) {
    const existing = await Referral.findById(id);
    if (!existing) throw new AppError("Referral not found", 404);
    return existing;
  }
  return reconcileReferral(id);
}

function maskPerson(user = {}) {
  return { name: user.name ? user.name.slice(0, 1) + "***" : "Member", phone: "******" + String(user.phone || "").slice(-4) };
}

module.exports = { DEFAULTS, getSettings, publicSettings, validateSettings, saveSettings, normalizeCode,
  getProfile, inspectPublicCode, applyReferralCode, attributionEligibility, hasPriorPurchase, isDemoOrder,
  qualification, reconcileReferral, approveReferral, rejectReferral, maskPerson };

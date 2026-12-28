const VendorPlan = require("../models/other/vendorPlan");

const PLAN_TYPE_LABELS = {
  banner: "Banner",
  get_verified: "Get Verified",
  product_presence_first: "Product Presence First",
  show_phone: "Show Number",
};

const DURATION_TYPE_LABELS = {
  daily: "Daily",
  weekly: "Weekly",
  monthly: "Monthly",
  quarterly: "Quarterly",
  yearly: "Yearly",
  custom: "Custom",
  period: "Plan period",
};

/** Fallback copy for the first-login plan picker when admin left benefits empty. */
const DEFAULT_PLAN_BENEFITS = {
  show_phone: [
    "Customers can see and call your business number",
    "Number stays hidden without this plan",
    "Get more direct enquiries and orders",
  ],
  get_verified: [
    "Verified badge on your shop / service profile",
    "Appear in the Get Verified section on home",
    "Build more trust with customers",
  ],
  banner: [
    "Show your own banner on the user app home",
    "Higher visibility for your business",
    "Replace the banner anytime while plan is active",
  ],
  product_presence_first: [
    "Feature one of your products on the home screen",
    "Get more product views and orders",
    "Stand out above regular listings",
  ],
};

/** Calendar-day inclusive window (admin date inputs are usually midnight UTC). */
function startOfUtcDay(value = new Date()) {
  const d = new Date(value);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 0, 0, 0, 0));
}

function endOfUtcDay(value = new Date()) {
  const d = new Date(value);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 23, 59, 59, 999));
}

function isPlanInDateRange(doc, now = new Date()) {
  if (!doc?.startDate || !doc?.endDate) return false;
  const start = new Date(doc.startDate);
  const end = new Date(doc.endDate);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return false;
  return start.getTime() <= endOfUtcDay(now).getTime() && end.getTime() >= startOfUtcDay(now).getTime();
}

function normalizeBenefits(doc) {
  const raw = Array.isArray(doc?.benefits) ? doc.benefits : [];
  const cleaned = raw.map((item) => String(item || "").trim()).filter(Boolean);
  if (cleaned.length) return cleaned;
  return DEFAULT_PLAN_BENEFITS[doc?.planType] || [];
}

function durationTypeFromDays(days) {
  const d = Math.floor(Number(days) || 0);
  if (d === 1) return "daily";
  if (d === 7) return "weekly";
  if (d === 30 || d === 31) return "monthly";
  if (d === 90) return "quarterly";
  if (d === 365 || d === 366) return "yearly";
  if (d > 0) return "custom";
  return "period";
}

/**
 * VendorPlan stores a single price + durationDays (each admin row is one tier).
 * Mobile popup expects durationOptions[] like promotion plans — synthesize one option.
 */
function buildDurationOptions(doc) {
  const durationDays = Math.max(0, Math.floor(Number(doc?.durationDays) || 0));
  const price = Number(doc?.price) || 0;
  const type = durationTypeFromDays(durationDays);
  return [
    {
      type,
      typeLabel: DURATION_TYPE_LABELS[type] || type,
      durationDays,
      price,
    },
  ];
}

function resolveDurationOption(planDoc, durationType) {
  const options = buildDurationOptions(planDoc);
  const requested = String(durationType || "").trim().toLowerCase();
  if (!requested) {
    if (options.length === 1) return options[0];
    throw new Error("durationType is required");
  }
  const match = options.find((row) => row.type === requested);
  if (!match) {
    const allowed = options.map((row) => row.type).join(", ");
    throw new Error(`Invalid durationType. Use one of: ${allowed}`);
  }
  return match;
}

/** Exactly one Recommended badge for the picker when possible. */
function ensureSingleRecommended(plans) {
  if (!Array.isArray(plans) || plans.length === 0) return plans || [];

  const recommended = plans.filter((p) => p.isRecommended);
  if (recommended.length === 1) return plans;

  let pickId = null;
  if (recommended.length > 1) {
    pickId = String(
      [...recommended].sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0) || a.price - b.price)[0]._id
    );
  } else {
    const sorted = [...plans].sort(
      (a, b) => (a.sortOrder || 0) - (b.sortOrder || 0) || a.price - b.price
    );
    const preferred =
      sorted.find((p) => p.planType === "show_phone" && p.price > 0) ||
      sorted.find((p) => p.planType === "show_phone") ||
      sorted.find((p) => p.badge) ||
      sorted[0];
    pickId = preferred ? String(preferred._id) : null;
  }

  return plans.map((p) => ({
    ...p,
    isRecommended: pickId ? String(p._id) === pickId : false,
  }));
}

function toPublicVendorPlan(doc, now = new Date()) {
  if (!doc) return null;
  const inRange = isPlanInDateRange(doc, now);
  const benefits = normalizeBenefits(doc);
  const durationOptions = buildDurationOptions(doc);
  const price = Number(doc.price) || 0;
  const durationDays = Math.max(0, Math.floor(Number(doc.durationDays) || 0));
  return {
    _id: doc._id,
    name: doc.name,
    planType: doc.planType,
    planTypeLabel: PLAN_TYPE_LABELS[doc.planType] || doc.planType,
    // Aliases for mobile clients that use alternate type names
    planTypeAliases:
      doc.planType === "show_phone" ? ["show_number", "phone_visibility"] : [],
    vendorType: doc.vendorType,
    price,
    startDate: doc.startDate ?? null,
    endDate: doc.endDate ?? null,
    presenceTopLimit: Number(doc.presenceTopLimit) || 100,
    presenceMode: doc.presenceMode || "random",
    durationDays,
    description: doc.description || "",
    benefits,
    features: benefits,
    badge: doc.badge || "",
    isRecommended: Boolean(doc.isRecommended),
    sortOrder: Number(doc.sortOrder) || 0,
    durationOptions,
    status: doc.status,
    /** true when today is within startDate–endDate (inclusive) */
    isAvailable: inRange,
    canSubscribe: inRange && doc.status === "active",
  };
}

/**
 * All active plans for this vendor type (ecom/venue + both).
 * Does not hide plans outside the date window — those are returned with isAvailable=false.
 */
async function listActiveVendorPlans({ vendorType = "ecom", availableOnly = false } = {}) {
  const normalized = String(vendorType || "ecom").trim().toLowerCase();
  const now = new Date();
  const filter = {
    status: "active",
    vendorType: { $in: [normalized, "both"] },
  };

  if (availableOnly) {
    filter.startDate = { $lte: endOfUtcDay(now) };
    filter.endDate = { $gte: startOfUtcDay(now) };
  }

  const plans = await VendorPlan.find(filter)
    .sort({ sortOrder: 1, planType: 1, price: 1, createdAt: -1 })
    .lean();
  const mapped = plans.map((doc) => toPublicVendorPlan(doc, now)).filter(Boolean);
  return ensureSingleRecommended(mapped);
}

module.exports = {
  PLAN_TYPE_LABELS,
  DURATION_TYPE_LABELS,
  DEFAULT_PLAN_BENEFITS,
  toPublicVendorPlan,
  listActiveVendorPlans,
  buildDurationOptions,
  resolveDurationOption,
  ensureSingleRecommended,
  isPlanInDateRange,
  startOfUtcDay,
  endOfUtcDay,
};

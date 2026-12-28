const User = require("../../models/entity/user");
const Referral = require("../../models/other/referral");
const Reward = require("../../models/other/referralReward");
const service = require("../../utils/referrals");
const AppError = require("../../utils/AppError");
const { asyncHandler } = require("../../utils/asyncHandler");
const { assertObjectId } = require("../../utils/assertObjectId");
const { getPagination, searchFilter } = require("../../utils/listQuery");

async function presentReferral(referral) {
  const [referrer, invitee, ledgers] = await Promise.all([
    User.findById(referral.referrer).select("name phone").lean(),
    User.findById(referral.invitee).select("name phone").lean(),
    Reward.find({ referral: referral._id }).select("user role amount status creditedAt reversedAt reason").lean(),
  ]);
  return { _id: referral._id, code: referral.code, referrer, invitee,
    status: referral.status, reason: referral.reason, rules: referral.rules,
    order: referral.order || null, readyAt: referral.readyAt, expiresAt: referral.expiresAt,
    createdAt: referral.createdAt, updatedAt: referral.updatedAt,
    approvedAt: referral.approvedAt, approvedBy: referral.approvedBy, audit: referral.audit, ledgers,
    canApprove: referral.status === "ready" && !referral.closedStatus,
    canReject: !referral.closedStatus && !["rejected", "expired", "reversed"].includes(referral.status),
    canReconcile: true,
  };
}

exports.getSettings = asyncHandler(async (req, res) => {
  res.json({ settings: service.publicSettings(await service.getSettings()) });
});
exports.saveSettings = asyncHandler(async (req, res) => {
  res.json({ settings: await service.saveSettings(req.body || {}, req.user._id) });
});
exports.list = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const filter = {};
  if (req.query.status) {
    if (!Referral.schema.path("status").enumValues.includes(String(req.query.status))) throw new AppError("Invalid referral status", 400);
    filter.status = String(req.query.status);
  }
  const search = searchFilter(String(req.query.search || "").slice(0, 200), ["code"]);
  if (search) Object.assign(filter, search);
  const [rows, total] = await Promise.all([
    Referral.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit).select("_id").lean(),
    Referral.countDocuments(filter),
  ]);
  const referrals = [];
  for (const row of rows) referrals.push(await presentReferral(await service.reconcileReferral(row._id)));
  const [counts, credited, pending] = await Promise.all([
    Referral.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
    Reward.aggregate([{ $match: { status: "credited" } }, { $group: { _id: null, total: { $sum: "$amount" } } }]),
    Reward.aggregate([
      { $match: { status: { $in: ["pending", "needs_review"] }, creditedAt: { $exists: false } } },
      { $lookup: { from: Referral.collection.name, localField: "referral", foreignField: "_id", as: "referralRecord" } },
      { $unwind: "$referralRecord" },
      { $match: { "referralRecord.closedStatus": { $exists: false },
        "referralRecord.status": { $in: ["pending", "holding", "ready", "needs_review"] } } },
      { $lookup: {
        from: User.collection.name,
        let: { beneficiary: "$user", receiptKey: { $concat: ["referral:", { $toString: "$referral" }, ":", "$role"] } },
        pipeline: [
          { $match: { $expr: { $eq: ["$_id", "$$beneficiary"] } } },
          { $project: { _id: 0, receipts: { $filter: { input: { $ifNull: ["$referralWalletReceipts", []] },
            as: "receipt", cond: { $eq: ["$$receipt.key", "$$receiptKey"] } } } } },
        ],
        as: "beneficiaryWallet",
      } },
      // A wallet receipt is authoritative even when a ledger write was interrupted.
      { $match: { $expr: { $eq: [{ $size: { $ifNull: [{ $arrayElemAt: ["$beneficiaryWallet.receipts", 0] }, []] } }, 0] } } },
      { $group: { _id: null, total: { $sum: "$amount" } } },
    ]),
  ]);
  const count = (statuses) => counts.filter((row) => statuses.includes(row._id)).reduce((sum, row) => sum + row.count, 0);
  res.json({ referrals, pagination: { page, limit, total, pages: Math.ceil(total / limit) || 1 }, summary: {
    invited: counts.reduce((sum, row) => sum + row.count, 0), pending: count(["pending", "holding", "ready"]),
    credited: count(["credited"]), rejected: count(["rejected", "expired", "reversed"]), needsReview: count(["needs_review"]),
    totalCredited: Math.round(Number(credited[0]?.total || 0) * 100) / 100,
    pendingRewardLiability: Math.round(Number(pending[0]?.total || 0) * 100) / 100,
  } });
});
exports.detail = asyncHandler(async (req, res) => {
  assertObjectId(req.params.id);
  res.json({ referral: await presentReferral(await service.reconcileReferral(req.params.id)) });
});
exports.approve = asyncHandler(async (req, res) => {
  assertObjectId(req.params.id);
  res.json({ referral: await presentReferral(await service.approveReferral(req.params.id, req.user._id)) });
});
exports.reject = asyncHandler(async (req, res) => {
  assertObjectId(req.params.id);
  res.json({ referral: await presentReferral(await service.rejectReferral(req.params.id, req.user._id, req.body?.reason)) });
});
exports.reconcileOne = asyncHandler(async (req, res) => {
  assertObjectId(req.params.id);
  res.json({ referral: await presentReferral(await service.reconcileReferral(req.params.id)) });
});
exports.reconcile = asyncHandler(async (req, res) => {
  const limit = Math.min(50, Math.max(1, Number.parseInt(req.body?.limit, 10) || 20));
  const rows = await Referral.find({ status: { $nin: ["rejected", "expired", "reversed"] } })
    .sort({ updatedAt: 1, _id: 1 }).limit(limit).select("_id").lean();
  for (const row of rows) await service.reconcileReferral(row._id);
  res.json({ processed: rows.length });
});

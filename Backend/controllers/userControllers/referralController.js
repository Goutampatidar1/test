const User = require("../../models/entity/user");
const Referral = require("../../models/other/referral");
const Reward = require("../../models/other/referralReward");
const service = require("../../utils/referrals");
const { asyncHandler } = require("../../utils/asyncHandler");
const { getPagination } = require("../../utils/listQuery");

function appliedReferral(referral) {
  if (!referral) return null;
  return { _id: referral._id, code: referral.code, status: referral.status, reason: referral.reason,
    referrerReward: referral.rules.referrerReward, inviteeReward: referral.rules.inviteeReward,
    rules: referral.rules,
    readyAt: referral.readyAt, expiresAt: referral.expiresAt };
}

exports.config = asyncHandler(async (req, res) => {
  res.json({ data: [service.publicSettings(await service.getSettings())], message: "Referral program" });
});
exports.validateCode = asyncHandler(async (req, res) => {
  res.json({ data: [await service.inspectPublicCode(req.params.code)], message: "Referral code checked" });
});
exports.dashboard = asyncHandler(async (req, res) => {
  const userId = req.user._id;
  const [profile, settings, user, applied, related] = await Promise.all([
    service.getProfile(userId), service.getSettings(), User.findById(userId).select("walletBalance createdAt").lean(),
    Referral.findOne({ invitee: userId }).lean(),
    Referral.find({ $or: [{ referrer: userId }, { invitee: userId }] }).sort({ updatedAt: 1 }).limit(50).select("_id").lean(),
  ]);
  for (const item of related) await service.reconcileReferral(item._id);
  const [invited, rewards, walletUser] = await Promise.all([
    Referral.aggregate([{ $match: { referrer: userId } }, { $group: { _id: "$status", count: { $sum: 1 } } }]),
    Reward.aggregate([{ $match: { user: userId } }, { $group: { _id: "$status", amount: { $sum: "$amount" } } }]),
    User.findById(userId).select("walletBalance").lean(),
  ]);
  const count = (statuses) => invited.filter((row) => statuses.includes(row._id)).reduce((sum, row) => sum + row.count, 0);
  const currentApplied = applied && await Referral.findById(applied._id).lean();
  const canApplyCode = !currentApplied && !await service.attributionEligibility(user, settings);
  res.json({ message: "Your referrals", data: [{
    code: profile.code, shareUrl: `https://ohoebazar.com/refer/${profile.code}`, enabled: Boolean(settings.enabled),
    counts: {
      invited: invited.reduce((sum, row) => sum + row.count, 0),
      pending: count(["pending", "holding", "ready", "needs_review"]),
      credited: count(["credited"]),
      rejected: count(["rejected", "expired", "reversed"]),
    },
    rewards: {
      earned: Math.round(Number(rewards.find((row) => row._id === "credited")?.amount || 0) * 100) / 100,
      pending: Math.round(Number(rewards.find((row) => row._id === "pending")?.amount || 0) * 100) / 100,
    },
    walletBalance: Math.round(Number(walletUser?.walletBalance || 0) * 100) / 100,
    canApplyCode, appliedReferral: appliedReferral(currentApplied), settings: service.publicSettings(settings),
  }] });
});
exports.history = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const userId = req.user._id;
  const filter = { $or: [{ referrer: userId }, { invitee: userId }] };
  const [rows, total] = await Promise.all([
    Referral.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit).select("_id").lean(),
    Referral.countDocuments(filter),
  ]);
  const data = [];
  for (const row of rows) {
    const referral = await service.reconcileReferral(row._id);
    const role = String(referral.referrer) === String(userId) ? "referrer" : "invitee";
    const [invitee, reward] = await Promise.all([
      User.findById(referral.invitee).select("name phone").lean(),
      Reward.findOne({ referral: row._id, role }).lean(),
    ]);
    data.push({ _id: row._id, role, invitee: service.maskPerson(invitee || {}),
      status: referral.status, reason: referral.reason, rewardAmount: reward?.amount || 0,
      creditedAmount: reward?.status === "credited" ? reward.amount : 0,
      createdAt: referral.createdAt, readyAt: referral.readyAt, expiresAt: referral.expiresAt,
      orderNumber: referral.order?.orderNumber,
      rules: referral.rules,
    });
  }
  res.json({ message: "Referral history", data, pagination: { page, limit, total, pages: Math.ceil(total / limit) || 1 } });
});
exports.apply = asyncHandler(async (req, res) => {
  const referral = await service.applyReferralCode(req.user._id, req.body?.code);
  const updated = await service.reconcileReferral(referral._id);
  res.json({ message: "Referral code applied", data: [appliedReferral(updated)] });
});

const User = require("../models/entity/user");
const Reward = require("../models/other/referralReward");

function receiptKey(reward) {
  return `referral:${reward.referral}:${reward.role}`;
}

async function ensureRewards(referral) {
  for (const role of ["referrer", "invitee"]) {
    const amount = referral.rules[role === "referrer" ? "referrerReward" : "inviteeReward"];
    try {
      await Reward.updateOne({ referral: referral._id, role }, { $setOnInsert: {
        user: referral[role], amount, status: "pending",
      } }, { upsert: true, runValidators: true });
    } catch (error) {
      if (error.code !== 11000) throw error;
    }
  }
  return Reward.find({ referral: referral._id }).sort({ role: 1 });
}

async function readReceipt(reward) {
  const user = await User.findById(reward.user).select("+referralWalletReceipts walletBalance").lean();
  return { user, receipt: user?.referralWalletReceipts?.find((item) => item.key === receiptKey(reward)) };
}

async function creditReward(reward) {
  const key = receiptKey(reward);
  const now = new Date();
  // The credit and its durable receipt share a single atomic user-document write.
  await User.updateOne({ _id: reward.user, "referralWalletReceipts.key": { $ne: key } }, [{ $set: {
    walletBalance: { $round: [{ $add: [{ $ifNull: ["$walletBalance", 0] }, reward.amount] }, 2] },
    referralWalletReceipts: { $concatArrays: [{ $ifNull: ["$referralWalletReceipts", []] },
      [{ key, amount: reward.amount, state: "credited", at: now }]] },
  } }]);
  const { receipt } = await readReceipt(reward);
  const state = receipt?.state === "credited" ? "credited" : receipt?.state === "reversed" ? "reversed" : "needs_review";
  await Reward.updateOne({ _id: reward._id }, { $set: {
    status: state, ...(state === "credited" ? { creditedAt: receipt.at } : {}),
    ...(state === "needs_review" ? { reason: "Beneficiary wallet is unavailable" } : {}),
  } });
  return state;
}

async function reverseReward(reward, reason) {
  const key = receiptKey(reward);
  const now = new Date();
  // A tombstone also prevents an approval worker paused before its credit from
  // paying an already rejected or invalidated referral later.
  await User.updateOne({ _id: reward.user, "referralWalletReceipts.key": { $ne: key } }, {
    $push: { referralWalletReceipts: { key, amount: reward.amount, state: "reversed", at: now } },
  });
  await User.updateOne({ _id: reward.user,
    $expr: { $gte: [{ $round: [{ $ifNull: ["$walletBalance", 0] }, 2] }, reward.amount] },
    referralWalletReceipts: { $elemMatch: { key, state: "credited" } } }, [{ $set: {
    walletBalance: { $round: [{ $subtract: [{ $ifNull: ["$walletBalance", 0] }, reward.amount] }, 2] },
    referralWalletReceipts: { $map: { input: "$referralWalletReceipts", as: "receipt", in: {
      $cond: [{ $eq: ["$$receipt.key", key] }, { $mergeObjects: ["$$receipt", { state: "reversed", at: now }] }, "$$receipt"],
    } } },
  } }]);
  const { receipt } = await readReceipt(reward);
  const state = receipt?.state === "reversed" ? "reversed" : "needs_review";
  await Reward.updateOne({ _id: reward._id }, { $set: { status: state, reason,
    ...(state === "reversed" ? { reversedAt: receipt.at } : {}) } });
  return state;
}

module.exports = { ensureRewards, creditReward, reverseReward, readReceipt, receiptKey };

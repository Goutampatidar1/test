const express = require("express");
const { protectVenueVendor } = require("../../middleware/auth");
const { asyncHandler } = require("../../utils/asyncHandler");
const { sendSuccess } = require("../../utils/apiResponse");
const { getPagination } = require("../../utils/listQuery");
const { getVenueVendorWallet, listVenueVendorWalletTransactions } = require("../../utils/venueVendorWallet");
const { formatInrAmount } = require("../../utils/vendorWallet");
const router = express.Router();
router.use(protectVenueVendor);
const summary = async vendorId => {
  const wallet = await getVenueVendorWallet(vendorId);
  return { ...wallet, walletBalanceLabel: formatInrAmount(wallet.walletBalance), totalEarningsLabel: formatInrAmount(wallet.totalEarnings) };
};
router.get(["/", "/balance"], asyncHandler(async (req, res) => {
  sendSuccess(res, "Service vendor wallet fetched", await summary(req.user._id));
}));
router.get("/transactions", asyncHandler(async (req, res) => {
  const wallet = await summary(req.user._id);
  const result = await listVenueVendorWalletTransactions(req.user._id, getPagination(req.query));
  res.json({ status: true, message: "Service vendor wallet transactions fetched", data: result.transactions, ...wallet, pagination: result.pagination });
}));
module.exports = router;

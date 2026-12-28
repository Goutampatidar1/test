const { asyncHandler } = require("../../utils/asyncHandler");
const { sendSuccess } = require("../../utils/apiResponse");
const AppError = require("../../utils/AppError");
const { listActiveVendorPlans } = require("../../utils/vendorPlans");
const {
  getOwnerBannerSubscription,
  getOwnerSubscriptions,
  createPlanCheckout,
  confirmPlanPayment,
  uploadSubscriptionBanner,
  clearSubscriptionBanner,
} = require("../../utils/vendorPlanSubscription");
const { publicUploadPathFromFile, getMulterUploadFile } = require("../../utils/publicUploadPath");
const { assertBannerUploadDimensions } = require("../../utils/bannerSpecs");
const { deleteUploadFileByPublicUrl } = require("../../utils/deleteUploadFile");

const UPLOAD_FOLDER = "banner";

function requestBaseUrl(req) {
  return `${req.protocol}://${req.get("host")}`;
}

function readRazorpayConfirmBody(body = {}) {
  return {
    subscriptionId: body.subscriptionId || body.subscription_id || "",
    razorpayOrderId: body.razorpay_order_id || body.razorpayOrderId || "",
    razorpayPaymentId: body.razorpay_payment_id || body.razorpayPaymentId || "",
    razorpaySignature: body.razorpay_signature || body.razorpaySignature || "",
  };
}

exports.listPlans = asyncHandler(async (req, res) => {
  const availableOnly =
    String(req.query?.availableOnly ?? req.query?.available ?? "").trim().toLowerCase() === "true" ||
    String(req.query?.availableOnly ?? "").trim() === "1";
  const plans = await listActiveVendorPlans({ vendorType: "venue", availableOnly });
  sendSuccess(res, "Plans fetched", plans);
});

exports.getBannerSubscription = asyncHandler(async (req, res) => {
  const sub = await getOwnerBannerSubscription("venue", req.user._id, requestBaseUrl(req));
  sendSuccess(res, sub ? "Banner subscription fetched" : "No active Banner subscription", sub ? [sub] : []);
});

exports.getSubscriptions = asyncHandler(async (req, res) => {
  const rows = await getOwnerSubscriptions("venue", req.user._id, requestBaseUrl(req));
  sendSuccess(res, "Subscriptions fetched", rows);
});

exports.subscribeBannerPlan = asyncHandler(async (req, res) => {
  const planId = req.params.planId || req.body.planId;
  const durationType = req.body?.durationType || req.body?.duration_type || "";
  const checkout = await createPlanCheckout({
    ownerType: "venue",
    ownerId: req.user._id,
    planId,
    durationType,
    baseUrl: requestBaseUrl(req),
  });
  sendSuccess(
    res,
    checkout.requiresPayment ? "Complete Razorpay payment to activate plan" : "Plan subscribed",
    checkout,
    checkout.requiresPayment ? 200 : 201
  );
});

exports.confirmBannerPlanPayment = asyncHandler(async (req, res) => {
  const payload = readRazorpayConfirmBody(req.body);
  const sub = await confirmPlanPayment({
    ownerType: "venue",
    ownerId: req.user._id,
    ...payload,
    baseUrl: requestBaseUrl(req),
  });
  sendSuccess(res, "Plan payment confirmed", sub);
});

exports.uploadBanner = asyncHandler(async (req, res) => {
  const imagePath = publicUploadPathFromFile(req, UPLOAD_FOLDER);
  if (!imagePath) {
    throw new AppError("Banner image file is required (field: file)", 400);
  }
  try {
    await assertBannerUploadDimensions(getMulterUploadFile(req), "venue");
    const sub = await uploadSubscriptionBanner({
      ownerType: "venue",
      ownerId: req.user._id,
      imagePath,
      title: req.body?.title,
      baseUrl: requestBaseUrl(req),
    });
    sendSuccess(res, "Banner uploaded. Only one banner is allowed; re-upload replaces it.", sub);
  } catch (error) {
    deleteUploadFileByPublicUrl(imagePath);
    throw error;
  }
});

exports.clearBanner = asyncHandler(async (req, res) => {
  const sub = await clearSubscriptionBanner({
    ownerType: "venue",
    ownerId: req.user._id,
    baseUrl: requestBaseUrl(req),
  });
  sendSuccess(res, "Banner removed", sub);
});

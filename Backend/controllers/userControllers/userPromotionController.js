const { asyncHandler } = require("../../utils/asyncHandler");
const { sendSuccess } = require("../../utils/apiResponse");
const { getPublicBaseUrl } = require("../../utils/mediaUrl");
const {
  listPromotionalBanners,
  listVerifiedVendors,
  listPromotedProducts,
} = require("../../utils/promotionEngine");

const {
  resolveShoppingArea,
  promotionTargetAreaIds,
} = require("../../utils/catalogLocation");

/**
 * Resolve the customer's selected shopping area for promotion matching.
 * Ignores ecom "all locations" so tehsil/city query params from the user app still apply.
 * Prefers ids over names; matches PromotionSubscription.target city/tehsil (upload target).
 */
async function resolvePromotionArea(req) {
  const area = await resolveShoppingArea(req, { ignoreAllLocations: true });
  return {
    area,
    ...promotionTargetAreaIds(area),
  };
}

/** GET /api/user/promotional-banners */
exports.listPromotionalBanners = asyncHandler(async (req, res) => {
  const { cityId, subDistrictId } = await resolvePromotionArea(req);
  if (!cityId && !subDistrictId) {
    return res.status(200).json({ status: true, message: "cityId or subDistrictId is required", data: [] });
  }
  const items = await listPromotionalBanners({
    cityId,
    subDistrictId,
    ownerType: req.query.ownerType || "",
    baseUrl: getPublicBaseUrl(req),
  });
  res.status(200).json({ status: true, message: "Promotional banners fetched successfully", data: items });
});

/** GET /api/user/verified-vendors */
exports.listVerifiedVendors = asyncHandler(async (req, res) => {
  const { cityId, subDistrictId } = await resolvePromotionArea(req);
  if (!cityId && !subDistrictId) {
    return sendSuccess(res, "cityId or subDistrictId is required", []);
  }
  const items = await listVerifiedVendors({
    cityId,
    subDistrictId,
    baseUrl: getPublicBaseUrl(req),
  });
  sendSuccess(res, "Verified vendors fetched", items);
});

/** GET /api/user/promoted-products */
exports.listPromotedProducts = asyncHandler(async (req, res) => {
  const { cityId, subDistrictId } = await resolvePromotionArea(req);
  if (!cityId && !subDistrictId) {
    return sendSuccess(res, "cityId or subDistrictId is required", []);
  }
  const search = req.query.search || req.query.q || "";
  const items = await listPromotedProducts({
    cityId,
    subDistrictId,
    search,
    baseUrl: getPublicBaseUrl(req),
  });
  sendSuccess(res, "Promoted products fetched", items);
});

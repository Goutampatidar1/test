const ALLOWED_TARGET_TYPES = new Set(["ecom", "venue", "user"]);
const ALLOWED_RELATED_TYPES = new Set(["none", "category", "product", "vendor"]);

/** High-resolution recommendation; legacy mobile uploads keep the same acceptance rules. */
const MOBILE_BANNER_SPEC = {
  recommendedWidth: 2600,
  recommendedHeight: 1000,
  aspectRatio: 2.6,
  aspectTolerance: 0.12,
  minWidth: 280,
  minHeight: 90,
};

// Banner artwork is displayed across wide/high-density screens. Do not apply
// the old 1600x900 / quality-82 product-image budget to these uploads.
const BANNER_IMAGE_OPTIONS = Object.freeze({ maxWidth: 3840, maxHeight: 2688, quality: 95 });

const BANNER_SPECS = {
  ecom: {
    label: "E-commerce",
    ...MOBILE_BANNER_SPEC,
  },
  venue: {
    label: "Service vendor",
    ...MOBILE_BANNER_SPEC,
  },
  user: {
    label: "User app",
    ...MOBILE_BANNER_SPEC,
  },
};

function normalizeRelatedType(value) {
  const normalized = String(value ?? "none").trim().toLowerCase();
  return ALLOWED_RELATED_TYPES.has(normalized) ? normalized : null;
}

function normalizeTargetType(value) {
  const normalized = String(value ?? "ecom").trim().toLowerCase();
  return ALLOWED_TARGET_TYPES.has(normalized) ? normalized : null;
}

function isAspectRatioValid(width, height, spec) {
  if (!width || !height) return false;
  const ratio = width / height;
  const delta = Math.abs(ratio - spec.aspectRatio) / spec.aspectRatio;
  return delta <= spec.aspectTolerance;
}

function validateBannerDimensions(targetType, width, height) {
  const type = normalizeTargetType(targetType) || "ecom";
  const spec = BANNER_SPECS[type] || BANNER_SPECS.ecom;
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return "Could not read image dimensions.";
  }
  if (width < spec.minWidth || height < spec.minHeight) {
    return `${spec.label} banner must be at least ${spec.minWidth}×${spec.minHeight}px (recommended ${spec.recommendedWidth}×${spec.recommendedHeight}px).`;
  }
  if (!isAspectRatioValid(width, height, spec)) {
    return `${spec.label} banner aspect ratio should be about ${spec.aspectRatio}:1 (recommended ${spec.recommendedWidth}×${spec.recommendedHeight}px).`;
  }
  return "";
}

// Admin uploads use the new exact crop. Previously uploaded mobile-sized
// banners remain valid for existing clients and replacement workflows.
function validateAdminBannerDimensions(targetType, width, height) {
  if (width === 1200 && height === 840) return "";
  return validateBannerDimensions(targetType, width, height);
}

/**
 * Validate a multer file / disk path against banner pixel rules.
 * Soft-skips when sharp cannot read the file (dev without native binary).
 */
async function assertBannerUploadDimensions(fileOrPath, targetType = "ecom", { adminCrop = false } = {}) {
  if (!fileOrPath) return;
  const { inspectImageFile } = require("./imageNormalize");
  const AppError = require("./AppError");
  const meta = await inspectImageFile(fileOrPath);
  if (!meta) return;
  const message = adminCrop ? validateAdminBannerDimensions(targetType, meta.width, meta.height) : validateBannerDimensions(targetType, meta.width, meta.height);
  if (message) throw new AppError(message, 400);
}

module.exports = {
  ALLOWED_TARGET_TYPES,
  ALLOWED_RELATED_TYPES,
  BANNER_SPECS,
  MOBILE_BANNER_SPEC,
  BANNER_IMAGE_OPTIONS,
  normalizeTargetType,
  normalizeRelatedType,
  validateBannerDimensions,
  validateAdminBannerDimensions,
  assertBannerUploadDimensions,
};

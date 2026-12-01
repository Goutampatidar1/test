const AppError = require("./AppError");

/**
 * Optional 3D model for the storefront viewer: a binary glTF (.glb) URL, https or an /uploads/ path.
 * Empty clears it.
 */
function normalizeModel3d(value) {
  const url = String(value ?? "").trim();
  if (!url) return "";
  if (!/^(https:\/\/|\/uploads\/)\S+\.glb(\?\S*)?$/i.test(url) || url.length > 500) {
    throw new AppError("3D model must be a .glb file URL (https:// or /uploads/...)", 400);
  }
  return url;
}

module.exports = { normalizeModel3d };

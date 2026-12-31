const AppError = require("./AppError");

function readDeliveryFcmToken(body = {}) {
  const key = ["fcm_id", "fcmToken", "fcm_token"].find(field => Object.prototype.hasOwnProperty.call(body, field));
  if (!key) return undefined;
  const value = body[key];
  if (value === null || value === "") return null;
  if (typeof value !== "string" || value.trim().length > 4096 || /\s/.test(value.trim())) {
    throw new AppError("Invalid Firebase device token", 400);
  }
  return value.trim() || null;
}

module.exports = { readDeliveryFcmToken };

const AppError = require("./AppError");

function normalizeProfileEmail(value) {
  if (value == null || value === "") return undefined;
  if (typeof value !== "string") throw new AppError("Invalid email address", 400);
  const email = value.trim().toLowerCase();
  if (!email) return undefined;
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new AppError("Invalid email address", 400);
  }
  return email;
}

module.exports = { normalizeProfileEmail };

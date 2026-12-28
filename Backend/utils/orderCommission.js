const AppConfig = require("../models/bussiness/appConfig");

function orderCommissionPercent(order) {
  // Legacy orders have no historical rate. Never apply today's setting retroactively.
  const value = order?.vendorCommissionPercent;
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100 ? value : 0;
}

async function snapshotVendorCommissionPercent() {
  const config = await AppConfig.findOne().select("commissions").lean();
  const value = Number((config?.commissions || []).find((row) => row.type === "Vendor")?.percentage ?? 0);
  if (!Number.isFinite(value) || value < 0 || value > 100) throw new Error("Invalid vendor commission setting");
  return value;
}

module.exports = { orderCommissionPercent, snapshotVendorCommissionPercent };

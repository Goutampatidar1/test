const Vendor = require("../models/entity/vendor");
const VenueVendor = require("../models/entity/venueVendor");
const { phoneLookupValues } = require("./phone");
const { applyVendorApprovalStatus, notifyVendorApprovalSaved } = require("./vendorApproval");
const AppError = require("./AppError");

async function counterpart(account, ownerType) {
  if (!account?.phone) return null;
  const Model = ownerType === "venue" ? Vendor : VenueVendor;
  const other = await Model.findOne({ phone: { $in: phoneLookupValues(account.phone) } });
  return other && (account.vendorPanelType === "both" || other.vendorPanelType === "both") ? other : null;
}

async function syncLinkedVendorApproval(account, ownerType) {
  const other = await counterpart(account, ownerType);
  if (!other) return;
  const notification = applyVendorApprovalStatus(other, {
    approvalStatus: account.approvalStatus, rejectionReason: account.rejectionReason,
  }, { recipientType: ownerType === "venue" ? "vendor" : "venueVendor" });
  await other.save();
  notifyVendorApprovalSaved(notification);
}

async function assertServicePromotionOwnerApproved(id) {
  const service = await VenueVendor.findById(id);
  if (!service) throw new AppError("Service vendor account not found", 404);
  // Repair legacy split approvals only for an active, pending linked account.
  if (service.status === "active" && service.approvalStatus === "pending") {
    const shop = await counterpart(service, "venue");
    if (shop?.status === "active" && shop.approvalStatus === "approved") {
      service.approvalStatus = "approved";
      service.rejectionReason = null;
      await service.save();
    }
  }
  if (service.status !== "active" || service.approvalStatus !== "approved") {
    throw new AppError("Approve the active service account before approving its banner.", 400);
  }
}

module.exports = { syncLinkedVendorApproval, assertServicePromotionOwnerApproved };

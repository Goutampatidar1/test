const AppError = require("./AppError");
const { AppConfig } = require("../models");
const { queueAppNotification } = require("./appNotify");

const REJECTION_REASON_MAX = 500;
const REJECTION_REASON_MIN = 3;

function normalizeRejectionReason(value) {
  return String(value ?? "").trim();
}

/**
 * Apply approval status to vendor and send notification
 * @param {Object} entity - Vendor or VenueVendor document
 * @param {Object} options - { approvalStatus, rejectionReason }
 * @param {Object} notifyOptions - { recipientType: 'vendor' | 'venueVendor' } for notification
 */
function applyVendorApprovalStatus(entity, { approvalStatus, rejectionReason }, notifyOptions = {}) {
  if (approvalStatus === undefined) {
    return;
  }

  const previousStatus = entity.approvalStatus;
  const nextStatus = String(approvalStatus).trim().toLowerCase();

  if (nextStatus === "rejected") {
    const reason = normalizeRejectionReason(rejectionReason);
    if (!reason) {
      throw new AppError("Rejection reason is required when rejecting a vendor", 400);
    }
    if (reason.length < REJECTION_REASON_MIN) {
      throw new AppError(`Rejection reason must be at least ${REJECTION_REASON_MIN} characters`, 400);
    }
    if (reason.length > REJECTION_REASON_MAX) {
      throw new AppError(`Rejection reason must be at most ${REJECTION_REASON_MAX} characters`, 400);
    }
    entity.approvalStatus = "rejected";
    entity.rejectionReason = reason;
    entity.status = "inactive";

    if (previousStatus !== "rejected" && entity._id) {
      return approvalNotification(entity, notifyOptions, "rejected", reason);
    }
    return;
  }

  entity.approvalStatus = approvalStatus;
  if (nextStatus === "approved") {
    entity.rejectionReason = null;
    entity.status = "active";

    if (previousStatus !== "approved" && entity._id) {
      return approvalNotification(entity, notifyOptions, "approved");
    }
  }
}


function approvalNotification(entity, options, status, reason = "") {
  const approved = status === "approved";
  return {
    recipientType: options.recipientType || "vendor", recipientId: entity._id,
    type: approved ? "account_approved" : "account_rejected",
    title: approved ? "Account approved" : "Account rejected",
    message: approved ? "Your vendor account has been approved. You can now start using the platform."
      : "Your vendor account has been rejected. Reason: " + reason,
    metadata: { event: approved ? "account_approved" : "account_rejected", approvalStatus: status,
      ...(reason ? { rejectionReason: reason } : {}), linkPath: "/vendor/profile", screen: "profile" },
  };
}

function notifyVendorApprovalSaved(payload) {
  if (payload) queueAppNotification(payload);
}


async function readVendorApprovalRequiredSetting() {
  const config = await AppConfig.findOne()
    .select("vendor_approval_required vendor_product_approval_required")
    .lean();
  if (config?.vendor_approval_required === false || config?.vendor_approval_required === true) {
    return config.vendor_approval_required;
  }
  return config?.vendor_product_approval_required !== false;
}

/**
 * Application settings: vendor self-service submissions.
 * approvalRequired true  → pending admin review
 * approvalRequired false → auto-approved / active
 */
async function resolveVendorApprovalRequired() {
  const approvalRequired = await readVendorApprovalRequiredSetting();
  return {
    approvalRequired,
    adminApproved: !approvalRequired,
    approvalStatus: approvalRequired ? "pending" : "approved",
    catalogStatus: approvalRequired ? "pending" : "active",
  };
}

/**
 * Approval for an item (service / product) created by an existing vendor account.
 * Services are always auto-approved without requiring admin approval.
 * This allows vendors to immediately publish their services after adding them.
 */
async function resolveItemApprovalForVendor(vendor) {
  // Always auto-approve services - no admin approval required
  return {
    approvalRequired: false,
    adminApproved: true,
    approvalStatus: "approved",
    catalogStatus: "active",
    trusted: true,
  };
}

/** @deprecated use resolveVendorApprovalRequired */
async function resolveVendorProductApproval() {
  const result = await resolveVendorApprovalRequired();
  return {
    approvalRequired: result.approvalRequired,
    adminApproved: result.adminApproved,
  };
}

module.exports = {
  applyVendorApprovalStatus,
  notifyVendorApprovalSaved,
  normalizeRejectionReason,
  resolveVendorApprovalRequired,
  resolveItemApprovalForVendor,
  resolveVendorProductApproval,
  REJECTION_REASON_MAX,
  REJECTION_REASON_MIN,
};

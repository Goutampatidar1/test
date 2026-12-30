const Notification = require("../../models/other/notification");
const { asyncHandler } = require("../../utils/asyncHandler");
const { assertObjectId } = require("../../utils/assertObjectId");
const AppError = require("../../utils/AppError");
const { getPagination } = require("../../utils/listQuery");
const { getPublicBaseUrl, toAbsoluteUploadUrl } = require("../../utils/mediaUrl");
const {
  listRecipientNotifications,
  markNotificationRead,
  markAllNotificationsRead,
  markBroadcastRead,
  markBroadcastsRead,
} = require("../../utils/appNotification");

function isEcomVendorBroadcast(doc) {
  const targets = Array.isArray(doc?.vendorTargetTypes)
    ? doc.vendorTargetTypes.map((item) => String(item).toLowerCase())
    : [];
  if (!targets.length) return true;
  return targets.includes("ecom");
}

function toPublicBroadcast(doc, baseUrl) {
  if (!doc) return null;
  return {
    _id: doc._id,
    type: "admin_broadcast",
    title: "Notification",
    message: doc.message || "",
    image: toAbsoluteUploadUrl(doc.image || "", baseUrl) || "",
    orderId: null,
    orderNumber: "",
    orderStatus: "",
    linkPath: "",
    isRead: false,
    metadata: { source: "admin", audienceType: "vendors", broadcastId: String(doc._id) },
    createdAt: doc.sentAt || doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

/** Hide admin broadcasts that were sent before this account registered. */
function isBroadcastForAccount(doc, accountCreatedAt) {
  if (!accountCreatedAt) return true;
  const sentAt = new Date(doc?.sentAt || doc?.createdAt || 0).getTime();
  const joinedAt = new Date(accountCreatedAt).getTime();
  if (Number.isNaN(sentAt) || Number.isNaN(joinedAt)) return true;
  return sentAt >= joinedAt;
}

exports.listNotifications = asyncHandler(async (req, res) => {
  res.status(200).json(await require("../../utils/vendorNotificationInbox").listVendorInbox("vendor", req.user, req.query, getPublicBaseUrl(req)));
});

exports.clearAllNotifications = asyncHandler(async (req, res) => {
  res.status(200).json(await require("../../utils/vendorNotificationInbox").clearVendorInbox("vendor", req.user));
});

exports.markNotificationRead = asyncHandler(async (req, res) => {
  const notificationId = String(req.params.notificationId || "").trim();
  if (!notificationId) throw new AppError("notificationId is required", 400);
  assertObjectId(notificationId, "Invalid notification id");

  try {
    const notification = await markNotificationRead("vendor", req.user._id, notificationId);
    return res.status(200).json({
      status: true,
      message: "Notification marked as read",
      data: [notification],
    });
  } catch (error) {
    if (error?.statusCode !== 404) throw error;
  }

  const broadcast = await Notification.findOne({
    _id: notificationId,
    audienceType: "vendors",
  }).lean();
  if (
    !broadcast ||
    !isEcomVendorBroadcast(broadcast) ||
    !isBroadcastForAccount(broadcast, req.user?.createdAt)
  ) {
    throw new AppError("Notification not found", 404);
  }

  const item = await markBroadcastRead("vendor", req.user._id, broadcast);
  return res.status(200).json({
    status: true,
    message: "Notification marked as read",
    data: [item],
  });
});

exports.markAllNotificationsRead = asyncHandler(async (req, res) => {
  const broadcasts = await Notification.find({
    audienceType: "vendors",
    status: "active",
    kind: { $ne: "announcement" },
  })
    .select("_id message audienceType vendorTargetTypes sentAt createdAt")
    .lean();

  const ecomBroadcasts = broadcasts
    .filter(isEcomVendorBroadcast)
    .filter((row) => isBroadcastForAccount(row, req.user?.createdAt));

  await markAllNotificationsRead("vendor", req.user._id);
  await markBroadcastsRead("vendor", req.user._id, ecomBroadcasts);

  return res.status(200).json({
    status: true,
    message: "All notifications marked as read",
    data: [{ success: true, unreadCount: 0 }],
    unreadCount: 0,
  });
});

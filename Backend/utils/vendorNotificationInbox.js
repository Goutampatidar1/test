const Inbox = require("../models/other/appNotification");
const Broadcast = require("../models/other/notification");
const { toPublicAppNotification } = require("./appNotification");
const { getPagination } = require("./listQuery");
const { toAbsoluteUploadUrl } = require("./mediaUrl");

async function snapshot(type, account) {
  const [inbox, broadcasts] = await Promise.all([
    Inbox.find({ recipientType: type, recipient: account._id }).lean(),
    Broadcast.find({ audienceType: "vendors", status: "active", kind: { $ne: "announcement" } }).lean(),
  ]);
  const target = type === "vendor" ? "ecom" : "venue";
  return { inbox, broadcasts: broadcasts.filter(row =>
    (!row.vendorTargetTypes?.length || row.vendorTargetTypes.includes(target)) &&
    (!account.createdAt || new Date(row.sentAt || row.createdAt) >= new Date(account.createdAt))) };
}

async function listVendorInbox(type, account, query, baseUrl) {
  const { inbox, broadcasts } = await snapshot(type, account);
  // Include tombstones in this set so cleared broadcasts cannot reappear.
  const seen = new Set(inbox.map(row => String(row.metadata?.broadcastId || "")));
  const items = inbox.filter(row => !row.deletedAt).map(toPublicAppNotification);
  for (const row of broadcasts) if (!seen.has(String(row._id))) items.push({
    _id: row._id, type: "admin_broadcast", title: "Notification", message: row.message || "",
    image: toAbsoluteUploadUrl(row.image || "", baseUrl) || "", orderId: null,
    orderNumber: "", orderStatus: "", linkPath: "", isRead: false,
    metadata: { source: "admin", audienceType: "vendors", broadcastId: String(row._id) },
    createdAt: row.sentAt || row.createdAt, updatedAt: row.updatedAt,
  });
  items.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  const unreadCount = items.filter(row => !row.isRead).length;
  const unreadOnly = String(query.unreadOnly || query.unread || "").toLowerCase() === "true";
  const visible = unreadOnly ? items.filter(row => !row.isRead) : items;
  const { page, limit, skip } = getPagination(query);
  return { status: true, message: "Notifications fetched", data: visible.slice(skip, skip + limit), unreadCount,
    pagination: { page, limit, total: visible.length, pages: Math.ceil(visible.length / limit) || 1 } };
}

async function clearVendorInbox(type, account) {
  const { inbox, broadcasts } = await snapshot(type, account);
  const deletedAt = new Date();
  // Only IDs captured above are cleared; notifications arriving afterwards survive.
  await Inbox.updateMany({ recipientType: type, recipient: account._id, _id: { $in: inbox.map(row => row._id) }, deletedAt: null },
    { $set: { deletedAt, isRead: true } });
  for (const row of broadcasts) await Inbox.updateOne({
    recipientType: type, recipient: account._id, "metadata.broadcastId": String(row._id),
  }, { $set: { deletedAt, isRead: true }, $setOnInsert: {
    recipientType: type, recipient: account._id, type: "admin_broadcast", title: "Notification",
    message: row.message || "Notification", metadata: { broadcastId: String(row._id), source: "admin" },
  } }, { upsert: true });
  return { status: true, message: "Notifications cleared successfully", unreadCount: 0 };
}
module.exports = { listVendorInbox, clearVendorInbox };

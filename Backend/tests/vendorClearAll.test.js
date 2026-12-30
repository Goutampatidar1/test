const test = require("node:test");
const assert = require("node:assert/strict");
const Inbox = require("../models/other/appNotification");
const Broadcast = require("../models/other/notification");
const { clearVendorInbox, listVendorInbox } = require("../utils/vendorNotificationInbox");

test("shop/service clear covers all pages, isolates both-mode inboxes, preserves concurrent arrivals and repeats safely", async context => {
  const rows = [];
  for (const type of ["vendor", "venueVendor"]) for (let i = 0; i < 135; i++) rows.push({ _id: `${type}-${i}`, recipientType: type, recipient: "both", isRead: false, createdAt: new Date() });
  rows.push({ _id: "other", recipientType: "vendor", recipient: "other", isRead: false });
  const broadcasts = [{ _id: "broadcast", vendorTargetTypes: [], createdAt: new Date(), message: "QA broadcast" }];
  const matches = (row, filter) => row.recipientType === filter.recipientType && row.recipient === filter.recipient;
  context.mock.method(Inbox, "find", filter => ({ lean: async () => rows.filter(row => matches(row, filter)).map(row => ({ ...row })) }));
  context.mock.method(Broadcast, "find", () => ({ lean: async () => broadcasts.map(row => ({ ...row })) }));
  let inject = true;
  context.mock.method(Inbox, "updateMany", async (filter, update) => {
    if (inject) { rows.push({ _id: "new", recipientType: "vendor", recipient: "both", isRead: false, createdAt: new Date() }); broadcasts.push({ _id: "new-broadcast", createdAt: new Date(), message: "New" }); inject = false; }
    for (const row of rows) if (matches(row, filter) && filter._id.$in.includes(row._id) && !row.deletedAt) Object.assign(row, update.$set);
  });
  context.mock.method(Inbox, "updateOne", async (filter, update) => {
    let row = rows.find(row => matches(row, filter) && row.metadata?.broadcastId === filter["metadata.broadcastId"]);
    if (!row) { row = { _id: `receipt-${rows.length}`, ...update.$setOnInsert }; rows.push(row); }
    Object.assign(row, update.$set);
  });
  assert.deepEqual(await clearVendorInbox("vendor", { _id: "both" }), { status: true, message: "Notifications cleared successfully", unreadCount: 0 });
  const remaining = await listVendorInbox("vendor", { _id: "both" }, {}, "");
  assert.equal(remaining.unreadCount, 2);
  assert.equal(remaining.pagination.total, 2);
  assert.ok(remaining.data.some(row => row._id === "new"));
  assert.equal(rows.find(row => row._id === "other").deletedAt, undefined);
  assert.equal((await listVendorInbox("venueVendor", { _id: "both" }, { page: 7, limit: 20 }, "")).pagination.total, 137);
  await clearVendorInbox("vendor", { _id: "both" });
  await clearVendorInbox("vendor", { _id: "both" });
  assert.equal((await listVendorInbox("vendor", { _id: "both" }, {}, "")).unreadCount, 0);
  await clearVendorInbox("venueVendor", { _id: "both" });
  assert.equal((await listVendorInbox("venueVendor", { _id: "both" }, { page: 7 }, "")).pagination.total, 0);
});

test("vendor clear endpoints reject unauthenticated requests", async context => {
  const app = require("express")();
  app.use("/vendor", require("../routes/vendorRoutes/notificationRoutes"));
  app.use("/venue-vendor", require("../routes/venueVendorRoutes/notificationRoutes"));
  app.use((err, req, res, next) => res.status(err.statusCode || 500).json({ message: err.message }));
  const server = app.listen(0, "127.0.0.1");
  await new Promise(resolve => server.once("listening", resolve));
  context.after(() => new Promise(resolve => server.close(resolve)));
  for (const type of ["vendor", "venue-vendor"]) assert.equal((await fetch(`http://127.0.0.1:${server.address().port}/${type}/notifications/clear-all`, { method: "DELETE" })).status, 401);
});

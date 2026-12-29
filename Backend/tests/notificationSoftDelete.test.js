const test = require("node:test");
const assert = require("node:assert/strict");
const N = require("../models/other/appNotification");
const { deleteRecipientNotifications, listRecipientNotifications } = require("../utils/appNotification");

test("notification removal and listing are scoped to the recipient and ignore soft deleted rows", async context => {
  context.mock.method(N, "updateMany", async (filter, update) => {
    assert.equal(filter.recipient, "qa-user"); assert.equal(filter.recipientType, "user");
    assert.equal(filter.deletedAt, null); assert.ok(update.$set.deletedAt instanceof Date);
    return { matchedCount: filter._id === "foreign" ? 0 : 1, modifiedCount: 1 };
  });
  await assert.rejects(() => deleteRecipientNotifications("user", "qa-user", "foreign"), { statusCode: 404 });
  assert.equal((await deleteRecipientNotifications("user", "qa-user")).deletedCount, 1);
  context.mock.method(N, "find", filter => {
    assert.equal(filter.deletedAt, null);
    const q = { sort() { return this; }, skip() { return this; }, limit() { return this; }, lean: async () => [] }; return q;
  });
  context.mock.method(N, "countDocuments", async filter => { assert.equal(filter.deletedAt, null); return 0; });
  const result = await listRecipientNotifications("user", "qa-user");
  assert.equal(result.notifications.length, 0); assert.equal(result.unreadCount, 0);
});

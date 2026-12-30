const test = require("node:test");
const assert = require("node:assert/strict");
test("restoring app pages inserts only missing defaults and preserves existing edits", async context => {
  const Page = require("../models/bussiness/page");
  const rows = new Map([["vendor/privacy-policy", { content: "Custom policy", updatedAt: "unchanged" }]]);
  context.mock.method(Page, "updateOne", async (filter, update, options) => {
    assert.equal(update.$set, undefined);
    assert.equal(options.timestamps, false);
    const key = `${filter.app}/${filter.slug}`;
    if (rows.has(key)) return { upsertedCount: 0 };
    rows.set(key, update.$setOnInsert);
    return { upsertedCount: 1 };
  });
  const { restoreMissingStaticPages } = require("../utils/restoreStaticPages");
  assert.ok((await restoreMissingStaticPages()).created > 0);
  assert.deepEqual(rows.get("vendor/privacy-policy"), { content: "Custom policy", updatedAt: "unchanged" });
  assert.equal((await restoreMissingStaticPages()).created, 0);
  assert.ok([...rows.keys()].some(key => key.startsWith("delivery/")));
  assert.ok([...rows.keys()].every(key => !key.startsWith("user/")));
});

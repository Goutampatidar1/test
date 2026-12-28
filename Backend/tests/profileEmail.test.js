const test = require("node:test");
const assert = require("node:assert/strict");
const User = require("../models/entity/user");
const { updateMe } = require("../controllers/userControllers/authController");

async function updateError(body) {
  return new Promise((resolve) => updateMe({ body, user: { _id: "qa" } }, {}, resolve));
}
test("profile rejects malformed emails before saving", async (context) => {
  context.mock.method(User, "findById", async () => ({ _id: "qa" }));
  for (const email of ["not-an-email", { invalid: true }, "a@b"]) {
    const error = await updateError({ email });
    assert.match(error.message, /Invalid email/);
    assert.equal(error.statusCode, 400);
  }
});
test("profile prevents using another account's email", async (context) => {
  context.mock.method(User, "findById", async () => ({ _id: "qa" }));
  context.mock.method(User, "findOne", async (filter) => {
    assert.equal(filter.email, "used@example.test");
    assert.deepEqual(filter._id, { $ne: "qa" });
    return { _id: "other" };
  });
  const error = await updateError({ email: " USED@example.test " });
  assert.equal(error.statusCode, 409);
});

const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const User = require("../models/entity/user");
const service = require("../utils/referrals");

test("referral settings start disabled and require a funded campaign", () => {
  assert.equal(service.DEFAULTS.enabled, false);
  assert.equal(service.DEFAULTS.referrerReward, 0);
  assert.throws(() => service.validateSettings({ enabled: true }), /positive reward/);
  assert.equal(service.validateSettings({ enabled: true, referrerReward: 25, inviteeReward: 0 }).enabled, true);
  for (const value of [-1, Infinity, "25", 0.001]) {
    assert.throws(() => service.validateSettings({ referrerReward: value }));
  }
  assert.throws(() => service.validateSettings({ attributionWindowDays: 0 }), /Invalid/);
  assert.throws(() => service.validateSettings({ terms: "x".repeat(5001) }), /Terms/);
  assert.throws(() => service.validateSettings({ firstEnabledAt: new Date() }), /Unknown/);
});

test("referral codes and member history preserve identity privacy", () => {
  assert.equal(service.normalizeCode(" abcdef1234 "), "ABCDEF1234");
  assert.equal(service.normalizeCode("<script>"), "");
  assert.deepEqual(service.maskPerson({ name: "Synthetic Member", phone: "9000000123" }), { name: "S***", phone: "******0123" });
  const user = new User({ name: "Synthetic", phone: "9000000000" });
  assert.equal(user.referralWalletReceipts, undefined);
  assert.equal(user.referralPhoneVerifiedAt, undefined);
  assert.equal(User.schema.path("referralWalletReceipts").options.select, false);
  assert.equal(User.schema.path("referralPhoneVerifiedAt").options.select, false);
});

test("referral customer and administration routes require authenticated roles", async (context) => {
  const app = express();
  app.use("/user", require("../routes/userRoutes/referralRoutes"));
  app.use("/admin", require("../routes/adminRoutes/referralRoutes"));
  app.use((error, req, res, next) => res.status(error.statusCode || 500).json({ message: error.message }));
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  context.after(() => new Promise((resolve) => server.close(resolve)));
  for (const url of ["/user", "/user/history", "/admin", "/admin/settings"]) {
    assert.equal((await fetch(`http://127.0.0.1:${server.address().port}${url}`)).status, 401);
  }
});

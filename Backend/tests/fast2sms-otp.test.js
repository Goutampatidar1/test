/**
 * Fast2SMS OTP delivery + admin SMS settings — offline (no database, no real SMS): `npm test`.
 * Mounts the real user-auth and admin-misc routers; Mongoose model methods are replaced by an
 * in-memory store and Fast2SMS is mocked by intercepting fetch() to its URL.
 */
process.env.NODE_ENV = "test";
delete process.env.EXPOSE_OTP_IN_RESPONSE;

const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("crypto");
const timers = require("node:timers/promises");
const express = require("express");
const mongoose = require("mongoose");

const { User, Admin } = require("../models");
const PhoneOtp = require("../models/other/phoneOtp");
const SmsSetting = require("../models/other/smsSetting");
const { signAccessToken } = require("../utils/jwt");
const smsGateway = require("../utils/smsGateway");

// ---------------------------------------------------------------- in-memory model stubs
function query(producer) {
  const q = {
    select: () => q,
    lean: () => q,
    then: (resolve, reject) => Promise.resolve().then(producer).then(resolve, reject),
  };
  return q;
}
const clone = (v) => (v == null ? null : structuredClone(v));
function matches(doc, filter = {}) {
  return Object.entries(filter).every(([k, v]) => {
    if (v && typeof v === "object" && "$ne" in v) return doc[k] !== v.$ne;
    return String(doc[k]) === String(v);
  });
}

const store = { users: [], otps: [], sms: null };

PhoneOtp.findOne = (filter) => query(() => clone(store.otps.find((r) => matches(r, filter)) || null));
PhoneOtp.findOneAndUpdate = (filter, update) =>
  query(() => {
    let rec = store.otps.find((r) => matches(r, filter));
    if (!rec) {
      rec = { _id: new mongoose.Types.ObjectId().toString(), verified: false };
      store.otps.push(rec);
    }
    if (update.$set || update.$unset) {
      Object.assign(rec, update.$set || {});
      for (const key of Object.keys(update.$unset || {})) delete rec[key];
    } else {
      Object.assign(rec, update);
    }
    rec.updatedAt = new Date();
    return clone(rec);
  });
PhoneOtp.deleteOne = (filter) =>
  query(() => {
    store.otps = store.otps.filter((r) => !matches(r, filter));
  });
PhoneOtp.deleteMany = PhoneOtp.deleteOne;

function makeUser(fields) {
  const doc = { _id: new mongoose.Types.ObjectId(), status: "active", ...fields };
  doc.save = async () => doc;
  doc.toObject = () => ({ ...doc });
  return doc;
}
User.findOne = (filter) => query(() => store.users.find((u) => matches(u, filter)) || null);

const { Vendor, VenueVendor } = require("../models");
function phoneFilterMatch(account, filter = {}) {
  for (const field of ["phone", "phoneCanonical"]) {
    const v = filter[field];
    if (v === undefined) continue;
    if (v && typeof v === "object" && Array.isArray(v.$in)) return v.$in.includes(account[field] ?? account.phone);
    return String(account[field] ?? account.phone) === String(v);
  }
  return false;
}
store.vendors = [];
store.venueVendors = [];
Vendor.findOne = (filter) => query(() => store.vendors.find((a) => phoneFilterMatch(a, filter)) || null);
VenueVendor.findOne = (filter) => query(() => store.venueVendors.find((a) => phoneFilterMatch(a, filter)) || null);
PhoneOtp.updateOne = (filter, update) => PhoneOtp.findOneAndUpdate(filter, update);

const ADMIN_ID = new mongoose.Types.ObjectId();
Admin.findById = (id) => query(() => (String(id) === String(ADMIN_ID) ? { _id: ADMIN_ID, status: "active" } : null));

SmsSetting.findOne = () => query(() => clone(store.sms));
SmsSetting.findOneAndUpdate = (filter, update) =>
  query(() => {
    if (!store.sms) {
      store.sms = { key: "default", provider: "fast2sms", route: "dlt", api_key: "", sender_id: "DPHUBM", message_id: "204281" };
    }
    Object.assign(store.sms, update.$set || {});
    store.sms.updatedAt = new Date();
    return clone(store.sms);
  });

// ---------------------------------------------------------------- Fast2SMS fetch mock
const realFetch = globalThis.fetch;
const smsCalls = [];
let fast2smsResponder = () => ({ status: 200, body: { return: true, request_id: "req-ok", message: ["SMS sent successfully."] } });

globalThis.fetch = async (url, init = {}) => {
  if (![smsGateway.FAST2SMS_URL, smsGateway.SMART_OTP_URL].includes(String(url))) return realFetch(url, init);
  const call = { url, headers: init.headers, body: JSON.parse(init.body), signal: init.signal };
  smsCalls.push(call);
  const out = await fast2smsResponder(call);
  return new Response(JSON.stringify(out.body), { status: out.status, headers: { "Content-Type": "application/json" } });
};

// ---------------------------------------------------------------- log capture (no key / OTP leaks)
const logLines = [];
for (const level of ["log", "info", "warn", "error"]) {
  const original = console[level];
  console[level] = (...args) => {
    logLines.push(args.map(String).join(" "));
    if (level !== "log" && level !== "info") original.apply(console, args);
  };
}

// ---------------------------------------------------------------- app under test
const { errorHandler } = require("../middleware/errorHandler");
const app = express();
app.use(express.json());
app.use("/api/user/auth", require("../routes/userRoutes/authRoutes"));
app.use("/api/admin/misc", require("../routes/adminRoutes/miscRoutes"));
app.use("/api/vendor/auth", require("../routes/vendorRoutes/authRoutes"));
app.use("/api/vendor-panel/auth", require("../routes/vendorPanelRoutes/authRoutes"));
app.use("/api/venue-vendor/auth", require("../routes/venueVendorRoutes/authRoutes"));
app.use(errorHandler);

let baseUrl;
let server;
test.before(async () => {
  server = app.listen(0);
  await new Promise((r) => server.once("listening", r));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => server.close());

// Exercise real routing and provider deadlines without intentional wall-clock waits.
test.beforeEach((context) => context.mock.method(timers, "setTimeout", async () => {}));

const ADMIN_TOKEN = signAccessToken({ sub: ADMIN_ID.toString(), role: "admin" });
const KEY_1 = "testKeyOne_AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
const KEY_2 = "testKeyTwo_BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB";
const PHONE = "7974453185";

async function call(method, path, body, token) {
  const res = await realFetch(`${baseUrl}${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, text, json: text ? JSON.parse(text) : null };
}

function resetState({ key = KEY_1 } = {}) {
  store.users = [];
  store.vendors = [];
  store.venueVendors = [];
  store.otps = [];
  store.sms = key ? { key: "default", api_key: key, sender_id: "DPHUBM", message_id: "204281" } : null;
  smsCalls.length = 0;
  fast2smsResponder = () => ({ status: 200, body: { return: true, request_id: "req-ok", message: ["SMS sent successfully."] } });
}

function withRandomInt(value, fn) {
  const original = crypto.randomInt;
  crypto.randomInt = (minimum, maximum) => minimum === 0 && maximum === 10000
    ? value : original(minimum, maximum);
  return Promise.resolve(fn()).finally(() => {
    crypto.randomInt = original;
  });
}

/** Pretend the last successful send happened longer ago than the resend cooldown. */
function ageOtpRecords(ms) {
  for (const r of store.otps) r.updatedAt = new Date(Date.now() - ms);
}

// ================================================================ admin settings
test("admin SMS settings: requires admin auth", async () => {
  resetState();
  assert.equal((await call("GET", "/api/admin/misc/sms-settings")).status, 401);
  assert.equal((await call("PATCH", "/api/admin/misc/sms-settings", { api_key: KEY_2 })).status, 401);
  assert.equal(store.sms.api_key, KEY_1);
});

test("admin SMS settings: defaults DPHUBM / 204281 before anything is saved", async () => {
  resetState({ key: null });
  const res = await call("GET", "/api/admin/misc/sms-settings", null, ADMIN_TOKEN);
  assert.equal(res.status, 200);
  assert.deepEqual(
    { ...res.json.data, updatedAt: undefined },
    { provider: "fast2sms", route: "dlt", sender_id: "DPHUBM", message_id: "204281", api_key_configured: false, updatedAt: undefined }
  );
});

test("admin SMS settings: save, read without key, blank keeps key, rotate", async () => {
  resetState({ key: null });

  const saved = await call(
    "PATCH",
    "/api/admin/misc/sms-settings",
    { api_key: `  ${KEY_1}  `, sender_id: "dphubm", message_id: "204281" },
    ADMIN_TOKEN
  );
  assert.equal(saved.status, 200);
  assert.equal(store.sms.api_key, KEY_1, "key trimmed and stored server-side");
  assert.equal(store.sms.sender_id, "DPHUBM");
  assert.equal(saved.json.data.api_key_configured, true);
  assert.ok(!saved.text.includes(KEY_1), "save response must not echo the key");
  assert.ok(!("api_key" in saved.json.data));

  const read = await call("GET", "/api/admin/misc/sms-settings", null, ADMIN_TOKEN);
  assert.ok(!read.text.includes(KEY_1), "settings read must not return the key");
  assert.equal(read.json.data.api_key_configured, true);

  const blank = await call("PATCH", "/api/admin/misc/sms-settings", { api_key: "", message_id: "204281" }, ADMIN_TOKEN);
  assert.equal(blank.status, 200);
  assert.equal(store.sms.api_key, KEY_1, "blank submission preserves the existing key");
  const omitted = await call("PATCH", "/api/admin/misc/sms-settings", { sender_id: "DPHUBM" }, ADMIN_TOKEN);
  assert.equal(omitted.status, 200);
  assert.equal(store.sms.api_key, KEY_1, "omitted key preserves the existing key");

  const rotated = await call("PATCH", "/api/admin/misc/sms-settings", { api_key: KEY_2 }, ADMIN_TOKEN);
  assert.equal(rotated.status, 200);
  assert.equal(store.sms.api_key, KEY_2);
  assert.ok(!rotated.text.includes(KEY_2));

  // The rotated key is what the next OTP send uses.
  store.users.push(makeUser({ phone: PHONE, name: "Test" }));
  const send = await call("POST", "/api/user/auth/otp/send", { phone: PHONE, purpose: "login" });
  assert.equal(send.status, 200);
  assert.equal(smsCalls.at(-1).headers.authorization, KEY_2);
});

test("admin SMS settings: validation, and the model never selects the key by default", async () => {
  resetState();
  assert.equal((await call("PATCH", "/api/admin/misc/sms-settings", { sender_id: "DP1" }, ADMIN_TOKEN)).status, 400);
  assert.equal((await call("PATCH", "/api/admin/misc/sms-settings", { message_id: "20428a" }, ADMIN_TOKEN)).status, 400);
  assert.equal((await call("PATCH", "/api/admin/misc/sms-settings", { api_key: "short" }, ADMIN_TOKEN)).status, 400);
  assert.equal(store.sms.api_key, KEY_1);
  assert.equal(SmsSetting.schema.path("api_key").options.select, false);
});

// ================================================================ customer OTP flows
test("Smart OTP uses the shopper template and keeps the code tied to registration", async (t) => {
  resetState();
  const previous = process.env.FAST2SMS_SHOPPER_OTP_ID;
  process.env.FAST2SMS_SHOPPER_OTP_ID = "shopper-test-template";
  t.after(() => {
    if (previous === undefined) delete process.env.FAST2SMS_SHOPPER_OTP_ID;
    else process.env.FAST2SMS_SHOPPER_OTP_ID = previous;
  });
  const response = await withRandomInt(42, () =>
    call("POST", "/api/user/auth/otp/send", { phone: PHONE, purpose: "register" })
  );
  assert.equal(response.status, 200);
  assert.equal(smsCalls[0].url, smsGateway.SMART_OTP_URL);
  assert.equal(smsCalls[0].headers.authorization, KEY_1);
  assert.deepEqual(smsCalls[0].body, {
    mobile: PHONE, otp_id: "shopper-test-template", otp: "0042", otp_length: 4, otp_expiry: 5,
  });
  const verified = await call("POST", "/api/user/auth/otp/verify", {
    phone: PHONE, otp: "0042", purpose: "register",
  });
  assert.equal(verified.status, 200);
  assert.ok(verified.json.data[0].registrationToken);
});

test("login: send uses the exact Fast2SMS DLT request, keeps leading zeros, and verify accepts that OTP", async () => {
  resetState();
  store.users.push(makeUser({ phone: PHONE, name: "Test" }));

  const send = await withRandomInt(42, () =>
    call("POST", "/api/user/auth/otp/send", { phone: "+91 79744 53185", purpose: "login" })
  );
  assert.equal(send.status, 200);
  assert.equal(send.json.status, true);
  assert.equal(send.json.data[0].otp, undefined, "OTP must not be in a non-dev response");
  assert.ok(!send.text.includes("0042"));

  assert.equal(smsCalls.length, 1);
  assert.deepEqual(smsCalls[0].body, {
    route: "dlt",
    sender_id: "DPHUBM",
    message: 204281,
    variables_values: "0042",
    numbers: PHONE,
  });
  assert.equal(smsCalls[0].headers.authorization, KEY_1);
  assert.equal(smsCalls[0].headers["Content-Type"], "application/json");
  assert.equal(smsCalls[0].headers.Accept, "application/json");

  assert.equal((await call("POST", "/api/user/auth/otp/verify", { phone: PHONE, otp: "42", purpose: "login" })).status, 400);
  const verify = await call("POST", "/api/user/auth/otp/verify", { phone: PHONE, otp: "0042", purpose: "login" });
  assert.equal(verify.status, 200);
  assert.equal(verify.json.message, "Login successful");
  assert.ok(verify.json.data[0].token);
});

test("resend: blocked for 30s after a successful send, then the new OTP replaces the old one", async () => {
  resetState();
  store.users.push(makeUser({ phone: PHONE, name: "Test" }));

  await withRandomInt(1111, () => call("POST", "/api/user/auth/otp/send", { phone: PHONE, purpose: "login" }));
  const tooSoon = await call("POST", "/api/user/auth/otp/send", { phone: PHONE, purpose: "login" });
  assert.equal(tooSoon.status, 429);
  assert.equal(tooSoon.json.code, "OTP_RESEND_COOLDOWN");
  assert.equal(smsCalls.length, 1, "no SMS during cooldown");

  ageOtpRecords(31 * 1000);
  const resend = await withRandomInt(2222, () => call("POST", "/api/user/auth/otp/send", { phone: PHONE, purpose: "login" }));
  assert.equal(resend.status, 200);
  assert.equal(smsCalls.at(-1).body.variables_values, "2222");

  assert.equal((await call("POST", "/api/user/auth/otp/verify", { phone: PHONE, otp: "1111", purpose: "login" })).status, 400);
  assert.equal((await call("POST", "/api/user/auth/otp/verify", { phone: PHONE, otp: "2222", purpose: "login" })).status, 200);
});

test("register: send + verify issues a registration token from the SMS OTP", async () => {
  resetState();
  const send = await withRandomInt(507, () => call("POST", "/api/user/auth/otp/send", { phone: PHONE, purpose: "register" }));
  assert.equal(send.status, 200);
  assert.equal(smsCalls[0].body.variables_values, "0507");

  const verify = await call("POST", "/api/user/auth/otp/verify", { phone: PHONE, otp: "0507", purpose: "register" });
  assert.equal(verify.status, 200);
  assert.equal(verify.json.data[0].otpVerified, true);
  assert.ok(verify.json.data[0].registrationToken);

  // A verified registration session does not trigger the resend cooldown.
  assert.equal((await call("POST", "/api/user/auth/otp/send", { phone: PHONE, purpose: "register" })).status, 200);
});

test("missing settings: 503, nothing saved, no Fast2SMS call", async () => {
  resetState({ key: null });
  const res = await call("POST", "/api/user/auth/otp/send", { phone: PHONE, purpose: "register" });
  assert.equal(res.status, 503);
  assert.equal(res.json.code, "SMS_NOT_CONFIGURED");
  assert.equal(smsCalls.length, 0);
  assert.equal(store.otps.length, 0);
});

test("provider rejection: 502, no OTP saved, and an immediate retry is not blocked", async () => {
  resetState();
  fast2smsResponder = () => ({ status: 401, body: { return: false, status_code: 412, message: "Invalid Authentication, Check Authorization Key" } });
  const rejected = await call("POST", "/api/user/auth/otp/send", { phone: PHONE, purpose: "register" });
  assert.equal(rejected.status, 502);
  assert.equal(rejected.json.code, "SMS_SEND_FAILED");
  assert.equal(store.otps.length, 0);

  fast2smsResponder = () => ({ status: 200, body: { return: false, status_code: 996, message: "DLT template mismatch" } });
  assert.equal((await call("POST", "/api/user/auth/otp/send", { phone: PHONE, purpose: "register" })).status, 502, "HTTP 200 with return:false is still a failure");
  assert.equal(store.otps.length, 0);

  fast2smsResponder = () => ({ status: 200, body: { return: true, request_id: "r2", message: ["SMS sent successfully."] } });
  const retry = await withRandomInt(9876, () => call("POST", "/api/user/auth/otp/send", { phone: PHONE, purpose: "register" }));
  assert.equal(retry.status, 200);
  assert.equal(store.otps.length, 1);
  assert.equal((await call("POST", "/api/user/auth/otp/verify", { phone: PHONE, otp: "9876", purpose: "register" })).status, 200);
});

test("network failure / abort: 502/504 through the API, nothing saved", async () => {
  resetState();
  fast2smsResponder = () => {
    throw Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED" });
  };
  const failed = await call("POST", "/api/user/auth/otp/send", { phone: PHONE, purpose: "register" });
  assert.equal(failed.status, 502);

  fast2smsResponder = () => {
    throw Object.assign(new Error("aborted"), { name: "AbortError" });
  };
  const aborted = await call("POST", "/api/user/auth/otp/send", { phone: PHONE, purpose: "register" });
  assert.equal(aborted.status, 504);
  assert.equal(aborted.json.code, "SMS_TIMEOUT");
  assert.equal(store.otps.length, 0);
});

test("timeout: a hung Fast2SMS request is aborted after SEND_TIMEOUT_MS", async (t) => {
  resetState();
  t.mock.timers.enable({ apis: ["setTimeout"] });
  fast2smsResponder = (c) =>
    new Promise((_, reject) => {
      c.signal.addEventListener("abort", () => reject(Object.assign(new Error("aborted"), { name: "AbortError" })));
    });
  const pending = smsGateway.sendOtpSms(PHONE, "1234");
  await new Promise((r) => setImmediate(r));
  await new Promise((r) => setImmediate(r));
  t.mock.timers.tick(smsGateway.MAX_SEND_DELAY_MS);
  await new Promise((r) => setImmediate(r));
  await new Promise((r) => setImmediate(r));
  assert.equal(smsCalls.length, 1);
  t.mock.timers.tick(smsGateway.SEND_TIMEOUT_MS);
  await assert.rejects(pending, (err) => err.statusCode === 504 && err.errorCode === "SMS_TIMEOUT");
});

test("demo fixed-OTP numbers do not send SMS", async () => {
  resetState();
  const res = await call("POST", "/api/user/auth/otp/send", { phone: "7878545478", purpose: "register" });
  assert.equal(res.status, 200);
  assert.equal(smsCalls.length, 0);
});

// ================================================================ vendor OTP flows
const EXPECTED_DLT = (otp) => ({ route: "dlt", sender_id: "DPHUBM", message: 204281, variables_values: otp, numbers: PHONE });
const approvedAccount = (extra = {}) => ({
  _id: new mongoose.Types.ObjectId(),
  phone: PHONE,
  name: "Vendor Test",
  status: "active",
  approvalStatus: "approved",
  ...extra,
});

test("vendor app: register OTP is sent by SMS (leading zeros kept) and not returned", async () => {
  resetState();
  const res = await withRandomInt(310, () =>
    call("POST", "/api/vendor/auth/otp/send", { phone: PHONE, purpose: "vendor_register" })
  );
  assert.equal(res.status, 200, res.text);
  assert.equal(res.json.data[0].otp, undefined);
  assert.deepEqual(smsCalls[0].body, EXPECTED_DLT("0310"));
  assert.equal(store.otps[0].otp, "0310", "stored OTP equals the SMS OTP");
});

test("vendor app: login OTP for an approved vendor is sent; unknown number sends nothing", async () => {
  resetState();
  assert.equal((await call("POST", "/api/vendor/auth/otp/send", { phone: PHONE, purpose: "vendor_login" })).status, 404);
  assert.equal(smsCalls.length, 0);

  store.vendors.push(approvedAccount());
  const res = await withRandomInt(4321, () => call("POST", "/api/vendor/auth/otp/send", { phone: PHONE, purpose: "login" }));
  assert.equal(res.status, 200, res.text);
  assert.deepEqual(smsCalls[0].body, EXPECTED_DLT("4321"));
});

test("vendor app: provider rejection returns 502 and saves no OTP", async () => {
  resetState();
  fast2smsResponder = () => ({ status: 200, body: { return: false, status_code: 412, message: "Invalid Authentication" } });
  const res = await call("POST", "/api/vendor/auth/otp/send", { phone: PHONE, purpose: "vendor_register" });
  assert.equal(res.status, 502);
  assert.equal(store.otps.length, 0);
});

test("vendor panel: register send + verify uses the SMS OTP; failed send does not start cooldown", async () => {
  resetState({ key: null });
  const missing = await call("POST", "/api/vendor-panel/auth/register/otp/send", { phone: PHONE, vendorPanelType: "ecom" });
  assert.equal(missing.status, 503);
  assert.equal(store.otps.length, 0);

  resetState();
  const res = await withRandomInt(77, () =>
    call("POST", "/api/vendor-panel/auth/register/otp/send", { phone: PHONE, vendorPanelType: "ecom" })
  );
  assert.equal(res.status, 200, res.text);
  assert.equal(res.json.data[0].otp, undefined);
  assert.deepEqual(smsCalls[0].body, EXPECTED_DLT("0077"));

  const verify = await call("POST", "/api/vendor-panel/auth/register/otp/verify", { phone: PHONE, otp: "0077" });
  assert.equal(verify.status, 200, verify.text);
  assert.equal(verify.json.data[0].otpVerified, true);
});

test("vendor panel: login OTP is sent by SMS", async () => {
  resetState();
  store.vendors.push(approvedAccount());
  const res = await withRandomInt(5555, () => call("POST", "/api/vendor-panel/auth/otp/send", { phone: PHONE }));
  assert.equal(res.status, 200, res.text);
  assert.deepEqual(smsCalls[0].body, EXPECTED_DLT("5555"));
  assert.equal((await call("POST", "/api/vendor-panel/auth/otp/send", { phone: PHONE })).status, 429, "existing cooldown still applies");
  assert.equal(smsCalls.length, 1);
});

test("venue vendor: login OTP is sent by SMS; timeout-style failure saves nothing", async () => {
  resetState();
  store.venueVendors.push(approvedAccount());
  fast2smsResponder = () => {
    throw Object.assign(new Error("aborted"), { name: "AbortError" });
  };
  const failed = await call("POST", "/api/venue-vendor/auth/otp/send", { phone: PHONE });
  assert.equal(failed.status, 504);
  assert.equal(store.otps.length, 0);

  fast2smsResponder = () => ({ status: 200, body: { return: true, request_id: "rv", message: ["SMS sent successfully."] } });
  const res = await withRandomInt(6060, () => call("POST", "/api/venue-vendor/auth/otp/send", { phone: PHONE }));
  assert.equal(res.status, 200, res.text);
  assert.equal(res.json.otp, undefined);
  assert.deepEqual(smsCalls.at(-1).body, EXPECTED_DLT("6060"));
});

test("vendor demo fixed-OTP number does not send SMS", async () => {
  resetState();
  const res = await call("POST", "/api/vendor/auth/otp/send", { phone: "7878545478", purpose: "vendor_register" });
  assert.equal(res.status, 200, res.text);
  assert.equal(smsCalls.length, 0);
});

test("customer OTPs send without a deliberate wait and OTP expiry starts after delivery is accepted", async (context) => {
  context.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  context.mock.method(timers, "setTimeout", async (delay) => context.mock.timers.tick(delay));
  const requests = [
    ["/api/user/auth/otp/send", { phone: PHONE, purpose: "register" }],
    ["/api/vendor/auth/otp/send", { phone: PHONE, purpose: "vendor_register" }],
    ["/api/vendor-panel/auth/register/otp/send", { phone: PHONE, vendorPanelType: "ecom" }],
    ["/api/vendor-panel/auth/otp/send", { phone: PHONE }],
    ["/api/venue-vendor/auth/otp/send", { phone: PHONE }],
  ];
  for (const [path, body] of requests) {
    resetState();
    if (path === "/api/vendor-panel/auth/otp/send") store.vendors.push(approvedAccount());
    if (path === "/api/venue-vendor/auth/otp/send") store.venueVendors.push(approvedAccount());
    fast2smsResponder = () => {
      context.mock.timers.tick(250);
      return { status: 200, body: { return: true, request_id: "expiry-offline" } };
    };
    const startedAt = Date.now();
    const response = await call("POST", path, body);
    assert.equal(response.status, 200, response.text);
    const elapsed = Date.now() - startedAt;
    if (path === "/api/user/auth/otp/send") {
      assert.equal(elapsed, 250, "customer OTP waits only for the SMS provider");
    } else {
      assert.ok(elapsed >= smsGateway.MIN_SEND_DELAY_MS + 250, path);
    }
    assert.equal(new Date(store.otps[0].otpExpire).getTime() - Date.now(), require("../utils/otp").OTP_TTL_MS, path);
  }
});

test("logs never contain the API key or OTPs", () => {
  const joined = logLines.join("\n");
  for (const secret of [KEY_1, KEY_2, "0042", "1111", "2222", "0507", "9876", "0310", "4321", "0077", "5555", "6060"]) {
    assert.ok(!joined.includes(secret), `log leaked ${secret.slice(0, 8)}…`);
  }
  assert.ok(joined.includes("******3185"), "logs use the masked phone");
});

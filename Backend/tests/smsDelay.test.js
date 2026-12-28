process.env.NODE_ENV = "test";

const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const timers = require("node:timers/promises");
const SmsSetting = require("../models/other/smsSetting");
const gateway = require("../utils/smsGateway");

const PHONE = "7974453185";
const OTHER_PHONE = "7984453185";
const accepted = () => new Response(JSON.stringify({ return: true, request_id: "offline" }));
const flush = async () => {
  await new Promise((resolve) => setImmediate(resolve));
  await new Promise((resolve) => setImmediate(resolve));
};

test.beforeEach((context) => {
  context.mock.method(SmsSetting, "findOne", () => ({
    select: () => ({ lean: async () => ({ api_key: "synthetic-offline-test-key" }) }),
  }));
  context.mock.method(timers, "setTimeout", async () => {});
  context.mock.method(crypto, "randomInt", () => gateway.MIN_SEND_DELAY_MS);
  context.mock.method(globalThis, "fetch", async () => accepted());
  context.mock.method(console, "log", () => {});
  context.mock.method(console, "error", () => {});
});

test("SMS delay uses cryptographic inclusive 21-40 second bounds before either provider", async (context) => {
  const events = [];
  context.mock.method(crypto, "randomInt", (minimum, maximum) => {
    assert.equal(minimum, 21000);
    assert.equal(maximum, 40001);
    return events.length === 0 ? minimum : maximum - 1;
  });
  context.mock.method(timers, "setTimeout", async (delay) => events.push(delay));
  context.mock.method(globalThis, "fetch", async (url) => {
    events.push(url);
    return accepted();
  });
  await gateway.sendOtpSms(PHONE, "1234");
  await gateway.sendOtpSms(PHONE, "1234", { smartTemplateId: "synthetic-template" });
  assert.deepEqual(events, [21000, gateway.FAST2SMS_URL, 40000, gateway.SMART_OTP_URL]);
});

test("same phone is blocked while waiting and sending, other phones remain independent", async (context) => {
  let releaseDelay;
  let releaseProvider;
  context.mock.method(timers, "setTimeout", () => new Promise((resolve) => { releaseDelay = resolve; }));
  context.mock.method(globalThis, "fetch", () => new Promise((resolve) => { releaseProvider = resolve; }));
  const pending = gateway.sendOtpSms(PHONE, "1234");
  await flush();
  await assert.rejects(gateway.sendOtpSms(PHONE, "2345"), { statusCode: 429, errorCode: "SMS_IN_PROGRESS" });
  assert.equal(globalThis.fetch.mock.callCount(), 0);
  context.mock.method(timers, "setTimeout", async () => {});
  context.mock.method(globalThis, "fetch", async () => accepted());
  assert.equal((await gateway.sendOtpSms(OTHER_PHONE, "4567")).accepted, true);
  context.mock.method(globalThis, "fetch", () => new Promise((resolve) => { releaseProvider = resolve; }));
  releaseDelay();
  await flush();
  await assert.rejects(gateway.sendOtpSms(PHONE, "2345"), { statusCode: 429, errorCode: "SMS_IN_PROGRESS" });
  releaseProvider(accepted());
  await pending;
  context.mock.method(timers, "setTimeout", async () => {});
  context.mock.method(globalThis, "fetch", async () => accepted());
  await Promise.all([gateway.sendOtpSms(PHONE, "3456"), gateway.sendOtpSms(OTHER_PHONE, "4567")]);
});

test("the full provider timeout starts only after the outgoing delay", async (context) => {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  context.mock.method(crypto, "randomInt", () => 40000);
  let providerSignal;
  context.mock.method(globalThis, "fetch", async (_url, options) => {
    providerSignal = options.signal;
    return new Promise((_resolve, reject) => {
      providerSignal.addEventListener("abort", () => reject(Object.assign(new Error("aborted"), { name: "AbortError" })));
    });
  });
  const pending = gateway.sendOtpSms(PHONE, "1234");
  const rejected = assert.rejects(pending, { statusCode: 504, errorCode: "SMS_TIMEOUT" });
  await flush();
  context.mock.timers.tick(39999);
  await flush();
  assert.equal(providerSignal, undefined);
  context.mock.timers.tick(1);
  await flush();
  assert.equal(providerSignal.aborted, false);
  context.mock.timers.tick(9999);
  await flush();
  assert.equal(providerSignal.aborted, false);
  context.mock.timers.tick(1);
  await rejected;
});

test("provider rejection releases the phone for a successful retry", async (context) => {
  context.mock.method(globalThis, "fetch", async () => new Response(JSON.stringify({ return: false })));
  await assert.rejects(gateway.sendOtpSms(PHONE, "1234"), { statusCode: 502, errorCode: "SMS_SEND_FAILED" });
  context.mock.method(globalThis, "fetch", async () => accepted());
  assert.equal((await gateway.sendOtpSms(PHONE, "2345")).accepted, true);
});

test("fixed QA numbers skip settings, delay and provider calls", async () => {
  assert.equal((await gateway.sendOtpSms("7878545478", "1234")).skipped, "fixed_otp_phone");
  assert.equal((await gateway.deliverOtpBySms("8956456454", "1234")).skipped, "fixed_otp_phone");
  assert.equal(SmsSetting.findOne.mock.callCount(), 0);
  assert.equal(timers.setTimeout.mock.callCount(), 0);
  assert.equal(globalThis.fetch.mock.callCount(), 0);
});

test("invalid input and missing credentials fail before delay and release the phone", async (context) => {
  await assert.rejects(gateway.sendOtpSms("invalid", "1234"), { statusCode: 400 });
  await assert.rejects(gateway.sendOtpSms(PHONE, "wrong"), /OTP must be/);
  context.mock.method(SmsSetting, "findOne", () => ({ select: () => ({ lean: async () => null }) }));
  await assert.rejects(gateway.sendOtpSms(PHONE, "1234"), { statusCode: 503, errorCode: "SMS_NOT_CONFIGURED" });
  await assert.rejects(gateway.sendOtpSms(PHONE, "2345"), { statusCode: 503, errorCode: "SMS_NOT_CONFIGURED" });
  assert.equal(timers.setTimeout.mock.callCount(), 0);
  assert.equal(globalThis.fetch.mock.callCount(), 0);
});

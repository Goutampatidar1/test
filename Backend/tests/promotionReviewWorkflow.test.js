process.env.NODE_ENV = "test";
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const mongoose = require("mongoose");
const Subscription = require("../models/other/promotionSubscription");
const Plan = require("../models/other/promotionPlan");
const Vendor = require("../models/entity/vendor");
const VenueVendor = require("../models/entity/venueVendor");
const City = require("../models/other/city");
const SubDistrict = require("../models/other/subDistrict");
const AppConfig = require("../models/bussiness/appConfig");
const { startOfIstDay, addIstCalendarDays, istCalendarDate } = require("../utils/dateOnly");
const { createPromotionCheckout, confirmPromotionPayment, approvePromotionRequest, rejectPromotionRequest, listPromotionalBanners } = require("../utils/promotionEngine");

const secret = "offline-promotion-secret";
const signature = (orderId = "order_banner123", paymentId = "pay_banner123") =>
  crypto.createHmac("sha256", secret).update(`${orderId}|${paymentId}`).digest("hex");

function matches(actual, expected) {
  if (expected && typeof expected === "object" && !(expected instanceof Date) && !(expected instanceof mongoose.Types.ObjectId)) {
    if ("$in" in expected) return expected.$in.some(value => matches(actual, value));
    if ("$ne" in expected) return !matches(actual, expected.$ne);
  }
  if (expected == null) return actual == null;
  if (expected instanceof Date) return new Date(actual).getTime() === expected.getTime();
  return String(actual) === String(expected);
}

function fixture(context, { ownerType = "ecom", price = 100, dayOffset = 0, planType = "banner" } = {}) {
  context.mock.method(require("../utils/linkedVendorApproval"), "assertServicePromotionOwnerApproved", async () => {});
  const ownerId = new mongoose.Types.ObjectId();
  const cityId = new mongoose.Types.ObjectId();
  const subDistrictId = new mongoose.Types.ObjectId();
  const start = addIstCalendarDays(startOfIstDay(new Date()), dayOffset);
  const state = { row: null, creates: 0, updates: 0, saves: 0, gatewayOrders: 0, providerReads: 0,
    ownerReads: 0, notifications: [], owner: { _id: ownerId, status: "active", approvalStatus: "approved", isOpen: true },
    capture: {}, beforeProvider: null, beforeCAS: null, providerFailure: false };
  const plan = { _id: new mongoose.Types.ObjectId(), name: "Offline banner", status: "active", vendorType: ownerType,
    planType, durationOptions: [{ type: "daily", durationDays: 1, price }] };
  const createArgs = { ownerType, ...(ownerType === "venue" ? { venueVendorId: ownerId } : { vendorId: ownerId }),
    planId: String(plan._id), durationType: "daily", startDate: istCalendarDate(start), cityId: String(cityId),
    subDistrictId: String(subDistrictId), bannerImage: "/uploads/offline-banner.png" };
  const query = get => ({ select() { return this; }, lean: async () => get() });
  const document = row => ({ ...row, toObject() { return { ...this }; }, async save() {
    state.saves += 1;
    state.row = { ...this };
    return this;
  } });
  const ownRow = filter => state.row && Object.entries(filter).every(([key, value]) => matches(state.row[key], value));
  context.mock.method(Plan, "findById", () => query(() => plan));
  context.mock.method(City, "findOne", () => query(() => ({ _id: cityId, name: "Offline City" })));
  context.mock.method(SubDistrict, "findOne", () => query(() => ({ _id: subDistrictId, city: cityId, name: "Offline Tehsil" })));
  for (const Model of [Vendor, VenueVendor]) {
    context.mock.method(Model, "findOne", filter => query(() => {
      state.ownerReads += 1;
      assert.equal(Model, ownerType === "venue" ? VenueVendor : Vendor);
      assert.equal(filter.status, "active");
      if (typeof filter.approvalStatus === "object") {
        assert.deepEqual(filter.approvalStatus, { $in: ["pending", "approved"] });
        assert.equal(filter.isOpen, undefined);
      } else if (ownerType === "ecom") assert.deepEqual(filter.isOpen, { $ne: false });
      return Object.entries(filter).every(([key, value]) => matches(state.owner[key], value)) ? { _id: ownerId } : null;
    }));
    for (const method of ["updateOne", "updateMany", "findOneAndUpdate"]) {
      context.mock.method(Model, method, () => { throw Error("Promotion must never approve or modify an owner account"); });
    }
    context.mock.method(Model.prototype, "save", () => { throw Error("Promotion must never save an owner account"); });
  }
  context.mock.method(Subscription, "create", async row => {
    state.creates += 1;
    state.row = { _id: new mongoose.Types.ObjectId(), ...row };
    return document(state.row);
  });
  context.mock.method(Subscription, "findOne", async filter => ownRow(filter) ? document(state.row) : null);
  context.mock.method(Subscription, "findById", async () => state.row ? document(state.row) : null);
  context.mock.method(require("../utils/appNotify"), "queueAppNotification", payload => { state.notifications.push(payload); });
  context.mock.method(Subscription, "findOneAndUpdate", async (filter, update, options) => {
    assert.equal(options.new, true);
    assert.equal(options.runValidators, true);
    assert.equal(filter.status, "pending_payment");
    assert.equal(filter.approvalStatus, "pending");
    assert.equal(filter.paymentStatus, "pending");
    if (state.beforeCAS) state.beforeCAS();
    if (!ownRow(filter)) return null;
    state.updates += 1;
    Object.assign(state.row, update.$set);
    return document(state.row);
  });
  context.mock.method(AppConfig, "findOne", () => query(() => ({ payment_methods: [{ type: "online", isActive: true }],
    payment_gateways: [{ provider: "razorpay", credentials: { key_id: "rzp_test_offline", key_secret: secret } }] })));
  context.mock.method(globalThis, "fetch", async (url, options) => {
    if (url === "https://api.razorpay.com/v1/orders") {
      state.gatewayOrders += 1;
      assert.equal(JSON.parse(options.body).amount, price * 100);
      return new Response(JSON.stringify({ id: "order_banner123", currency: "INR", status: "created" }));
    }
    assert.equal(url, "https://api.razorpay.com/v1/payments/pay_banner123");
    state.providerReads += 1;
    if (state.beforeProvider) state.beforeProvider();
    if (state.providerFailure) throw Error("Synthetic provider outage");
    return new Response(JSON.stringify({ id: "pay_banner123", order_id: "order_banner123", amount: price * 100,
      currency: "INR", status: "captured", captured: true, amount_refunded: 0, ...state.capture }));
  });
  const confirm = extra => confirmPromotionPayment({
    ...(ownerType === "venue" ? { venueVendorId: ownerId } : { vendorId: ownerId }),
    subscriptionId: String(state.row._id), razorpayOrderId: "order_banner123", razorpayPaymentId: "pay_banner123",
    razorpaySignature: signature(), ...extra,
  });
  return { state, plan, createArgs, confirm };
}

for (const ownerType of ["ecom", "venue"]) {
  for (const dayOffset of [0, 3]) {
    test(`${ownerType} free banner awaits Admin review (${dayOffset ? "future" : "today"}) without account changes`, async context => {
      const { state, createArgs } = fixture(context, { ownerType, price: 0, dayOffset });
      const ownerBefore = { ...state.owner };
      const result = await createPromotionCheckout({ ...createArgs, amount: 999 });
      assert.equal(result.requiresPayment, false);
      assert.equal(result.subscription.approvalStatus, "pending");
      assert.equal(result.subscription.status, "pending_review");
      assert.equal(result.subscription.paymentStatus, "free");
      assert.equal(result.subscription.amount, 0);
      assert.equal(state.gatewayOrders, 0);
      assert.equal(state.providerReads, 0);
      assert.deepEqual(state.owner, ownerBefore);
    });

    test(`${ownerType} paid banner awaits Admin review (${dayOffset ? "future" : "today"}) only after capture verification`, async context => {
      const { state, createArgs, confirm } = fixture(context, { ownerType, dayOffset });
      const result = await createPromotionCheckout(createArgs);
      assert.equal(result.requiresPayment, true);
      assert.equal(result.subscription.status, "pending_payment");
      assert.equal(result.subscription.approvalStatus, "pending");
      const confirmed = await confirm({ amount: 1 });
      assert.equal(confirmed.paymentStatus, "paid");
      assert.equal(confirmed.approvalStatus, "pending");
      assert.equal(confirmed.status, "pending_review");
      assert.equal(state.providerReads, 1);
      assert.equal(state.updates, 1);
      assert.equal(state.owner.approvalStatus, "approved");
    });
  }
}

test("ineligible account cannot create a free banner or payment session", async context => {
  for (const ownerType of ["ecom", "venue"]) {
    for (const price of [0, 100]) {
      for (const change of [{ approvalStatus: "rejected" },
        { status: "blocked" }, { status: "inactive" }, { status: "suspended" }]) {
        await context.test(`${ownerType}/${price}/${JSON.stringify(change)}`, async child => {
          const { state, createArgs } = fixture(child, { ownerType, price });
          Object.assign(state.owner, change);
          await assert.rejects(createPromotionCheckout(createArgs), { statusCode: 403, errorCode: "BANNER_OWNER_NOT_ELIGIBLE" });
          assert.equal(state.creates, 0);
          assert.equal(state.gatewayOrders, 0);
        });
      }
    }
  }
});

test("expired banner schedule is rejected before persistence or gateway order creation", async context => {
  for (const price of [0, 100]) await context.test(String(price), async child => {
    const { state, createArgs } = fixture(child, { price, dayOffset: -5 });
    await assert.rejects(createPromotionCheckout(createArgs), { errorCode: "BANNER_SCHEDULE_EXPIRED" });
    assert.equal(state.creates, 0);
    assert.equal(state.gatewayOrders, 0);
  });
});

test("banner capture rejects mismatched, uncaptured and refunded payment evidence without approval", async context => {
  for (const capture of [{ order_id: "order_foreign" }, { amount: 1 }, { currency: "USD" },
    { id: "pay_foreign" }, { status: "authorized", captured: false }, { captured: false },
    { amount_refunded: 1 }, { refund_status: "partial" }]) {
    await context.test(JSON.stringify(capture), async child => {
      const { state, createArgs, confirm } = fixture(child);
      await createPromotionCheckout(createArgs);
      state.capture = capture;
      await assert.rejects(confirm(), { statusCode: 400 });
      assert.equal(state.row.status, "pending_payment");
      assert.equal(state.row.paymentStatus, "pending");
      assert.equal(state.updates, 0);
    });
  }
});

test("provider failure leaves the paid-banner attempt pending and retryable", async context => {
  const { state, createArgs, confirm } = fixture(context);
  await createPromotionCheckout(createArgs);
  state.providerFailure = true;
  await assert.rejects(confirm(), { statusCode: 502 });
  assert.equal(state.row.paymentStatus, "pending");
  assert.equal(state.updates, 0);
  state.providerFailure = false;
  assert.equal((await confirm()).status, "pending_review");
});

test("saved promotion ownership and gateway order are checked before provider verification", async context => {
  const { state, createArgs, confirm } = fixture(context);
  await createPromotionCheckout(createArgs);
  for (const extra of [{ vendorId: new mongoose.Types.ObjectId() }, { razorpayOrderId: "order_foreign" },
    { subscriptionId: String(new mongoose.Types.ObjectId()) }]) {
    await assert.rejects(confirm(extra), { statusCode: 404 });
  }
  await assert.rejects(confirm({ razorpaySignature: "" }), { statusCode: 400 });
  await assert.rejects(confirm({ razorpaySignature: "invalid" }), /Invalid Razorpay payment signature/);
  assert.equal(state.providerReads, 0);
  assert.equal(state.updates, 0);
});

test("account eligibility is rechecked at confirmation and after the provider round trip", async context => {
  for (const ownerType of ["ecom", "venue"]) {
    for (const duringProvider of [false, true]) await context.test(`${ownerType}/${duringProvider}`, async child => {
      const { state, createArgs, confirm } = fixture(child, { ownerType });
      await createPromotionCheckout(createArgs);
      if (duringProvider) state.beforeProvider = () => { state.owner.approvalStatus = "rejected"; };
      else state.owner.status = "blocked";
      await assert.rejects(confirm(), { statusCode: 403 });
      assert.equal(state.updates, 0);
      assert.equal(state.row.approvalStatus, "pending");
    });
  }
});

test("repeated and concurrent confirmations submit one paid session for review only once", async context => {
  const { state, createArgs, confirm } = fixture(context);
  await createPromotionCheckout(createArgs);
  const results = await Promise.all([confirm(), confirm()]);
  assert.ok(results.every(row => row.status === "pending_review" && row.paymentStatus === "paid"));
  assert.equal(state.updates, 1);
  assert.equal((await confirm()).status, "pending_review");
  assert.equal(state.updates, 1);
  await assert.rejects(confirm({ razorpayPaymentId: "pay_other", razorpaySignature: signature("order_banner123", "pay_other") }), { statusCode: 409 });
});

test("rejected or cancelled campaigns cannot be reactivated by payment callbacks", async context => {
  for (const status of ["rejected", "cancelled"]) await context.test(status, async child => {
    const { state, createArgs, confirm } = fixture(child);
    await createPromotionCheckout(createArgs);
    state.row.status = status;
    if (status === "rejected") state.row.approvalStatus = "rejected";
    await assert.rejects(confirm(), { statusCode: 409 });
    assert.equal(state.updates, 0);
    assert.equal(state.providerReads, 0);
  });
});

test("atomic confirmation cannot overwrite a rejection during payment verification", async context => {
  const { state, createArgs, confirm } = fixture(context);
  await createPromotionCheckout(createArgs);
  state.beforeCAS = () => { state.row.status = "rejected"; state.row.approvalStatus = "rejected"; };
  await assert.rejects(confirm(), { statusCode: 409 });
  assert.equal(state.updates, 0);
  assert.equal(state.row.status, "rejected");
});

test("historical paid pending-review campaigns remain pending on callback retries", async context => {
  const { state, createArgs, confirm } = fixture(context);
  await createPromotionCheckout(createArgs);
  Object.assign(state.row, { status: "pending_review", paymentStatus: "paid", razorpayPaymentId: "pay_banner123" });
  const result = await confirm();
  assert.equal(result.status, "pending_review");
  assert.equal(result.approvalStatus, "pending");
  assert.equal(state.updates, 0);
});

test("non-banner free and paid plans retain their manual promotion review policy", async context => {
  for (const price of [0, 100]) await context.test(String(price), async child => {
    const { state, createArgs, confirm } = fixture(child, { price, planType: "get_verified" });
    const created = await createPromotionCheckout(createArgs);
    const result = price ? await confirm() : created.subscription;
    assert.equal(result.status, "pending_review");
    assert.equal(result.approvalStatus, "pending");
    assert.equal(state.ownerReads, 0);
    assert.equal(state.providerReads, 0);
  });
});

test("legacy service owner markers retain the service account eligibility checks", async context => {
  for (const marker of ["service", "ecom", undefined]) await context.test(String(marker), async child => {
    const { state, createArgs, confirm } = fixture(child, { ownerType: "venue" });
    await createPromotionCheckout(createArgs);
    state.row.ownerType = marker;
    assert.equal((await confirm()).status, "pending_review");
    assert.equal((await confirm()).paymentStatus, "paid");
    assert.equal(state.updates, 1);
  });
});

test("corrupt or missing banner prices cannot become free campaigns", async context => {
  for (const price of [undefined, null, NaN, "bad-price", "", -1]) await context.test(String(price), async child => {
    const { state, plan, createArgs } = fixture(child);
    plan.durationOptions[0].price = price;
    await assert.rejects(createPromotionCheckout(createArgs), /Banner plan price is invalid/);
    assert.equal(state.creates, 0);
    assert.equal(state.gatewayOrders, 0);
  });
});

test("a service account retains its existing eligibility when its shop-open flag is false", async context => {
  const { state, createArgs } = fixture(context, { ownerType: "venue", price: 0 });
  state.owner.isOpen = false;
  assert.equal((await createPromotionCheckout(createArgs)).subscription.status, "pending_review");
});

test("a paid retry reports a concurrent rejection instead of returning stale active state", async context => {
  const { state, createArgs, confirm } = fixture(context);
  await createPromotionCheckout(createArgs);
  await confirm();
  state.beforeProvider = () => { state.row.status = "rejected"; state.row.approvalStatus = "rejected"; };
  await assert.rejects(confirm(), { statusCode: 409 });
  assert.equal(state.row.status, "rejected");
  assert.equal(state.updates, 1);
});

test("a capture completed after its schedule expires is recorded paid without making the banner active", async context => {
  const { state, createArgs, confirm } = fixture(context);
  await createPromotionCheckout(createArgs);
  state.row.startDate = addIstCalendarDays(startOfIstDay(new Date()), -2);
  state.row.expiryDate = addIstCalendarDays(state.row.startDate, 1);
  const result = await confirm();
  assert.equal(result.paymentStatus, "paid");
  assert.equal(result.status, "pending_review");
});

test("active owners pending account approval may submit and confirm without publishing or changing their account", async context => {
  for (const ownerType of ["ecom", "venue"]) {
    for (const price of [0, 100]) await context.test(`${ownerType}/${price}`, async child => {
      const { state, createArgs, confirm } = fixture(child, { ownerType, price });
      state.owner.approvalStatus = "pending";
      state.owner.isOpen = false;
      const before = { ...state.owner };
      const created = await createPromotionCheckout(createArgs);
      const result = price ? await confirm() : created.subscription;
      assert.equal(result.status, "pending_review");
      assert.equal(result.approvalStatus, "pending");
      if (price) assert.equal((await confirm()).status, "pending_review");
      assert.deepEqual(state.owner, before);
      const saves = state.saves;
      await assert.rejects(approvePromotionRequest(String(state.row._id), new mongoose.Types.ObjectId()), {
        statusCode: 409, errorCode: "BANNER_OWNER_APPROVAL_REQUIRED",
      });
      assert.equal(state.saves, saves);
      assert.equal(state.row.approvalStatus, "pending");
      assert.equal(state.notifications.length, 0);
    });
  }
});

test("approved closed shops may submit a banner but Admin cannot publish it while closed", async context => {
  const { state, createArgs } = fixture(context, { price: 0 });
  state.owner.isOpen = false;
  assert.equal((await createPromotionCheckout(createArgs)).subscription.status, "pending_review");
  await assert.rejects(approvePromotionRequest(String(state.row._id)), { errorCode: "BANNER_OWNER_APPROVAL_REQUIRED" });
  assert.equal(state.row.approvalStatus, "pending");
});

test("only Admin approval activates or schedules settled banners and records the reviewer", async context => {
  for (const ownerType of ["ecom", "venue"]) {
    for (const price of [0, 100]) {
      for (const dayOffset of [0, 3]) await context.test(`${ownerType}/${price}/${dayOffset}`, async child => {
        const { state, createArgs, confirm } = fixture(child, { ownerType, price, dayOffset });
        await createPromotionCheckout(createArgs);
        if (price) await confirm();
        assert.equal(state.row.status, "pending_review");
        const admin = new mongoose.Types.ObjectId();
        const approved = await approvePromotionRequest(String(state.row._id), admin);
        assert.equal(approved.approvalStatus, "approved");
        assert.equal(approved.status, dayOffset ? "scheduled" : "active");
        assert.equal(String(approved.reviewedBy), String(admin));
        assert.ok(approved.reviewedAt instanceof Date);
        assert.equal(approved.rejectionReason, null);
        assert.equal(state.notifications[0].type, "promotion_approved");
        assert.equal(state.notifications[0].recipientType, ownerType === "venue" ? "venueVendor" : "vendor");
        if (price) assert.equal((await confirm()).approvalStatus, "approved", "vendor retry preserves Admin decision");
      });
    }
  }
});

test("Admin cannot approve an unsettled, stopped or ineligible owner's banner", async context => {
  for (const change of [{ status: "cancelled" }, { paymentStatus: "pending" }, { paymentStatus: "failed" }]) {
    await context.test(JSON.stringify(change), async child => {
      const { state, createArgs } = fixture(child, { price: 0 });
      await createPromotionCheckout(createArgs);
      Object.assign(state.row, change);
      await assert.rejects(approvePromotionRequest(String(state.row._id)));
      assert.equal(state.row.approvalStatus, "pending");
      assert.equal(state.notifications.length, 0);
    });
  }
  for (const ownerChange of [{ status: "inactive" }, { status: "blocked" }, { approvalStatus: "rejected" }]) {
    await context.test(JSON.stringify(ownerChange), async child => {
      const { state, createArgs } = fixture(child, { price: 0 });
      await createPromotionCheckout(createArgs);
      Object.assign(state.owner, ownerChange);
      await assert.rejects(approvePromotionRequest(String(state.row._id)), { errorCode: "BANNER_OWNER_APPROVAL_REQUIRED" });
      assert.equal(state.row.status, "pending_review");
    });
  }
});

test("Admin rejection records its reason and cannot be reversed by a vendor callback", async context => {
  const { state, createArgs, confirm } = fixture(context);
  await createPromotionCheckout(createArgs);
  await confirm();
  const admin = new mongoose.Types.ObjectId();
  await rejectPromotionRequest(String(state.row._id), admin, "Please replace the image");
  assert.equal(state.row.status, "rejected");
  assert.equal(state.row.approvalStatus, "rejected");
  assert.equal(state.row.rejectionReason, "Please replace the image");
  assert.equal(String(state.row.reviewedBy), String(admin));
  assert.equal(state.notifications[0].type, "promotion_rejected");
  await assert.rejects(confirm(), { statusCode: 409 });
  assert.equal(state.row.status, "rejected");
});

test("public sponsored feeds exclude a settled banner that is still awaiting Admin review", async context => {
  const { state, createArgs, confirm } = fixture(context);
  await createPromotionCheckout(createArgs);
  await confirm();
  context.mock.method(Subscription, "find", filter => {
    assert.equal(filter.approvalStatus, "approved");
    const rows = matches(state.row.approvalStatus, filter.approvalStatus) && matches(state.row.status, filter.status)
      ? [state.row] : [];
    return { select() { return this; }, sort() { return this; }, lean: async () => rows };
  });
  assert.deepEqual(await listPromotionalBanners({ cityId: createArgs.cityId, subDistrictId: createArgs.subDistrictId }), []);
});

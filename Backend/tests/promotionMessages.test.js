const test = require("node:test");
const assert = require("node:assert/strict");
const { promotionCheckoutMessage, promotionConfirmationMessage } = require("../utils/promotionMessages");

test("new free and captured banners clearly await admin review", () => {
  const subscription = { planType: "banner", approvalStatus: "pending", status: "pending_review" };
  for (const message of [
    promotionCheckoutMessage({ requiresPayment: false, subscription }),
    promotionConfirmationMessage(subscription),
  ]) {
    assert.match(message, /awaiting admin review/);
    assert.doesNotMatch(message, /is active|is scheduled/);
  }
});

test("callbacks for previously admin-approved campaigns report their actual result", () => {
  for (const status of ["active", "scheduled"]) {
    const subscription = { planType: "banner", approvalStatus: "approved", status };
    const checkout = promotionCheckoutMessage({ requiresPayment: false, subscription });
    const confirmation = promotionConfirmationMessage(subscription);
    assert.doesNotMatch(checkout, /admin review/i);
    assert.doesNotMatch(confirmation, /admin review/i);
    assert.match(checkout, new RegExp(status));
    assert.match(confirmation, new RegExp(status));
    if (status === "scheduled") assert.doesNotMatch(checkout, /is active/);
  }
});

test("unpaid banners describe payment followed by admin review", () => {
  const message = promotionCheckoutMessage({ requiresPayment: true, planType: "banner" });
  assert.match(message, /Complete Razorpay payment/);
  assert.match(message, /admin review/);
  assert.doesNotMatch(message, /is active|activate your banner/);
});

test("other promotion types keep their existing admin-review messages", () => {
  const subscription = { planType: "get_verified", approvalStatus: "pending", status: "pending_review" };
  assert.equal(promotionCheckoutMessage({ requiresPayment: false, subscription }), "Promotion submitted for admin review");
  assert.equal(promotionConfirmationMessage(subscription), "Payment confirmed. Promotion is pending admin review.");
});

test("an unapproved or stopped banner never receives an active success message", () => {
  for (const subscription of [
    { planType: "banner", approvalStatus: "pending", status: "active" },
    { planType: "banner", approvalStatus: "rejected", status: "rejected" },
    { planType: "banner", approvalStatus: "approved", status: "cancelled" },
    { planType: "banner", approvalStatus: "approved", status: "expired" },
  ]) assert.doesNotMatch(promotionConfirmationMessage(subscription), /is active|is scheduled/);
});

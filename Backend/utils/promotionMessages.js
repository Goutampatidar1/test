function bannerOutcomeMessage(subscription) {
  if (subscription?.planType !== "banner") return null;
  if (subscription.status === "cancelled") return "Banner promotion was cancelled.";
  if (subscription.status === "rejected" || subscription.approvalStatus === "rejected") {
    return "Banner promotion was rejected.";
  }
  if (subscription.status === "expired") return "Banner promotion has expired.";
  if (subscription.status === "pending_review") return "Banner promotion is awaiting admin review.";
  if (subscription.approvalStatus !== "approved") return null;
  if (subscription.status === "active") return "Banner promotion is active.";
  if (subscription.status === "scheduled") return "Banner promotion is scheduled for its start date.";
  return null;
}

function promotionCheckoutMessage(checkout) {
  if (checkout?.requiresPayment) {
    const planType = checkout.planType || checkout.subscription?.planType;
    return planType === "banner"
      ? "Complete Razorpay payment to submit your banner for admin review."
      : "Complete Razorpay payment to submit promotion for review";
  }
  return bannerOutcomeMessage(checkout?.subscription) || "Promotion submitted for admin review";
}

function promotionConfirmationMessage(subscription) {
  const outcome = bannerOutcomeMessage(subscription);
  return outcome
    ? `Payment confirmed. ${outcome}`
    : "Payment confirmed. Promotion is pending admin review.";
}

module.exports = { promotionCheckoutMessage, promotionConfirmationMessage };

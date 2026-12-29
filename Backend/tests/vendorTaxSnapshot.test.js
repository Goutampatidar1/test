const test = require("node:test");
const assert = require("node:assert/strict");
const { resolveVendorLineMoney, buildVendorPaymentDetail } = require("../utils/ecomVendorOrder");

test("inclusive order splits saved price once and preserves shipping/commission basis", () => {
  const item = { product: "qa", unitPrice: 100, quantity: 1, totalPrice: 100, taxValue: 0, taxType: "inclusive", taxPercent: 15 };
  assert.deepEqual(resolveVendorLineMoney(item), { productAmount: 86.96, taxAmount: 13.04, taxPercent: 15, taxType: "inclusive" });
  const payment = buildVendorPaymentDetail({ subTotal: 100, taxTotal: 0, shippingCharge: 40 }, [item], 10, new Map([["qa", { taxType: "exclusive", taxValue: 30 }]]));
  assert.equal(payment.total, 140);
  assert.equal(payment.shippingCost, 40);
  assert.equal(payment.adminCommissionAmount, 10);
});

test("exclusive and legacy orders ignore later product tax edits", () => {
  const item = { product: "qa", unitPrice: 100, quantity: 1, totalPrice: 115, taxValue: 15, taxType: "exclusive", taxPercent: 15 };
  const order = { subTotal: 100, taxTotal: 15, shippingCharge: 40 };
  assert.equal(buildVendorPaymentDetail(order, [item], 0).total, 155);
  const legacy = { product: "qa", unitPrice: 100, quantity: 1, totalPrice: 100, taxValue: 0 };
  for (const taxType of ["inclusive", "exclusive"]) {
    assert.equal(buildVendorPaymentDetail({ subTotal: 100, taxTotal: 0, shippingCharge: 40 }, [legacy], 0, new Map([["qa", { taxType, taxValue: 15 }]])).total, 140);
  }
});

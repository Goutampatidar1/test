const test = require("node:test");
const assert = require("node:assert/strict");
const { resolveVendorFulfillmentStatus, vendorFulfillmentMatchesTab } = require("../utils/ecomVendorFulfillment");

test("whole-order cancellation overrides stale vendor status in lists and filters", () => {
  for (const orderStatus of ["cancelled", "refunded"]) {
    const order = { orderStatus, vendorFulfillments: [{ vendor: "qa", status: "pending" }] };
    assert.equal(resolveVendorFulfillmentStatus(order, "qa"), orderStatus);
    assert.equal(vendorFulfillmentMatchesTab(order, "qa", ["pending"]), false);
    assert.equal(vendorFulfillmentMatchesTab(order, "qa", ["cancelled", "refunded"]), true);
  }
});

test("active orders preserve individual vendor progress", () => {
  assert.equal(resolveVendorFulfillmentStatus({ orderStatus: "processing", vendorFulfillments: [{ vendor: "qa", status: "pending" }] }, "qa"), "pending");
});

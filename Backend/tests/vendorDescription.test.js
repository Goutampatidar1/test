const test = require("node:test");
const assert = require("node:assert/strict");
const { toNearbyVendorCard } = require("../utils/nearbyVendors");
const { toMobileVendorProfile } = require("../utils/toPublicProfile");

test("customer vendor lists return the saved description without invented text", () => {
  const vendor = { _id: "fixture", businessName: "Fixture shop", shopDescription: "  Everyday local essentials.  " };
  assert.equal(toNearbyVendorCard(vendor, "").description, "Everyday local essentials.");
  assert.equal(toNearbyVendorCard(vendor, "").shopDescription, "Everyday local essentials.");
  assert.equal(toNearbyVendorCard({ ...vendor, shopDescription: null }, "").description, "");
  assert.equal(toMobileVendorProfile({ ...vendor, shopDescription: "Saved description" }, { protocol: "http", get: () => "127.0.0.1:5001" }).shopDescription, "Saved description");
});

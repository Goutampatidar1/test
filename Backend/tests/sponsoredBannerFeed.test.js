const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const Subscription = require("../models/other/promotionSubscription");
const Vendor = require("../models/entity/vendor");
const VenueVendor = require("../models/entity/venueVendor");
const Venue = require("../models/other/venue");
const { listPromotionalBanners } = require("../utils/promotionEngine");

test("sponsored feed combines shop and legacy service owners, supplies venue targets and excludes future dates", async context => {
  const vendor = new mongoose.Types.ObjectId(), service = new mongoose.Types.ObjectId(), venue = new mongoose.Types.ObjectId();
  const city = new mongoose.Types.ObjectId(), tehsil = new mongoose.Types.ObjectId();
  const now = Date.now();
  const base = { _id: new mongoose.Types.ObjectId(), startDate: new Date(now - 86400000), expiryDate: new Date(now + 86400000 * 3), bannerImage: "/uploads/qa.png", planType: "banner", status: "active", paymentStatus: "paid", cityId: city, subDistrictId: tehsil };
  const rows = [{ ...base, ownerType: "ecom", vendor, targetType: "shop" }, { ...base, _id: new mongoose.Types.ObjectId(), ownerType: "service", venueVendor: service }, { ...base, _id: new mongoose.Types.ObjectId(), ownerType: "venue", venueVendor: service, startDate: new Date(now + 86400000) }];
  let queryFilter;
  context.mock.method(Subscription, "find", filter => {
    const query = { select() { return this; }, sort() { return this; }, lean: async () => filter.bannerImage ? rows : [] };
    if (filter.bannerImage) queryFilter = filter;
    return query;
  });
  context.mock.method(Vendor, "find", () => ({ select: () => ({ lean: async () => [{ _id: vendor }] }) }));
  context.mock.method(VenueVendor, "find", () => ({ select: () => ({ lean: async () => [{ _id: service }] }) }));
  context.mock.method(Venue, "find", () => ({ select: () => ({ lean: async () => [{ _id: venue, addedById: service }] }) }));
  const data = await listPromotionalBanners({ cityId: String(city), subDistrictId: String(tehsil), baseUrl: "http://localhost:5001" });
  assert.equal(data.length, 2);
  assert.deepEqual(data.map(row => row.ownerType), ["ecom", "venue"]);
  assert.equal(String(data[1].targetVenueId), String(venue));
  assert.equal(data[1].targetType, "venue");
  assert.equal(data[1].bannerUrl, data[1].image);
  assert.deepEqual(queryFilter.$and[0], {});
  assert.ok(queryFilter.$and[1].$or.some(filter => filter.cityId === null && filter.subDistrictId === null));
  await listPromotionalBanners({ ownerType: "service" });
  assert.deepEqual(queryFilter.$and[0], { ownerType: { $in: ["venue", "service"] } });
  // Two active service campaigns and one shop campaign must all be returned,
  // even if the service business has no venue-level target.
  rows[2].startDate = base.startDate;
  context.mock.method(Venue, "find", () => ({ select: () => ({ lean: async () => [] }) }));
  const mixed = await listPromotionalBanners({ cityId: String(city), subDistrictId: String(tehsil) });
  assert.equal(mixed.length, 3);
  assert.equal(mixed.filter(row => row.ownerType === "venue").length, 2);
  assert.equal(mixed.filter(row => row.ownerType === "ecom").length, 1);
  assert.equal(mixed[1].targetVenueId, null);
  assert.equal(String(mixed[1].venueVendorId), String(service));
});

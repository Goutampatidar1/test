const test = require("node:test");
const assert = require("node:assert/strict");
const City = require("../models/other/city");
const SubDistrict = require("../models/other/subDistrict");
const { listUserCities } = require("../controllers/vendorControllers/locationController");

test("city eligibility and counts reflect active tehsils on every request, including empty success", async context => {
  let rows = [{ _id: "city", count: 2 }];
  context.mock.method(SubDistrict, "aggregate", async pipeline => {
    assert.deepEqual(pipeline[0], { $match: { status: "active" } });
    return rows;
  });
  context.mock.method(City, "find", filter => {
    assert.equal(filter.status, "active");
    assert.deepEqual(filter._id, { $in: ["city"] });
    const query = { populate() { return this; }, sort() { return this; }, skip() { return this; }, limit() { return this; }, lean: async () => [{ _id: "city", name: "QA City", status: "active" }] };
    return query;
  });
  const invoke = () => new Promise((resolve, reject) => listUserCities({ params: {}, query: {} }, { status(code) { assert.equal(code, 200); return this; }, json: resolve }, reject));
  const populated = await invoke();
  assert.equal(populated.status, true);
  assert.equal(populated.data[0].subDistrictCount, 2);
  rows = [];
  assert.deepEqual(await invoke(), { status: true, message: "Cities fetched", data: [] });
});

const test = require("node:test");
const assert = require("node:assert/strict");

test("area categories still include platform products when no local vendor exists", async context => {
  const location = require("../utils/catalogLocation");
  const Product = require("../models/other/product");
  const Category = require("../models/other/category");
  const id = "64a000000000000000000001";
  context.mock.method(location, "resolveShoppingArea", async () => ({ scope: "sub_district" }));
  context.mock.method(location, "getAreaVendorIds", async () => []);
  context.mock.method(Product, "distinct", async (field, filter) => {
    assert.equal(field, "category");
    assert.deepEqual(filter.role, { $in: ["Admin", "admin"] });
    return [id];
  });
  context.mock.method(Category, "find", filter => {
    assert.deepEqual(filter._id, { $in: [id] });
    const query = { sort: () => query, skip: () => query, limit: () => query, lean: async () => [{ _id: id, name: "Platform category", mode: "ecom" }] };
    return query;
  });
  delete require.cache[require.resolve("../controllers/publicControllers/publicCatalogController")];
  const { listCategories } = require("../controllers/publicControllers/publicCatalogController");
  const result = await new Promise((resolve, reject) => {
    const res = { status: () => res, json: resolve };
    listCategories({ query: { mode: "ecom", includeEmpty: "false" }, protocol: "http", get: () => "127.0.0.1:5001" }, res, reject);
  });
  assert.equal(result.data[0].name, "Platform category");
});

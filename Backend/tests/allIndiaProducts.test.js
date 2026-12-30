const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const Product = require("../models/other/product");
const AllIndiaProduct = require("../models/other/allIndiaProduct");
const controller = require("../controllers/adminControllers/productController");
const publicController = require("../controllers/publicControllers/allIndiaProductController");
const { getPagination } = require("../utils/listQuery");

const id = "64a000000000000000000001";

test("All India schema keeps product fields and validation in an isolated collection", async () => {
  assert.equal(AllIndiaProduct.collection.name, "allindiaproducts");
  assert.notEqual(Product.collection.name, AllIndiaProduct.collection.name);
  assert.equal(Product.schema.path("isDemo"), undefined);
  const product = new AllIndiaProduct({
    name: "Cotton cushion", slug: "cotton-cushion", sku: "ALL-TEST-001",
    category: id, subCategory: id, addedById: id,
    price: 499, stock: 20, thumbnail: "/uploads/product/cushion.webp",
  });
  await product.validate();
  assert.equal(product.isDemo, false);
  product.variantType = "multi";
  await assert.rejects(product.validate(), /must include combinations/);
  product.variantType = "single";
  product.price = Infinity;
  await assert.rejects(product.validate(), /must be finite/);
});

test("public filter ignores city and escapes search input", () => {
  const filter = publicController.buildFilter({ city: id, search: ".*", category: id });
  assert.equal(filter.city, undefined);
  assert.equal(filter.category, id);
  assert.equal(filter.status, "active");
  assert.equal(filter.adminApproved, true);
  assert.deepEqual(filter.isDemo, { $ne: true });
  assert.equal(filter.$or[0].name.source, "\\.\\*");
  assert.throws(() => publicController.buildFilter({ category: { $ne: null } }), /Invalid category/);
  assert.equal(getPagination({ limit: 9999 }).limit, 100);
});

test("public product media and demonstration status are explicit", () => {
  const product = publicController.presentProduct({
    price: 1000, discountValue: 10, discountType: "percentage", isDemo: true,
    thumbnail: "/uploads/product/test.webp", images: ["/uploads/product/test.webp"],
  }, "https://ohoebazar.com");
  assert.equal(product.finalPrice, 900);
  assert.equal(product.catalog, "all-india");
  assert.equal(product.isDemo, true);
  assert.equal(product.thumbnail, "https://ohoebazar.com/uploads/product/test.webp");
  assert.deepEqual(product.images, [product.thumbnail]);
});

test("price sorting uses discounted payable prices and projects only public fields", () => {
  const pipeline = publicController.buildPriceSortPipeline({ status: "active", category: id }, 1, 24, 24);
  assert.equal(String(pipeline[0].$match.category), id);
  assert.deepEqual(pipeline[2].$sort, { _effectivePrice: 1, _id: 1 });
  const priceExpression = pipeline[1].$addFields._effectivePrice;
  assert.equal(priceExpression.$max[0], 0);
  assert.deepEqual(priceExpression.$max[1].$cond[0], { $eq: ["$discountType", "flat"] });
  assert.deepEqual(priceExpression.$max[1].$cond[1], {
    $subtract: [{ $ifNull: ["$price", 0] }, { $ifNull: ["$discountValue", 0] }],
  });
  assert.deepEqual(pipeline[3], { $skip: 24 });
  assert.deepEqual(pipeline[4], { $limit: 24 });
  assert.equal(pipeline[5].$project.addedById, undefined);
  assert.equal(pipeline[5].$project.demoSource, undefined);
  assert.equal(pipeline[5].$project.price, 1);
});

function runController(handler, req) {
  return new Promise((resolve, reject) => {
    handler(req, { json: resolve }, reject);
  });
}

test("injected controller preserves admin envelopes and avoids mobile Product queries", async () => {
  const originalFind = Product.find;
  Product.find = () => { throw new Error("Mobile collection must not be queried"); };
  const query = {
    populate() { return this; }, sort() { return this; }, skip() { return this; },
    limit() { return this; }, lean: async () => [],
  };
  const isolated = controller.createProductController({
    Product: { find: () => query, countDocuments: async () => 0 },
    isolatedCatalog: true,
  });
  try {
    const result = await runController(isolated.listProducts, { query: { page: "2", limit: "20" } });
    assert.deepEqual(result, { products: [], pagination: { page: 2, limit: 20, total: 0, pages: 1 } });
  } finally {
    Product.find = originalFind;
  }
});

test("existing controller still queries the original Product model", async () => {
  const originalFind = Product.find;
  const originalCount = Product.countDocuments;
  let called = false;
  const query = {
    populate() { return this; }, sort() { return this; }, skip() { return this; },
    limit() { return this; }, lean: async () => [],
  };
  Product.find = () => { called = true; return query; };
  Product.countDocuments = async () => 0;
  try {
    await runController(controller.listProducts, { query: {} });
    assert.equal(called, true);
  } finally {
    Product.find = originalFind;
    Product.countDocuments = originalCount;
  }
});

test("isolated deletion never touches mobile wishlist and rating helpers", async () => {
  const isolated = controller.createProductController({
    Product: {
      findById: () => ({ select: () => ({ lean: async () => ({ _id: id }) }) }),
      findByIdAndDelete: async () => ({ _id: id }),
    },
    isolatedCatalog: true,
  });
  const result = await runController(isolated.deleteProduct, { params: { id } });
  assert.deepEqual(result, { message: "Product deleted" });
});

test("admin and reserved vendor routes require authenticated access", async (context) => {
  const app = express();
  app.use("/admin", require("../routes/adminRoutes/allIndiaProductRoutes"));
  app.use("/vendor", require("../routes/vendorPanelRoutes/allIndiaProductRoutes"));
  app.use((error, req, res, next) => res.status(error.statusCode || 500).json({ message: error.message }));
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  context.after(() => new Promise((resolve) => server.close(resolve)));
  for (const route of ["/admin", "/vendor"]) {
    const response = await fetch(`http://127.0.0.1:${server.address().port}${route}`);
    assert.equal(response.status, 401);
  }
});

const test = require("node:test");
const assert = require("node:assert/strict");
const { readOptions, mapTaxonomy, toProduct, isLocalUrl, selectSubCategory } = require("../scripts/seedAllIndiaCatalog");

test("seed options require explicit application and retain explicit database arguments", () => {
  assert.equal(readOptions([]).apply, false);
  assert.equal(readOptions(["--apply", "--mongo-uri", "mongodb://127.0.0.1/all_india_test"]).mongoUri,
    "mongodb://127.0.0.1/all_india_test");
  assert.throws(() => readOptions(["--mongo-uri"]), /incomplete option/);
  assert.equal(isLocalUrl("mongodb://127.0.0.1/all_india_test"), true);
  assert.equal(isLocalUrl("mongodb://example.com/prod"), false);
});

test("seed taxonomy uses existing categories and fails on missing taxonomy", () => {
  const categories = [{ _id: "1", name: "Electronics" }, { _id: "2", name: "Fashion" }];
  const subCategories = [{ _id: "11", category: "1", name: "Accessories" }, { _id: "22", category: "2", name: "Clothing" }];
  const mapping = mapTaxonomy([{ category: "Electronics Accessories" }, { category: "Bags & Accessories" }], categories, subCategories);
  assert.equal(mapping.get("Electronics Accessories").category._id, "1");
  assert.equal(mapping.get("Bags & Accessories").category._id, "2");
  assert.throws(() => mapTaxonomy([{ category: "Unknown" }], categories, subCategories), /No existing active/);
});

test("seed products carry stable demo identity and correct existing discount semantics", () => {
  const row = {
    sku: "INDIA-DEMO-001", productName: "Cotton T-shirt", price: 649, mrp: 800, stock: 20,
    description: "Illustrative sample product", specifications: [{ label: "Material", value: "Cotton" }],
  };
  const product = toProduct(row, { category: { _id: "1" }, subCategory: { _id: "2" } }, "3", "/uploads/all-india/one.webp");
  assert.equal(product.demoSource, "all-india-catalog-v1:INDIA-DEMO-001");
  assert.equal(product.isDemo, true);
  assert.equal(product.price - product.discountValue, 649);
  assert.equal(product.addedById, "3");
  assert.equal(product.averageRating, undefined);
});

test("product-level taxonomy chooses relevant available subcategories", () => {
  const mapping = { subCategory: { name: "Eye Makeup" }, subCategories: [
    { name: "Eye Makeup" }, { name: "Beauty" }, { name: "Drinkware" },
    { name: "Cooking Utensils" }, { name: "Home Decoration" }, { name: "Smart Speakers" },
    { name: "Mobile Accessories" }, { name: "Handbags" }, { name: "Mens Shirts" },
    { name: "Sports Accessories" },
  ] };
  const fixtures = [
    ["Beauty & Personal Care", "Bamboo Hair Brush", "Beauty"],
    ["Home & Kitchen", "Ceramic Mug", "Drinkware"],
    ["Home & Kitchen", "Acacia Serving Board", "Cooking Utensils"],
    ["Home & Kitchen", "Cotton Cushion Covers", "Home Decoration"],
    ["Electronics Accessories", "Bluetooth Speaker", "Smart Speakers"],
    ["Electronics Accessories", "Laptop Stand", "Mobile Accessories"],
    ["Bags & Accessories", "Canvas Tote", "Handbags"],
    ["Fashion", "Cotton T-shirt", "Mens Shirts"],
    ["Sports & Outdoors", "Yoga Mat", "Sports Accessories"],
  ];
  for (const [category, productName, expected] of fixtures) {
    assert.equal(selectSubCategory({ category, productName }, mapping).name, expected);
  }
});

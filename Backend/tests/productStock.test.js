const test = require("node:test");
const assert = require("node:assert/strict");
const { productStock } = require("../utils/productStock");
const { toPublicProductListCard } = require("../utils/publicProductList");

test("multi stock totals active SKU inventory once, ignoring parent and dimension totals", () => {
  const product = { variantType: "multi", stock: 0, combinations: [{ stock: 19 }, { stock: 10 }, { stock: 99, status: "inactive" }], colors: [{ stock: 29 }], sizes: [{ stock: 29 }] };
  assert.deepEqual(productStock(product), { stock: 29, inStock: true });
  assert.deepEqual(productStock({ ...product, combinations: [{ stock: 0 }, { stock: 0 }] }), { stock: 0, inStock: false });
  assert.deepEqual(productStock({ variantType: "multi", stock: 100, combinations: [] }), { stock: 0, inStock: false });
});

test("list cards use variant totals for stock and availability", () => {
  for (const quantity of [0, 19]) {
    const card = toPublicProductListCard({ _id: "qa", name: "QA", variantType: "multi", stock: 0, price: 100, combinations: [{ stock: quantity, price: 100 }] }, "");
    assert.equal(card.stock, quantity);
    assert.equal(card.inStock, quantity > 0);
  }
});

test("invalid and negative stock cannot make products available", () => {
  assert.deepEqual(productStock({ stock: -3 }), { stock: 0, inStock: false });
  assert.deepEqual(productStock({ stock: "invalid" }), { stock: 0, inStock: false });
});

test("checkout rejects an empty selected SKU even when other combinations have stock", async (context) => {
  const Product = require("../models/other/product");
  const { validateCartForCheckout, setProductCartQuantity } = require("../utils/cart");
  const Cart = require("../models/other/cart");
  const product = { _id: "qa", name: "QA multi", variantType: "multi", combinations: [{ sku: "empty", stock: 0, price: 100 }, { sku: "available", stock: 10, price: 100 }] };
  const query = { populate() { return this; }, lean: async () => product };
  context.mock.method(Product, "findOne", () => query);
  context.mock.method(Cart, "findOne", () => ({ select: () => ({ lean: async () => ({ items: [] }) }) }));
  await assert.rejects(() => validateCartForCheckout({ items: [{ product: "qa", variantSku: "empty", quantity: 1 }] }), error => error.statusCode === 400 && error.message === "Out of stock");
  await assert.rejects(() => setProductCartQuantity("qa-user", "qa", { variantSku: "empty", quantity: 1 }), error => error.statusCode === 400 && error.message === "Out of stock");
});

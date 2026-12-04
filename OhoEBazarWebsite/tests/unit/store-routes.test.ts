import { expect, test } from "vitest";
import { productPath, productIdFromPath, productSharePath } from "../../src/lib/store-routes";
import { pageMeta } from "../../src/lib/metadata";

const product = {
  _id: "0123456789abcdef01234567",
  name: "Cotton / कपड़ा",
  price: 0,
  inStock: false,
};

test("product shares use Android App Links and retain preview fallback", () => {
  expect(productSharePath(product)).toBe("/app/" + product._id);
  expect(productPath(product)).toMatch(/^\/products\//);
  expect(productSharePath({ _id: "studio-preview-49", name: "Preview" })).toBe("/shop?product=studio-preview-49");
});
test("product addresses round-trip Unicode titles and retain legacy fixture links", () => {
  expect(productIdFromPath(productPath(product))).toBe(product._id);
  expect(productPath({ _id: "example", name: "Example" })).toBe(
    "/shop?product=example",
  );
  expect(productIdFromPath("/products/invalid")).toBeNull();
});
test("product metadata preserves zero prices and unavailable stock without invented reviews", () => {
  const graph = pageMeta("http://localhost:5186", productPath(product), product)
    .structured["@graph"];
  expect(graph[1]).toMatchObject({
    name: product.name,
    offers: { price: 0, availability: "https://schema.org/OutOfStock" },
  });
  expect(graph[1]).not.toHaveProperty("aggregateRating");
});

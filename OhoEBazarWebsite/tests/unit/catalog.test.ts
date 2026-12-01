import { expect, test } from "vitest";
import { currency, photo } from "../../src/shop/api";
test("distinguishes free products from missing prices", () => {
  expect(currency(0)).toBe("₹0");
  expect(currency(null)).toBe("Price unavailable");
  expect(currency(1299.5)).toBe("₹1,299.5");
});
test("preserves storefront and S3 media URLs", () => {
  expect(photo("/media/products/item.webp")).toBe("/media/products/item.webp");
  expect(photo("https://media.example.test/item.webp")).toBe(
    "https://media.example.test/item.webp",
  );
});

import { test, expect } from "@playwright/test";

const vendor = { _id: "qa-seller", name: "QA Store" };
const product = { _id: "qa-card", name: "QA card product", price: 199, stock: 3, moq: 1, inStock: true, variantType: "single", vendor, thumbnail: "/media/qa-product.png" };
async function setup(page, { variants = false, otherSeller = false, minimum = 1, stock = 3 } = {}) {
  const item = { ...product, moq: minimum, stock, ...(variants ? { variantType: "multi", combinations: [{ sku: "QA-S", size: "Small", stock: 3, price: 199 }] } : {}) };
  let lines = otherSeller ? [{ productId: "other", productName: "Other item", variantSku: "", quantity: 1, unitPrice: 99, vendor: { _id: "other-seller" } }] : [];
  const writes = [];
  await page.addInitScript(() => sessionStorage.setItem("oho.shop.session", "qa-card-token"));
  const json = (route, data, extra = {}) => route.fulfill({ contentType: "application/json", body: JSON.stringify({ data, ...extra }) });
  await page.route(/\/api\/public\/products(?:\?|$)/, route => json(route, [item], { pagination: { page: 1, pages: 1, total: 1 } }));
  await page.route(/\/api\/public\/product-detail\/qa-card/, route => json(route, [item]));
  await page.route(/\/api\/user\/auth\/me/, route => json(route, [{ user: { name: "QA", city: "Mumbai", subDistrict: "Andheri" } }]));
  await page.route(/\/api\/user\/wishlist/, route => json(route, []));
  await page.route(/\/api\/user\/cart(?:\?|$)/, route => json(route, lines, { summary: { subTotal: lines.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0), grandTotal: 199, taxTotal: 0, shippingCharge: 0 } }));
  await page.route(/\/api\/user\/cart-add\/qa-card/, route => {
    const body = route.request().postDataJSON(); writes.push(body);
    lines = body.quantity ? [{ productId: item._id, productName: item.name, variantSku: body.variantSku, quantity: body.quantity, unitPrice: item.price, vendor }] : [];
    return json(route, lines);
  });
  await page.goto("/shop");
  await expect(page.locator(".cardName").filter({ hasText: product.name })).toBeVisible();
  return writes;
}

test("@e2e catalogue quick add stays on the catalogue and keeps card and header quantities in sync", async ({ page }) => {
  const writes = await setup(page);
  await page.getByRole("button", { name: "Add to cart: QA card product", exact: true }).click();
  await expect(page.locator(".cardCartQuantity strong")).toHaveText("1");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page).toHaveURL(/\/shop$/);
  await page.locator("#catalog").getByRole("button", { name: "Increase quantity: QA card product", exact: true }).click();
  await expect(page.locator(".cardCartQuantity strong")).toHaveText("2");
  await page.reload();
  await expect(page.locator(".cardCartQuantity strong")).toHaveText("2");
  await page.locator("#catalog").getByRole("button", { name: "Increase quantity: QA card product", exact: true }).click();
  await expect(page.locator(".cardCartQuantity strong")).toHaveText("3");
  await expect(page.locator("#catalog").getByRole("button", { name: "Increase quantity: QA card product", exact: true })).toBeDisabled();
  await expect(page.locator(".bagButton")).toContainText("3");
  for (const quantity of [2, 1]) {
    await page.locator("#catalog").getByRole("button", { name: "Decrease quantity: QA card product", exact: true }).click();
    await expect(page.locator(".cardCartQuantity strong")).toHaveText(String(quantity));
  }
  await page.locator("#catalog").getByRole("button", { name: "Decrease quantity: QA card product", exact: true }).click();
  await expect(page.getByRole("button", { name: "Add to cart: QA card product", exact: true })).toBeVisible();
  expect(writes.map(row => row.quantity)).toEqual([1, 2, 3, 2, 1, 0]);
});

test("@e2e variants require selection and a different seller requires confirmation", async ({ page }) => {
  const writes = await setup(page, { otherSeller: true });
  await page.getByRole("button", { name: "Add to cart: QA card product", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByText(/Switching sellers will replace/)).toBeVisible();
  expect(writes).toEqual([]);
});

test("@e2e minimum order quantity applies to card add and removal", async ({ page }) => {
  const writes = await setup(page, { minimum: 2 });
  await page.getByRole("button", { name: "Add to cart: QA card product", exact: true }).click();
  await expect(page.locator(".cardCartQuantity strong")).toHaveText("2");
  await page.locator("#catalog").getByRole("button", { name: "Decrease quantity: QA card product", exact: true }).click();
  await expect(page.locator(".cardCartQuantity")).toHaveCount(0);
  expect(writes.map(row => row.quantity)).toEqual([2, 0]);
});

test("@e2e multi-variant cards open options without adding a default variant", async ({ page }) => {
  const writes = await setup(page, { variants: true });
  await page.getByRole("button", { name: "Choose options for QA card product", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Variant", exact: true })).toHaveValue("QA-S");
  expect(writes).toEqual([]);
});

test("@e2e mobile catalogue quantities stay visible and failed adds keep the cart unchanged", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const writes = await setup(page);
  await page.route(/\/api\/user\/cart-add\/qa-card/, route => route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ data: [], message: "Stock changed. Please try again." }) }));
  await page.getByRole("button", { name: "Add to cart: QA card product", exact: true }).click();
  await expect(page.locator(".catalogCartNotice--error")).toContainText("Stock changed");
  await expect(page.locator(".cardCartQuantity")).toHaveCount(0);
  expect(writes).toEqual([]);
  await page.unroute(/\/api\/user\/cart-add\/qa-card/);
  // Restore the synthetic successful endpoint after the failure scenario.
  let quantity = 0;
  await page.route(/\/api\/user\/cart-add\/qa-card/, route => {
    quantity = route.request().postDataJSON().quantity;
    return route.fulfill({ contentType: "application/json", body: JSON.stringify({ data: [] }) });
  });
  await page.route(/\/api\/user\/cart(?:\?|$)/, route => route.fulfill({ contentType: "application/json", body: JSON.stringify({ data: quantity ? [{ productId: product._id, productName: product.name, variantSku: "", quantity, unitPrice: 199, vendor }] : [], summary: { subTotal: quantity * 199, grandTotal: quantity * 199, taxTotal: 0, shippingCharge: 0 } }) }));
  await page.getByRole("button", { name: "Add to cart: QA card product", exact: true }).click();
  await expect(page.locator(".cardCartQuantity strong")).toHaveText("1");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("catalogue-cart-mobile.png"), fullPage: true });
});

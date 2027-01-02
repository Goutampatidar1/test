// Page URLs for the storefront panels and filtered listings.
import { test, expect } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.route(/https:\/\//, (route) => route.abort());
});

test("@e2e /cart lets guests review their cart", async ({ page }) => {
  await page.goto("/cart");
  await expect(page.getByRole("heading", { name: "Your cart", exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/cart\?panel=bag$/);
});

test("@e2e /checkout asks a signed-out shopper to sign in", async ({ page }) => {
  await page.goto("/checkout");
  // Sign-in is a full page under the site header, not a dialog.
  const main = page.locator("#shopping-main");
  await expect(main.locator('input[name="phone"]')).toBeVisible();
  await expect(main).toContainText(/mobile/i);
});

test("@e2e /category/:id shows that category's products", async ({ page }) => {
  await page.goto("/category/qa-audio");
  await expect(page.getByRole("heading", { name: "Audio" })).toBeVisible();
  await expect(page.locator(".card h3 a").filter({ hasText: "QA headphones" })).toBeVisible();
});

test("@e2e /shop/:vendor filters the catalog by seller", async ({ page }) => {
  const seen = [];
  page.on("request", (r) => r.url().includes("/api/public/products") && seen.push(r.url()));
  await page.goto("/shop/qa-vendor");
  await expect(page.locator("#catalog")).toBeVisible();
  await expect.poll(() => seen.some((u) => /vendor(Id)?=qa-vendor/.test(u))).toBe(true);
});

test("@e2e product reviews show the average and a 5-to-1 star breakdown", async ({ page }) => {
  await page.route(/\/api\/public\/product-reviews\//, (r) =>
    r.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        status: true,
        data: [
          { rating: 5, review: "Great sound", user: { name: "Asha" } },
          { rating: 5, review: "", user: { name: "Ravi" } },
          { rating: 3, review: "Okay", user: null },
        ],
        pagination: { pages: 1, total: 3 },
      }),
    }),
  );
  await page.goto("/shop?product=qa-headphones");
  const dialog = page.getByRole("main", { name: "Product details", exact: true });
  await dialog.getByText("Ratings and reviews").click();
  await expect(dialog.locator(".reviewsAverage")).toContainText("4.3");
  await expect(dialog.locator(".reviewsAverage")).toContainText("3 reviews");
  const bars = dialog.locator(".reviewsBars li");
  await expect(bars.nth(0)).toContainText("2");
  await expect(bars.nth(2)).toContainText("1");
  await expect(dialog.getByText("Great sound")).toBeVisible();
});

/** Minimal valid binary glTF: one triangle. */
function triangleGlb() {
  const bin = Buffer.alloc(36);
  [0, 0, 0, 1, 0, 0, 0, 1, 0].forEach((v, i) => bin.writeFloatLE(v, i * 4));
  const json = JSON.stringify({
    asset: { version: "2.0" }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    buffers: [{ byteLength: 36 }], bufferViews: [{ buffer: 0, byteLength: 36 }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: "VEC3", min: [0, 0, 0], max: [1, 1, 0] }],
  });
  const jsonBuf = Buffer.from(json.padEnd(Math.ceil(json.length / 4) * 4, " "));
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + 8 + jsonBuf.length + 8 + bin.length, 8);
  const chunk = (buf, type) => { const h = Buffer.alloc(8); h.writeUInt32LE(buf.length, 0); h.writeUInt32LE(type, 4); return Buffer.concat([h, buf]); };
  return Buffer.concat([header, chunk(jsonBuf, 0x4e4f534a), chunk(bin, 0x004e4942)]);
}

test("@e2e a product with a .glb shows the 3D viewer; others do not load it", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/media/qa-model.glb", (r) => r.fulfill({ contentType: "model/gltf-binary", body: triangleGlb() }));
  await page.route(/\/api\/public\/product-detail\//, (r) =>
    r.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        status: true,
        data: [{ _id: "qa-headphones", name: "QA headphones", category: { _id: "qa-audio", name: "Audio" }, price: 999, stock: 4, inStock: true, moq: 1, thumbnail: "/media/qa-product.png", gallery: ["/media/qa-product.png"], model3d: "/media/qa-model.glb" }],
      }),
    }),
  );
  await page.goto("/shop?product=qa-headphones");
  await page.getByRole("button", { name: "Explore in 3D", exact: true }).click();
  const viewer = page.getByRole("main", { name: "Product details", exact: true }).locator(".productModel");
  await expect(viewer).toBeVisible();
  await expect(viewer.locator("canvas")).toBeVisible();
  await expect(viewer.getByRole("img", { name: /3D model of QA headphones/ })).toBeVisible();
  await expect(page.getByRole("main", { name: "Product details", exact: true }).locator(".view")).toBeVisible();
  expect(errors).toEqual([]);

  await page.unroute(/\/api\/public\/product-detail\//);
  await page.goto("/shop?product=qa-headphones");
  await expect(page.getByRole("main", { name: "Product details", exact: true }).getByRole("heading", { name: "QA headphones" })).toBeVisible();
  await expect(page.locator(".productModel")).toHaveCount(0);
});

test("@e2e a missing .glb hides the 3D view and keeps the product dialog working", async ({ page }) => {
  await page.route("**/media/missing.glb", (r) => r.fulfill({ status: 404, body: "" }));
  await page.route(/\/api\/public\/product-detail\//, (r) =>
    r.fulfill({
      contentType: "application/json",
      body: JSON.stringify({ status: true, data: [{ _id: "qa-headphones", name: "QA headphones", price: 999, stock: 4, inStock: true, moq: 1, thumbnail: "/media/qa-product.png", gallery: ["/media/qa-product.png"], model3d: "/media/missing.glb" }] }),
    }),
  );
  await page.goto("/shop?product=qa-headphones");
  const dialog = page.getByRole("main", { name: "Product details", exact: true });
  await expect(dialog.getByRole("button", { name: "Add to cart" })).toBeVisible();
  await expect(page.locator(".productModel canvas")).toHaveCount(0);
  await expect(dialog.locator(".view")).toBeVisible();
});

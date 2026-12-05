import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
test("production routes load their layout styles on a direct visit", async ({ page }) => {
  await page.route(/https:\/\//, route => route.abort());
  await page.goto("/");
  await expect(page.locator(".commerceIntro")).toHaveCSS("display", "grid");
  await page.goto("/shop");
  await expect(page.locator(".commerceIntro")).toHaveCSS("display", "grid");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Everyday finds.");
  await page.goto("/story");
  await expect(page.locator(".grain-overlay")).toHaveCSS("position", "fixed");
});
test("products open in a preview while preserving the shopping home", async ({ page }) => {
  await page.route(/https:\/\//, route => route.abort());
  await page.goto("/");
  await page.locator(".cardName").filter({ hasText: "QA headphones" }).click();
  await expect(page.getByRole("dialog", { name: "product", exact: true })).toBeVisible();
  await expect(page).toHaveURL(new URL("/", page.url()).href);
  await expect(page.getByRole("link", { name: "View product" })).toBeVisible();
  await expect(page.locator(".cartLoginStatus")).toBeHidden();
  await page.getByRole("button", { name: "Add to cart", exact: true }).click();
  await expect(page.locator(".cartLoginStatus")).toContainText("Please log in first.");
  for (const mode of ["Photo & zoom", "3D gallery"]) {
    const preview = page.getByRole("dialog", { name: "product", exact: true });
    await preview.getByRole("button", { name: mode, exact: true }).click();
    const spaceBelow = await preview.evaluate(element => {
      const content = element.querySelector(".detail");
      return element.getBoundingClientRect().bottom - content.getBoundingClientRect().bottom;
    });
    expect(spaceBelow).toBeLessThan(40);
  }
  await page.getByRole("button", { name: "Close panel" }).click();
  await expect(page.locator(".store")).toHaveClass(/retailStore/);
});
test("a delayed multi-variant product uses the selected option's stock ceiling", async ({page})=>{
  await page.route(/https:\/\//,route=>route.abort());
  await page.route("**/api/public/product-detail/qa-headphones",async route=>{
    const r=await route.fetch(); const data=await r.json();
    await new Promise(resolve=>setTimeout(resolve,400));
    Object.assign(data.data[0],{variantType:"multi",combinations:[
      {sku:"QA-S",size:"Small",price:950,stock:1},{sku:"QA-L",size:"Large",price:1050,stock:3}]});
    await route.fulfill({json:data});
  });
  await page.goto("/shop");
  await page.locator(".cardName").first().click();
  const variant=page.getByRole("combobox",{name:"Variant",exact:true});
  await expect(variant).toHaveValue("QA-S");
  await expect(page.getByRole("button",{name:"Increase quantity"})).toBeDisabled();
  await variant.selectOption("QA-L");
  await page.getByRole("button",{name:"Increase quantity"}).click();
  await expect(page.getByRole("button",{name:"Add to cart",exact:true})).toBeEnabled();
});

test("card quick-add prompts guests to log in without writing to the cart", async ({ page }) => {
  const writes = [];
  page.on("request", request => {
    if (request.method() !== "GET" && request.url().includes("/user/cart")) writes.push(request.url());
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Add to cart: QA headphones", exact: true }).click();
  await expect(page.locator(".cartLoginStatus")).toContainText("Please log in first.");
  expect(writes).toEqual([]);
});

test("the compact phone banner avoids downloading hidden decorative art", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const artRequests = [];
  page.on("request", request => {
    if (/\/media\/products\/(headphones|watch)(-sm)?\.webp/.test(request.url())) artRequests.push(request.url());
  });
  await page.goto("/");
  await expect(page.locator(".commerceIntro h1")).toBeVisible();
  await expect(page.locator(".commerceIntroArt")).toHaveCount(0);
  expect(artRequests).toEqual([]);
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.locator(".commerceIntroArt")).toBeVisible();
});

test("closing a pending quick-add cancels it before the product is reopened", async ({ page }) => {
  await page.route("**/api/public/product-detail/qa-headphones", async route => {
    const response = await route.fetch();
    await new Promise(resolve => setTimeout(resolve, 500));
    await route.fulfill({ response });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Add to cart: QA headphones", exact: true }).click();
  await page.getByRole("button", { name: "Close panel" }).click();
  await page.waitForTimeout(700);
  await page.locator(".cardName").filter({ hasText: "QA headphones" }).click();
  await expect(page.getByRole("button", { name: "Add to cart", exact: true })).toBeEnabled();
  await expect(page.locator(".cartLoginStatus")).toBeHidden();
});

test("quick-add waits for options when details reveal a multi-variant product", async ({ page }) => {
  await page.route("**/api/public/product-detail/qa-headphones", async route => {
    const response = await route.fetch();
    const body = await response.json();
    Object.assign(body.data[0], {variantType:"multi", combinations:[{sku:"QA-S",size:"Small",price:950,stock:1}]});
    await route.fulfill({ json: body });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Add to cart: QA headphones", exact: true }).click();
  await expect(page.getByRole("combobox", { name: "Variant", exact: true })).toHaveValue("QA-S");
  await expect(page.locator(".cartLoginStatus")).toBeHidden();
});
test("browse the catalog and open a product", async ({ page }) => {
  await page.route(/https:\/\//, (route) => route.abort());
  await page.goto("/shop");
  await expect(
    page.getByRole("heading", { name: "All products" }),
  ).toBeVisible();
  await page.locator(".cardName").filter({ hasText: "QA headphones" }).click();
  const panel = page.getByRole("dialog", { name: "product", exact: true });
  await expect(
    panel.getByRole("heading", { name: "QA headphones" }),
  ).toBeVisible();
  await expect(panel.getByRole("button", { name: "Add to cart" })).toBeEnabled();
  await expect(
    page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  ).resolves.toBe(true);
  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(
    result.violations.map(({ id, nodes }) => ({
      id,
      targets: nodes.map((node) => node.target),
    })),
  ).toEqual([]);
});

test("catalog recovers after a failed request and an empty search", async ({
  page,
}) => {
  await page.route(/https:\/\//, (route) => route.abort());
  let fail = true;
  await page.route("**/api/public/products?*", async (route) => {
    if (fail)
      return route.fulfill({
        status: 503,
        json: { data: [], message: "Unavailable" },
      });
    if (
      new URL(route.request().url()).searchParams.get("search") ===
      "unknown item"
    ) {
      return route.fulfill({ json: { data: [], pagination: { pages: 1 } } });
    }
    return route.continue();
  });
  await page.goto("/shop");
  const retry = page.getByRole("button", { name: "Retry", exact: true });
  await expect(retry).toBeVisible();
  fail = false;
  await retry.click();
  await expect(page.locator(".cardName").first()).toBeVisible();
  const search = page.getByRole("textbox", { name: "Search products" });
  await search.fill("unknown item");
  await expect(
    page.getByText("No products match this selection."),
  ).toBeVisible();
  await search.clear();
  await expect(page.locator(".cardName").first()).toBeVisible();
});

test("saved products persist and preview closes back to the catalogue", async ({
  page,
}) => {
  await page.route(/https:\/\//, (route) => route.abort());
  await page.goto("/shop");
  const save = page.getByRole("button", {
    name: "Save QA headphones",
    exact: true,
  });
  await save.click();
  await page.reload();
  await expect(save).toHaveAttribute("aria-pressed", "true");
  const product = page
    .locator(".cardName")
    .filter({ hasText: "QA headphones" });
  await product.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: "product", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Close panel" }).click();
  await expect(page.getByRole("dialog", { name: "product", exact: true })).toHaveCount(0);
  await expect(product).toBeVisible();
});

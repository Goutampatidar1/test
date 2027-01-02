import { expect, test } from "vitest";
import type { Envelope, Line, Product } from "../../src/shop/api";
import {
  addGuestCartProduct, changeGuestCartQuantity, GUEST_CART_KEY, GuestCartError,
  guestCartSummary, mergeGuestCart, readGuestCart,
} from "../../src/shop/guestCart";
import type { CartApi, StorageLike } from "../../src/shop/guestCart";

function storage(): StorageLike {
  const values = new Map<string, string>();
  return { getItem: key => values.get(key) || null, setItem: (key, value) => { values.set(key, value); }, removeItem: key => { values.delete(key); } };
}
function product(id = "product-one", vendor = "shop-one", extra: Partial<Product> = {}): Product {
  return { _id: id, name: id, price: 12.5, stock: 20, inStock: true, vendor: { _id: vendor, name: vendor }, ...extra } as Product;
}
function server(store: StorageLike, products: Product[], original: Line[] = []) {
  let cart = [...original], writes = 0, failAfterWrite = 0, failBeforeWrite = 0;
  const targetLog: number[] = [];
  const api = (async (path: string, token = "", body?: { quantity: number; variantSku: string }): Promise<Envelope<unknown>> => {
    if (path === "/user/cart") {
      expect(token).toBeTruthy();
      return { data: structuredClone(cart), message: "Cart", summary: guestCartSummary(cart) };
    }
    if (path.startsWith("/public/product-detail/")) {
      const found = products.find(row => row._id === decodeURIComponent(path.split("/").at(-1)!));
      return { data: found ? [found] : [], message: "Product" };
    }
    if (path.startsWith("/user/cart-add/")) {
      expect(token).toBeTruthy();
      if (failBeforeWrite > 0) { failBeforeWrite--; throw Error("Fixture unavailable before write"); }
      expect(body).toBeDefined();
      const selected = products.find(row => row._id === decodeURIComponent(path.split("/").at(-1)!))!;
      if (cart.some(line => line.vendor?._id !== selected.vendor?._id)) cart = [];
      const variant = selected.combinations?.find(row => row.sku === body!.variantSku);
      const line: Line = { productId: selected._id, productName: selected.name, quantity: body!.quantity,
        variantSku: body!.variantSku, unitPrice: variant?.price ?? selected.price!, vendor: selected.vendor };
      cart = [...cart.filter(row => row.productId !== line.productId || row.variantSku !== line.variantSku), line];
      writes++; targetLog.push(body!.quantity);
      if (failAfterWrite > 0) { failAfterWrite--; throw Error("Fixture lost acknowledgement"); }
      return { data: [], message: "Updated" };
    }
    throw Error("Unexpected endpoint " + path);
  }) as CartApi;
  return { options: { storage: store, accountId: "account-one", api }, cart: () => cart,
    writes: () => writes, targetLog, loseNextAck: () => { failAfterWrite = 1; }, failNext: () => { failBeforeWrite = 1; },
    replaceCart: (lines: Line[]) => { cart = lines; } };
}

test("guest cart retains real variant identity and snapshots across reload", () => {
  const store = storage();
  const p = product("variants", "shop-one", { variantType: "multi", combinations: [
    { sku: "size-s", size: "S", price: 15, stock: 10 }, { sku: "size-m", size: "M", price: 18, stock: 8 },
  ] });
  addGuestCartProduct(p, 2, "size-s", { storage: store });
  addGuestCartProduct(p, 1, "size-m", { storage: store });
  expect(readGuestCart(store).map(line => [line.variantSku, line.quantity, line.unitPrice])).toEqual([["size-s", 2, 15], ["size-m", 1, 18]]);
  expect(guestCartSummary(readGuestCart(store))).toEqual({ subTotal: 48, taxTotal: 0, shippingCharge: 0, grandTotal: 48 });
  expect(store.getItem(GUEST_CART_KEY)).not.toContain("token");
  expect(() => addGuestCartProduct(p, 1, "made-up-size", { storage: store })).toThrow(GuestCartError);
});

test("quantity, stock, MOQ, unknown variants and vendor replacement are enforced", () => {
  const store = storage(), p = product("minimum", "shop-one", { moq: 2, stock: 3 });
  expect(() => addGuestCartProduct(p, 1, "", { storage: store })).toThrow(/minimum quantity/);
  addGuestCartProduct(p, 2, "", { storage: store });
  expect(() => addGuestCartProduct(p, 2, "", { storage: store })).toThrow(/stock/);
  expect(() => changeGuestCartQuantity(p, 1.5, "", { storage: store })).toThrow(/minimum quantity/);
  expect(() => addGuestCartProduct(product("other", "shop-two"), 1, "", { storage: store })).toThrow(/another shop/);
  expect(readGuestCart(store)[0].productId).toBe("minimum");
  addGuestCartProduct(product("other", "shop-two"), 1, "", { storage: store, allowReplace: true });
  expect(readGuestCart(store).map(line => line.productId)).toEqual(["other"]);
  changeGuestCartQuantity(product("other", "shop-two"), 0, "", { storage: store });
  expect(readGuestCart(store)).toEqual([]);
});

test("sign-in merge adds guest quantity to server cart once and returns server totals", async () => {
  const store = storage(), p = product();
  addGuestCartProduct(p, 2, "", { storage: store });
  const original: Line = { productId: p._id, productName: p.name, quantity: 3, variantSku: "", unitPrice: 9, vendor: p.vendor };
  const fixture = server(store, [p], [original]);
  const result = await mergeGuestCart("synthetic-session", fixture.options);
  expect(result.data[0].quantity).toBe(5);
  expect(result.data[0].unitPrice).toBe(12.5);
  expect(result.summary?.grandTotal).toBe(62.5);
  expect(fixture.targetLog).toEqual([5]); expect(readGuestCart(store)).toEqual([]);
  await mergeGuestCart("synthetic-session", fixture.options);
  expect(fixture.writes()).toBe(1);
});

test("lost POST acknowledgement resumes persisted final quantity without double add", async () => {
  const store = storage(), p = product();
  addGuestCartProduct(p, 2, "", { storage: store });
  const fixture = server(store, [p]); fixture.loseNextAck();
  await expect(mergeGuestCart("session", fixture.options)).rejects.toThrow(/lost acknowledgement/);
  expect(fixture.cart()[0].quantity).toBe(2); expect(readGuestCart(store)).toHaveLength(1);
  await mergeGuestCart("new-session-after-reload", fixture.options);
  expect(fixture.cart()[0].quantity).toBe(2); expect(fixture.writes()).toBe(1);
  expect(readGuestCart(store)).toEqual([]);
});

test("partial merge retries only missing final targets", async () => {
  const store = storage(), first = product(), second = product("second");
  addGuestCartProduct(first, 2, "", { storage: store }); addGuestCartProduct(second, 3, "", { storage: store });
  const fixture = server(store, [first, second]);
  const baseApi = fixture.options.api;
  let fail = true;
  fixture.options.api = (async (...args: Parameters<CartApi>) => {
    if (args[0].endsWith("cart-add/second") && fail) { fail = false; throw Error("Fixture partial merge"); }
    return baseApi(...args);
  }) as CartApi;
  await expect(mergeGuestCart("session", fixture.options)).rejects.toThrow(/partial merge/);
  await mergeGuestCart("session", fixture.options);
  expect(fixture.targetLog).toEqual([2, 3]); expect(readGuestCart(store)).toEqual([]);
});

test("existing account cart from another vendor requires explicit confirmation", async () => {
  const store = storage(), p = product(), other = product("other", "shop-two");
  addGuestCartProduct(p, 2, "", { storage: store });
  const original: Line = { productId: other._id, productName: other.name, quantity: 1, variantSku: "", unitPrice: 5, vendor: other.vendor };
  const fixture = server(store, [p, other], [original]);
  await expect(mergeGuestCart("session", fixture.options)).rejects.toMatchObject({ code: "VENDOR_CONFLICT" });
  expect(fixture.writes()).toBe(0); expect(fixture.cart()[0].productId).toBe("other");
  await mergeGuestCart("session", { ...fixture.options, allowReplace: true });
  expect(fixture.cart().map(line => line.productId)).toEqual([p._id]);
});

test("merge rechecks fresh stock, does not overwrite concurrent account edits, and isolates plans by account", async () => {
  const store = storage(), p = product(); addGuestCartProduct(p, 4, "", { storage: store });
  const fixture = server(store, [p]); p.stock = 2;
  await expect(mergeGuestCart("session", fixture.options)).rejects.toMatchObject({ code: "OUT_OF_STOCK" });
  expect(fixture.writes()).toBe(0); p.stock = 20; fixture.failNext();
  await expect(mergeGuestCart("session", fixture.options)).rejects.toThrow(/before write/);
  fixture.replaceCart([{ productId: p._id, productName: p.name, variantSku: "", quantity: 2, unitPrice: 12.5, vendor: p.vendor }]);
  await expect(mergeGuestCart("session", fixture.options)).rejects.toMatchObject({ code: "CART_CHANGED" });
  const secondAccount = server(store, [p]);
  await mergeGuestCart("other-session", { ...secondAccount.options, accountId: "account-two" });
  expect(secondAccount.cart()[0].quantity).toBe(4);
  expect(fixture.cart()[0].quantity).toBe(2);
});

test("guest additions while a merge is running retain only their not-yet-merged delta", async () => {
  const store = storage(), p = product(); addGuestCartProduct(p, 2, "", { storage: store });
  const fixture = server(store, [p]), baseApi = fixture.options.api;
  let added = false;
  fixture.options.api = (async (...args: Parameters<CartApi>) => {
    const result = await baseApi(...args);
    if (args[0].startsWith("/user/cart-add/") && !added) { added = true; addGuestCartProduct(p, 1, "", { storage: store }); }
    return result;
  }) as CartApi;
  await mergeGuestCart("session", fixture.options);
  expect(fixture.cart()[0].quantity).toBe(2); expect(readGuestCart(store)[0].quantity).toBe(1);
  await mergeGuestCart("session", fixture.options);
  expect(fixture.cart()[0].quantity).toBe(3); expect(fixture.targetLog).toEqual([2, 3]);
});

test("simultaneous merge calls do not duplicate final quantities", async () => {
  const store = storage(), p = product(); addGuestCartProduct(p, 2, "", { storage: store });
  const fixture = server(store, [p]);
  const results = await Promise.allSettled([mergeGuestCart("session", fixture.options), mergeGuestCart("session", fixture.options)]);
  expect(results.some(result => result.status === "fulfilled")).toBe(true);
  expect(fixture.cart()[0].quantity).toBe(2); expect(fixture.writes()).toBe(1);
});

test("cleanup interruption cannot apply an old completed plan to a new guest cart", async () => {
  const base = storage();
  let retainPlan = true;
  const store: StorageLike = { ...base, removeItem: name => {
    if (retainPlan && name.includes("cart-merge.v1:account-one") && !name.endsWith(":lease")) { retainPlan = false; throw Error("Fixture cleanup interruption"); }
    base.removeItem(name);
  } };
  const p = product(); addGuestCartProduct(p, 2, "", { storage: store });
  const fixture = server(store, [p]);
  await mergeGuestCart("session", fixture.options);
  expect(readGuestCart(store)).toEqual([]);
  addGuestCartProduct(p, 1, "", { storage: store });
  await mergeGuestCart("session-after-reload", fixture.options);
  expect(fixture.targetLog).toEqual([2, 3]); expect(readGuestCart(store)).toEqual([]);
});

test("two real variants stay separate through authenticated merge", async () => {
  const store = storage(), p = product("variant-product", "shop-one", { variantType: "multi", combinations: [
    { sku: "storage-128", price: 100, stock: 4 }, { sku: "storage-256", price: 160, stock: 3 },
  ] });
  addGuestCartProduct(p, 1, "storage-128", { storage: store }); addGuestCartProduct(p, 2, "storage-256", { storage: store });
  const fixture = server(store, [p]);
  const result = await mergeGuestCart("session", fixture.options);
  expect(result.data.map(line => [line.variantSku, line.quantity, line.unitPrice])).toEqual([["storage-128", 1, 100], ["storage-256", 2, 160]]);
  expect(result.summary?.grandTotal).toBe(420);
});

test("an abandoned account plan cannot merge a later unrelated guest-cart generation", async () => {
  const store = storage(), first = product(), later = product("later-product");
  addGuestCartProduct(first, 2, "", { storage: store });
  const accountOne = server(store, [first, later]); accountOne.failNext();
  await expect(mergeGuestCart("first-session", accountOne.options)).rejects.toThrow();
  const accountTwo = server(store, [first, later]);
  await mergeGuestCart("second-session", { ...accountTwo.options, accountId: "account-two" });
  addGuestCartProduct(later, 1, "", { storage: store });
  await mergeGuestCart("first-session-again", accountOne.options);
  expect(accountOne.cart().map(line => line.productId)).toEqual([later._id]);
  expect(accountTwo.cart().map(line => line.productId)).toEqual([first._id]);
});

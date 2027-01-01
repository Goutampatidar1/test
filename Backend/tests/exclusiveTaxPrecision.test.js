const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

test("cart, checkout, customer, vendor and invoice agree on exclusive tax to paise precision", async (t) => {
  const settings = require("../utils/appCommerceSettings");
  const shipping = require("../utils/shippingAddress");
  const Product = require("../models/other/product");
  const Cart = require("../models/other/cart");
  const productId = new mongoose.Types.ObjectId();
  let shippingCharge = 0;
  const product = { _id: productId, name: "Fixture product", price: 150, discountType: "percentage", discountValue: 2,
    taxType: "exclusive", taxValue: 4, stock: 20, variantType: "single", role: "Admin" };
  // Existing cart intentionally has the old, rounded tax value of Rs. 6 each.
  const cart = { items: [{ product: productId, quantity: 2, unitPrice: 147, discountValue: 3, taxValue: 6, totalPrice: 306 }], save: async () => {} };
  t.mock.method(settings, "getConfiguredShippingCharge", async () => shippingCharge);
  t.mock.method(settings, "getPaymentMethodsConfig", async () => [{ type: "cod", isActive: true }]);
  t.mock.method(shipping, "getUserShippingAddress", async () => ({ _id: "fixture-address" }));
  t.mock.method(shipping, "toShippingAddressItem", async () => ({ _id: "fixture-address", ecomAvailable: true }));
  t.mock.method(Product, "findOne", () => ({ populate() { return this; }, lean: async () => product }));
  t.mock.method(Product, "find", () => ({ select() { return this; }, lean: async () => [product] }));
  t.mock.method(Cart, "findOne", () => Object.assign(Promise.resolve(cart), { select() { return this; }, lean: async () => cart }));
  t.mock.method(Cart, "updateOne", async (_filter, update) => {
    for (const [key, value] of Object.entries(update.$set || {})) cart.items[0][key.replace("items.$.", "")] = value;
    return { modifiedCount: 1 };
  });
  const fail = () => { throw new Error("Read-only checkout must not create an order or charge a payment"); };
  const Order = require("../models/other/order");
  t.mock.method(Order, "create", fail);
  t.mock.method(Product, "updateOne", fail);
  const { refreshCartTotals, validateCartForCheckout, setProductCartQuantity } = require("../utils/cart");
  const { validateCheckoutOrder } = require("../utils/ecomCheckout");
  const { toOrderDetailPayload, buildInvoicePayload } = require("../utils/ecomOrder");
  const { buildVendorPaymentDetail } = require("../utils/ecomVendorOrder");

  await t.test("4% tax: existing cart and quantity update both return 305.76", async () => {
    await refreshCartTotals(cart);
    assert.equal(cart.items[0].taxValue, 5.88);
    assert.equal(cart.items[0].totalPrice, 305.76);
    assert.equal(cart.taxTotal, 11.76);
    assert.equal(cart.grandTotal, 305.76);
    const result = await setProductCartQuantity("fixture-user", productId, { quantity: 2 });
    assert.equal(result.item.taxValue, 5.88);
    assert.equal(result.item.totalPrice, 305.76);
    assert.equal(result.cart.grandTotal, 305.76);
    const checkout = await validateCheckoutOrder("fixture-user", { addressId: "fixture-address", paymentMethod: "cod", totalAmount: 305.76 });
    assert.deepEqual(checkout.totals, { subTotal: 294, discountTotal: 6, taxTotal: 11.76, shippingCharge: 0, grandTotal: 305.76 });
    await assert.rejects(() => validateCheckoutOrder("fixture-user", { addressId: "fixture-address", paymentMethod: "cod", totalAmount: 306 }), { statusCode: 400 });
    const lines = await validateCartForCheckout(cart);
    const order = { _id: new mongoose.Types.ObjectId(), orderNumber: "FIXTURE", items: lines,
      ...checkout.totals, paymentMethod: "cod", paymentStatus: "pending", orderStatus: "pending", createdAt: new Date(), addressSnapshot: {} };
    const customer = toOrderDetailPayload(order);
    const vendor = buildVendorPaymentDetail(order, lines, 10);
    const invoice = buildInvoicePayload(order, { name: "Fixture Customer" }, "");
    assert.equal(customer.items[0].unitPrice, 147);
    assert.equal(customer.items[0].quantity, 2);
    assert.equal(customer.items[0].totalPrice, 305.76);
    assert.equal(customer.paymentDetail.taxTotal, 11.76);
    assert.equal(customer.paymentDetail.total, 305.76);
    assert.equal(vendor.taxAmount, 11.76);
    assert.equal(vendor.taxPercent, 4);
    assert.equal(vendor.total, customer.paymentDetail.total);
    assert.equal(vendor.adminCommissionAmount, 29.4);
    assert.equal(vendor.vendorEarnings, 276.36);
    assert.equal(invoice.summary.taxTotal, 11.76);
    assert.equal(invoice.summary.totalAmount, 305.76);
  });

  await t.test("2% tax, quantities and shipping retain paise without floating point tails", async () => {
    product.taxValue = 2;
    const result = await setProductCartQuantity("fixture-user", productId, { quantity: 2 });
    assert.equal(result.item.taxValue, 2.94);
    assert.equal(result.cart.taxTotal, 5.88);
    assert.equal(result.cart.grandTotal, 299.88);
    shippingCharge = 40;
    const checkout = await validateCheckoutOrder("fixture-user", { addressId: "fixture-address", paymentMethod: "cod", totalAmount: 339.88 });
    assert.equal(checkout.totals.grandTotal, 339.88);
    const three = await setProductCartQuantity("fixture-user", productId, { quantity: 3 });
    assert.equal(three.cart.taxTotal, 8.82);
    assert.equal(three.cart.grandTotal, 489.82);
  });

  await t.test("inclusive and zero tax never add tax twice", async () => {
    shippingCharge = 0;
    product.taxType = "inclusive";
    await setProductCartQuantity("fixture-user", productId, { quantity: 2 });
    assert.equal(cart.taxTotal, 0);
    assert.equal(cart.grandTotal, 294);
    product.taxType = "exclusive";
    product.taxValue = 0;
    await refreshCartTotals(cart);
    assert.equal(cart.taxTotal, 0);
    assert.equal(cart.grandTotal, 294);
  });

  await t.test("placed-order snapshots are not repriced when product tax changes", async () => {
    const item = { product: productId, quantity: 2, unitPrice: 147, discountValue: 3, taxValue: 6, taxPercent: 4, taxType: "exclusive", totalPrice: 306 };
    const oldOrder = { items: [item], subTotal: 294, discountTotal: 6, taxTotal: 12, shippingCharge: 0, grandTotal: 306 };
    const vendor = buildVendorPaymentDetail(oldOrder, oldOrder.items, 0, new Map([[String(productId), product]]));
    assert.equal(vendor.taxAmount, 12);
    assert.equal(vendor.total, 306);
  });
});

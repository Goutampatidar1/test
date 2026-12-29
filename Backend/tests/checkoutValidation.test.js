process.env.NODE_ENV = "test";
const test = require("node:test");
const assert = require("node:assert/strict");

test("validation shares checkout rules without creating orders, gateway sessions or changing stock", async context => {
  const Cart = require("../models/other/cart");
  const Order = require("../models/other/order");
  const Product = require("../models/other/product");
  const mock = (name, field, fn) => context.mock.method(require("../utils/" + name), field, fn);
  mock("appCommerceSettings", "getPaymentMethodsConfig", async () => [{ type: "online", isActive: true }]);
  mock("shippingAddress", "getUserShippingAddress", async () => ({ _id: "address" }));
  mock("shippingAddress", "toShippingAddressItem", async () => ({ _id: "address", ecomAvailable: true }));
  mock("cart", "refreshCartTotals", async () => {});
  let testSeller = false;
  mock("cart", "validateCartForCheckout", async () => [{ product: "product", vendor: testSeller ? "test-seller" : null, quantity: 1, unitPrice: 100, totalPrice: 100, discountValue: 0, taxValue: 0 }]);
  context.mock.method(Cart, "findOne", () => ({ lean: async () => ({ items: [{ quantity: 1 }], shippingCharge: 0 }) }));
  const fail = () => { throw Error("Validation must not write or charge"); };
  context.mock.method(Order, "create", fail);
  context.mock.method(Cart, "create", fail);
  context.mock.method(Cart, "updateOne", fail);
  context.mock.method(Product, "updateOne", fail);
  mock("razorpay", "createRazorpayOrder", fail);
  mock("userWallet", "debitUserWallet", fail);
  delete require.cache[require.resolve("../utils/ecomCheckout")];
  const { validateCheckoutOrder } = require("../utils/ecomCheckout");
  const body = { paymentMethod: "online", addressId: "address", totalAmount: 100 };
  const result = await validateCheckoutOrder("user", body);
  assert.equal(result.orderAllowed, true);
  assert.equal(result.totals.grandTotal, 100);
  await assert.rejects(() => validateCheckoutOrder("user", { ...body, totalAmount: 1 }), e => e.statusCode === 400 && !!e.errorCode);
  await assert.rejects(() => validateCheckoutOrder("user", { ...body, couponCode: "UNSUPPORTED" }), { errorCode: "COUPON_NOT_SUPPORTED" });
  const previous = process.env.ECOM_TEST_SELLER_ID;
  try {
    process.env.ECOM_TEST_SELLER_ID = "test-seller"; testSeller = true;
    await assert.rejects(() => validateCheckoutOrder("user", body), { errorCode: "TEST_STORE_ORDER_BLOCKED", statusCode: 400 });
  } finally { if (previous === undefined) delete process.env.ECOM_TEST_SELLER_ID; else process.env.ECOM_TEST_SELLER_ID = previous; }
});

const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

test("delivery check shares city/tehsil rule and performs no checkout/payment writes", async context => {
  const Cart = require("../models/other/cart"), Vendor = require("../models/entity/vendor"), Order = require("../models/other/order");
  const vendorId = new mongoose.Types.ObjectId();
  const mock = (name, key, fn) => context.mock.method(require("../utils/" + name), key, fn);
  mock("shippingAddress", "getUserShippingAddress", async (user, address) => { assert.equal(user, "qa-user"); assert.equal(address, "qa-address"); return {}; });
  mock("shippingAddress", "toShippingAddressItem", async () => ({ _id: "qa-address", ecomAvailable: true, city: "Mumbai", subDistrict: "Andheri" }));
  mock("cart", "validateCartForCheckout", async () => [{ vendor: vendorId }]);
  context.mock.method(Cart, "findOne", () => ({ lean: async () => ({ items: [{}] }) }));
  let tehsil = "Andheri";
  context.mock.method(Vendor, "find", () => ({ select: () => ({ lean: async () => [{ _id: vendorId, businessName: "QA Shop", city: "Mumbai", subDistrict: tehsil }] }) }));
  const fail = () => { throw Error("Must not write or charge"); };
  context.mock.method(Order, "create", fail);
  context.mock.method(Cart, "updateOne", fail);
  mock("userWallet", "debitUserWallet", fail);
  mock("razorpay", "createRazorpayOrder", fail);
  delete require.cache[require.resolve("../utils/ecomCheckout")];
  const { validateOrderDelivery } = require("../utils/ecomCheckout");
  assert.deepEqual(await validateOrderDelivery("qa-user", "qa-address"), { status: true, deliverable: true });
  tehsil = "Bandra";
  await assert.rejects(() => validateOrderDelivery("qa-user", "qa-address"), error => error.statusCode === 400 && error.vendorId === String(vendorId) && /QA Shop/.test(error.message));
});

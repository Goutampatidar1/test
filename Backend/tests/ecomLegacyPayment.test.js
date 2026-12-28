const { test } = require("node:test");
const assert = require("node:assert/strict");
const Order = require("../models/other/order");
const Transaction = require("../models/other/transaction");
const razorpay = require("../utils/razorpay");
const AppError = require("../utils/AppError");

function legacyConfirmation(t, providerFailure = false) {
  const order = {
    _id: "0123456789abcdef01234567",
    paymentMethod: "online",
    paymentStatus: "paid",
    orderStatus: "pending",
    grandTotal: 500,
  };
  const transaction = {
    gatewayOrderId: "order_testLegacy",
    paymentMethod: "online",
    status: "success",
    amount: 500,
    currency: "INR",
    providerResponse: {},
  };
  const originals = {
    orderFind: Order.findOne,
    orderUpdate: Order.updateOne,
    transactionFind: Transaction.findOne,
    verify: razorpay.verifyCapturedEcomPayment,
  };
  let writes = 0;
  Order.findOne = async () => order;
  Order.updateOne = async () => { writes++; };
  Transaction.findOne = () => ({ lean: async () => transaction });
  if (providerFailure) {
    razorpay.verifyCapturedEcomPayment = async () => {
      throw new AppError("Synthetic provider unavailable", 502);
    };
  }
  const filename = require.resolve("../utils/ecomCheckout");
  delete require.cache[filename];
  const { confirmEcomOrderPayment } = require(filename);
  t.after(() => {
    Order.findOne = originals.orderFind;
    Order.updateOne = originals.orderUpdate;
    Transaction.findOne = originals.transactionFind;
    razorpay.verifyCapturedEcomPayment = originals.verify;
    delete require.cache[filename];
  });
  return {
    confirm: (body) => confirmEcomOrderPayment("user-qa", order._id, body),
    assertPreserved() {
      assert.equal(order.paymentStatus, "paid");
      assert.equal(writes, 0);
    },
  };
}

test("legacy paid order retains its historical state when confirmation proof is missing", async (t) => {
  const legacy = legacyConfirmation(t);
  await assert.rejects(legacy.confirm({}), /razorpay_payment_id is required/);
  legacy.assertPreserved();
});

test("legacy paid order retains its historical state when an unrelated gateway order is supplied", async (t) => {
  const legacy = legacyConfirmation(t);
  await assert.rejects(legacy.confirm({ razorpay_order_id: "order_other" }), /does not match/);
  legacy.assertPreserved();
});

test("legacy paid order retains its historical state when the payment provider is unavailable", async (t) => {
  const legacy = legacyConfirmation(t, true);
  await assert.rejects(legacy.confirm({ razorpay_payment_id: "pay_testLegacy" }), /provider unavailable/);
  legacy.assertPreserved();
});

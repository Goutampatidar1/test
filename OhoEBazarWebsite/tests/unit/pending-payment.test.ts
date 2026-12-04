import { beforeEach, describe, expect, it, vi } from "vitest";
import { readPendingPayment } from "../../src/shop/Checkout";

const token = "synthetic-account-identifier";
const key = "oho-pending-payment-" + token.slice(-24);
const saved = {
  orderId: "qa-order",
  requiresPayment: true,
  savedAt: Date.now(),
  razorpay: {
    keyId: "qa-key",
    orderId: "qa-gateway-order",
    amountPaise: 129900,
    currency: "INR",
  },
  totals: { subTotal: 1299, shippingCharge: 0, taxTotal: 0, grandTotal: 1299 },
};
describe("pending payment recovery", () => {
  const values = new Map<string, string>();
  beforeEach(() => {
    values.clear();
    vi.stubGlobal("sessionStorage", {
      getItem: (name: string) => values.get(name) ?? null,
    });
  });
  it("restores the existing gateway order and authoritative saved summary", () => {
    values.set(key, JSON.stringify(saved));
    expect(readPendingPayment(token)).toEqual(saved);
  });
  it("isolates account sessions and ignores signed-out shoppers", () => {
    values.set(key, JSON.stringify(saved));
    expect(readPendingPayment("another-account")).toBeNull();
    expect(readPendingPayment("")).toBeNull();
  });
  it("ignores malformed and expired browser storage", () => {
    values.set(key, "broken-json");
    expect(readPendingPayment(token)).toBeNull();
    values.set(
      key,
      JSON.stringify({ ...saved, savedAt: Date.now() - 86400001 }),
    );
    expect(readPendingPayment(token)).toBeNull();
  });
  it("continues safely when browser storage is blocked", () => {
    vi.stubGlobal("sessionStorage", {
      getItem: () => {
        throw Error("blocked");
      },
    });
    expect(readPendingPayment(token)).toBeNull();
  });
});

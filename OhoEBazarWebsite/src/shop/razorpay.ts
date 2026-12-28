export type RazorpayResult = {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
};

export type RazorpayOrderDetails = {
  keyId: string;
  orderId: string;
  amountPaise: number;
  currency: string;
};

type RazorpayCtor = new (options: object) => {
  open(): void;
  on(event: string, fn: (r: { error?: { description?: string } }) => void): void;
};

export function loadRazorpay(): Promise<RazorpayCtor> {
  const w = window as unknown as { Razorpay?: RazorpayCtor };
  if (w.Razorpay) return Promise.resolve(w.Razorpay);
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () =>
      w.Razorpay ? resolve(w.Razorpay) : reject(Error("The payment window could not load."));
    script.onerror = () =>
      reject(Error("The payment window could not load. Check your connection."));
    document.head.append(script);
  });
}

/** Opens Razorpay (UPI, cards, net banking). Resolves only on success; closing the window rejects. */
export async function collectRazorpayPayment(
  razorpay: RazorpayOrderDetails,
  description: string,
): Promise<RazorpayResult> {
  const Razorpay = await loadRazorpay();
  return new Promise((resolve, reject) => {
    let lastFailure = "";
    const rzp = new Razorpay({
      key: razorpay.keyId,
      order_id: razorpay.orderId,
      amount: razorpay.amountPaise,
      currency: razorpay.currency,
      name: "OHO E-Bazar",
      description,
      theme: { color: "#F5A524" },
      handler: resolve,
      modal: {
        ondismiss: () => reject(Error(lastFailure || "Payment was not completed.")),
      },
    });
    rzp.on("payment.failed", (r) => {
      lastFailure = r?.error?.description || "Payment failed.";
    });
    rzp.open();
  });
}

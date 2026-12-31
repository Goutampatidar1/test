import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

async function setupWalletMocks(page) {
  let balance = 250;
  const transactions = [
    {
      _id: "tx-1",
      transactionId: "pay_seed_1",
      transactionIdLabel: "#pay_seed_1",
      title: "Wallet Top-up",
      type: "topup",
      direction: "credit",
      directionLabel: "Credit",
      amount: 500,
      signedAmountLabel: "+₹500",
      status: "success",
      statusLabel: "Success",
      remarks: "Wallet top-up",
      dateTimeLabel: "27 Dec 2026, 2:00 PM",
    },
    {
      _id: "tx-2",
      transactionId: "WPO-1024",
      transactionIdLabel: "#WPO-1024",
      title: "Order Payment",
      type: "payment",
      direction: "debit",
      directionLabel: "Debit",
      amount: 250,
      signedAmountLabel: "-₹250",
      status: "success",
      statusLabel: "Success",
      referenceNumber: "ORD-1024",
      remarks: "Paid using wallet",
      dateTimeLabel: "28 Dec 2026, 10:30 AM",
    },
  ];

  await page.addInitScript(() => {
    sessionStorage.setItem("oho.shop.session", "qa-wallet-token");
    window.Razorpay = class MockRazorpay {
      constructor(opts) {
        this.opts = opts;
      }
      on() {}
      open() {
        setTimeout(() => {
          this.opts.handler({
            razorpay_order_id: this.opts.order_id,
            razorpay_payment_id: "pay_qa_wallet_500",
            razorpay_signature: "sig_qa_wallet_500",
          });
        }, 10);
      }
    };
  });

  await page.route(/https:\/\//, (route) => route.abort());
  const respond = (route, data, extra = {}, status = 200) =>
    route.fulfill({
      status,
      contentType: "application/json",
      body: JSON.stringify({ status: status === 200, message: "OK", data, ...extra }),
    });

  await page.route(/\/api\/public\/app-config/, (route) =>
    respond(route, [{ payment_methods: [{ type: "online", isActive: true }, { type: "wallet", isActive: true }] }]),
  );
  await page.route(/\/api\/user\/auth\/me/, (route) =>
    respond(route, [{ user: { name: "QA Wallet User", email: "qa@example.com", phone: "9000000000" } }]),
  );
  await page.route(/\/api\/user\/shipping-addresses/, (route) => respond(route, []));
  await page.route(/\/api\/user\/cart(?:\?|$)/, (route) => respond(route, []));
  await page.route(/\/api\/user\/wishlist/, (route) => respond(route, []));
  await page.route(/\/api\/user\/order-history/, (route) => respond(route, []));
  await page.route(/\/api\/user\/wallet(?:\?|$)/, (route) =>
    respond(route, [{ walletBalance: balance, walletBalanceLabel: `₹${balance}` }]),
  );
  await page.route(/\/api\/user\/wallet\/transactions/, (route) => {
    const url = new URL(route.request().url());
    const direction = url.searchParams.get("direction") || "";
    const search = (url.searchParams.get("search") || "").trim().toLowerCase();
    const filtered = transactions.filter((row) => {
      if (direction && row.direction !== direction) return false;
      if (search) {
        const hay = `${row.title} ${row.transactionId} ${row.referenceNumber || ""} ${row.remarks || ""}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });
    return respond(route, filtered, {
      walletBalance: balance,
      pagination: { page: 1, limit: 10, total: filtered.length, pages: 1 },
    });
  });
  await page.route(/\/api\/user\/wallet\/topup\/order/, (route) => {
    const body = route.request().postDataJSON();
    return respond(route, [
      {
        amount: body.amount,
        keyId: "rzp_test_qa",
        orderId: "order_qa_wallet_500",
        razorpay: {
          keyId: "rzp_test_qa",
          orderId: "order_qa_wallet_500",
          amountPaise: Math.round(body.amount * 100),
          currency: "INR",
        },
      },
    ]);
  });
  await page.route(/\/api\/user\/wallet\/add/, (route) => {
    const body = route.request().postDataJSON();
    balance += Number(body.amount);
    transactions.unshift({
      _id: "tx-new",
      transactionId: body.razorpay_payment_id,
      transactionIdLabel: `#${body.razorpay_payment_id}`,
      title: "Wallet Top-up",
      type: "topup",
      direction: "credit",
      directionLabel: "Credit",
      amount: Number(body.amount),
      signedAmountLabel: `+₹${Number(body.amount)}`,
      status: "success",
      statusLabel: "Success",
      remarks: "Wallet top-up",
      dateTimeLabel: "28 Dec 2026, 6:55 PM",
    });
    return respond(route, [
      {
        transaction_id: body.razorpay_payment_id,
        amount: Number(body.amount),
        walletBalance: balance,
        alreadyCredited: false,
        status: "success",
      },
    ]);
  });
}

test("@e2e account opens wallet, filters history, and verifies Razorpay top-up", async ({ page }) => {
  await setupWalletMocks(page);
  await page.goto("/account");

  await expect(page.locator(".accountSidebar nav").getByRole("button", { name: /Wallet/ })).toContainText("₹250");
  await page.locator(".accountSidebar nav").getByRole("button", { name: /Wallet/ }).click();

  await expect(page.getByRole("heading", { name: "Wallet & transactions" })).toBeVisible();
  await expect(page.locator(".walletBalanceCard__amount")).toHaveText("₹250");
  await expect(page.locator(".walletTxRow")).toHaveCount(2);

  await page.getByRole("button", { name: "Debits", exact: true }).click();
  await expect(page.locator(".walletTxRow")).toHaveCount(1);
  await expect(page.locator(".walletTxRow")).toContainText("ORD-1024");

  await page.getByRole("button", { name: "All", exact: true }).click();
  await expect(page.locator(".walletTxRow")).toHaveCount(2);

  await page.getByRole("button", { name: "+₹500" }).click();
  await page.getByRole("button", { name: /Add money securely/i }).click();

  const popup = page.locator("dialog.accountFeedback");
  await expect(popup).toBeVisible();
  await expect(popup).toContainText("Wallet updated");
  await expect(popup).toContainText("₹500 verified and added to your wallet.");
  await popup.getByRole("button", { name: "OK", exact: true }).click();
  await expect(popup).toHaveCount(0);

  await expect(page.locator(".walletBalanceCard__amount")).toHaveText("₹750");
  await expect(page.locator(".walletTxRow")).toHaveCount(3);
  await expect(page.locator(".walletTxRow").first()).toContainText("#pay_qa_wallet_500");
});

test("@e2e login and registration show the feedback popup on OTP send and sign-in", async ({ page }) => {
  await page.route(/https:\/\//, (route) => route.abort());
  const respond = (route, data, status = 200) =>
    route.fulfill({
      status,
      contentType: "application/json",
      body: JSON.stringify({ status: status === 200, message: "OK", data }),
    });
  await page.route(/\/api\/public\/categories/, (route) => respond(route, []));
  await page.route(/\/api\/public\/products/, (route) => respond(route, [], 200));
  await page.route(/\/api\/user\/auth\/otp\/send/, (route) => respond(route, [{ sent: true }]));
  await page.route(/\/api\/user\/auth\/otp\/verify/, (route) => respond(route, [{ token: "qa-login-token" }]));
  await page.route(/\/api\/user\/auth\/me/, (route) =>
    respond(route, [{ user: { name: "QA Shopper", phone: "9876543210" } }]),
  );
  await page.route(/\/api\/user\/shipping-addresses/, (route) => respond(route, []));
  await page.route(/\/api\/user\/wallet(?:\?|$)/, (route) => respond(route, [{ walletBalance: 100 }]));
  await page.route(/\/api\/user\/cart(?:\?|$)/, (route) => respond(route, []));
  await page.route(/\/api\/user\/wishlist/, (route) => respond(route, []));

  await page.goto("/account");
  await page.getByLabel("Mobile number").fill("9876543210");
  await page.getByRole("button", { name: "Send code", exact: true }).click();

  const popup = page.locator("dialog.accountFeedback");
  await expect(popup).toBeVisible();
  await expect(popup).toContainText("Verification code sent");
  await popup.getByRole("button", { name: "OK", exact: true }).click();
  await expect(popup).toHaveCount(0);

  const otpBoxes = page.locator(".otpBoxes input:not([type='hidden'])");
  await otpBoxes.nth(0).fill("1");
  await otpBoxes.nth(1).fill("2");
  await otpBoxes.nth(2).fill("3");
  await otpBoxes.nth(3).fill("4");

  await expect(popup).toBeVisible();
  await expect(popup).toContainText("Welcome back!");
  await popup.getByRole("button", { name: "OK", exact: true }).click();

  await expect(page.getByRole("heading", { name: "Your details", exact: true })).toBeVisible();
  await expect(page.locator(".accountSidebar nav").getByRole("button", { name: /Wallet/ })).toContainText("₹100");
});

test("@a11y wallet page has no serious or critical axe violations", async ({ page }) => {
  await setupWalletMocks(page);
  await page.goto("/wallet");
  await expect(page.getByRole("heading", { name: "Wallet & transactions" })).toBeVisible();
  const scan = await new AxeBuilder({ page }).analyze();
  expect(scan.violations.filter((v) => v.impact === "serious" || v.impact === "critical")).toEqual([]);
});

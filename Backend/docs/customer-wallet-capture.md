# Customer wallet capture compatibility

`POST /api/user/wallet/add` continues to accept an authenticated customer request:

```json
{ "transaction_id": "pay_example", "amount": 123.45 }
```

The response envelope and fields are unchanged: `status`, `message`, `data[0].transaction_id`, `razorpay_payment_id`, `razorpay_order_id`, `amount`, `amountLabel`, `walletBalance`, `walletBalanceLabel`, `alreadyCredited` and transaction `status`. A repeat for the same customer/payment/amount succeeds with the current balance without another credit or capture. A different customer or amount is rejected.

For legacy app payments with no Razorpay order, the server fetches the payment, requires exact INR/paise amount and an authorized or captured, unrefunded payment. Existing provider ownership/purpose notes and checkout/shared payment claims are checked before capture. An authorized payment is captured via `POST /v1/payments/:id/capture` with the verified amount and INR currency. Already-captured payments skip capture. A capture error is logged using only operation, HTTP status and provider error code; an authoritative re-fetch can resolve a concurrent capture or lost response. Otherwise verification fails without wallet credit. No provider credentials, request bodies or customer/payment details are logged.

Orders-API payments still require their matching persisted top-up session. Unknown gateway orders cannot be adopted as wallet payments. The existing `/api/user/wallet/topup/confirm` alias and website/add-to-wallet checkout callers share the same implementation. The existing `/api/user/wallet/topup/order` route remains available; no new create-order API or app change was added.

After successful provider capture, the shared payment claim, unique `WalletTransaction.transactionId` ledger record and customer balance increment commit in a MongoDB transaction. Ledger fields include `direction: "credit"`, `source: "razorpay"`, `reference: payment ID`, retaining existing type/gateway fields and history formatting. Failed writes roll back all three; the same captured payment can be safely retried. Cross-flow ecommerce replay claims are preserved. Legacy orderless callbacks without ownership notes necessarily bind to the authenticated account on the first successful claim; future Orders-API adoption can establish ownership before payment. Provider behavior follows the documented [Razorpay Payments API](https://razorpay.com/docs/api/payments/).

## Database prerequisite

MongoDB must support transactions (replica set or sharded cluster). The endpoint checks this before fetching/capturing a new payment. Standalone/unavailable databases return 503 and no capture or credit occurs. There is deliberately no separate balance/ledger write fallback. Existing successfully credited replays still return their current balance. Production topology has not been inspected or changed.

## Local verification

`RUN_WALLET_CAPTURE_DB_TEST=1 node --test tests/walletCapture.test.js` uses only a disposable database on the isolated loopback replica set `mongodb://127.0.0.1:27018/?replicaSet=ohoWalletQa`. Tests never read the configured application database and mock every Razorpay request. They exercise the real authenticated routes, actual unique indexes and database transactions: legacy authorized/captured payments, concurrent retries, wrong amounts/currency/status/refunds/ownership, provider outages and capture failure, lost capture response, balance-write rollback/retry, current-balance replay, cross-flow rejection, the confirmation alias and standalone topology rejection. Run `npm test` for the complete existing backend suite.

Verified locally: the full backend suite with all isolated integration flags enabled passed 284 tests, with no failures or skips. No website files or mobile code changed.

## Existing authorized live payments

No live dashboard, payment, wallet or production database was accessed. An authorized operator must reconcile Transactions → Payments in Razorpay with the customer's wallet ledger and intended wallet top-up amount. Capture and credit only a verified, uncredited wallet top-up tied to that customer; use the same idempotent endpoint under the customer's authorized context or an approved audited reconciliation process. A dashboard capture alone does not create a wallet ledger entry. If the payment is left uncaptured, follow Razorpay's configured authorization expiry/refund policy. Never ask the customer to pay a second time to repair wallet confirmation. Do not automatically capture all merchant authorized payments: they may belong to orders, venue bookings or another customer.

Deployment, dashboard configuration, production topology changes and live reconciliation were not performed as part of local development.

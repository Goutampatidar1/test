# Service vendor wallet

Service earnings become available only when a booking is `delivered` (Completed),
its payment status is `paid`, its collected amount covers the full total, and its
remaining amount is zero. A token deposit, confirmation, or completion without
full payment does not release earnings.

Settlement uses the booking's saved `adminCommissionAmount` and percentage, never
current App Settings or the service's current price. Example: total INR 1,000,
saved commission INR 100 -> wallet credit INR 900. A saved zero commission remains
zero. Admin-owned services have no vendor payout.

The settlement ledger has one unique document per booking. Retries and concurrent
calls cannot increment the wallet twice. The balance is derived from active ledger
credits with a live booking eligibility check, rather than an independently
incremented counter. Cancelled/refunded bookings are excluded immediately, even
when cancellation races with settlement. Partial refunds hold the entire credit
because the existing booking schema has no authoritative partial-refund amount.

## Customer-app / vendor-app contract

All paths require a **service vendor** Bearer access token (`venueVendor` role):

- `GET /api/venue-vendor/wallet`
- `GET /api/venue-vendor/wallet/balance`
- `GET /api/venue-vendor/wallet/transactions?page=1&limit=20`

Summary response:

```json
{
  "status": true,
  "message": "Service vendor wallet fetched",
  "data": [{
    "walletBalance": 900,
    "walletBalanceLabel": "INR 900",
    "totalEarnings": 900,
    "totalEarningsLabel": "INR 900",
    "adminCommissionAmount": 100,
    "settledBookings": 1,
    "settlementPolicy": "completed_and_fully_paid"
  }]
}
```

Amount labels use the INR currency symbol in the actual API. Transaction rows
include `orderId`, `bookingId`, `orderNumber`, `transactionId`, `amount`,
`grossAmount`, `adminCommissionPercent`, `adminCommissionAmount`,
`direction: "credit"`, `category: "booking_earning"`, `status: "success"` and
`processedAt`. `pagination` and wallet summary fields are top-level on the
transactions response. Empty history returns `status: true, data: []`.

For an explicit **both-account** registration, the service account is linked to
one shop account by an exact canonical phone match. Service earnings are projected
into that shop's actual wallet balance and normal wallet transaction history.
The existing `GET /api/vendor/wallet`, `/balance` and `/transactions` therefore
include completed, fully paid service earnings. These read paths also accept a
service token as a compatibility alias. The service paths return the same shared
wallet for linked both accounts. Unrelated or ambiguous phone matches are never
linked. Service-only accounts continue to use their own service settlement ledger.

Shared history includes `category: "service_earning"` credits and
`category: "service_earning_reversal"` cancellation debits, with the booking ID
and booking number in the usual order fields. `category=order_earning` also
includes service earnings for existing clients. Shared wallet debits and the
existing shop-authenticated withdrawal flow use the actual credited balance.
There is no new service-only withdrawal endpoint or bank payout.

A booking's wallet owner is bound when first projected. Atomic replay guards on
the wallet document ensure both a balance credit and reversal happen once.
Interrupted transaction-history writes are repaired by retries without crediting
the balance twice. Reads reconcile prior service-only settlements into the shared
wallet for linked both accounts and repair missed cancellation reversals.

Settlement runs on vendor completion, admin booking updates, and payment
completion. Wallet reads also reconcile eligible older bookings safely, without
reapplying today's commission. Old records lacking an owning vendor or an
unambiguous full payment remain uncredited for manual reconciliation.

Vendor detail reads and status changes no longer infer payment receipt from
`confirmed`/`processing` alone.

## Local verification

- `npm test`: 237 tests passed, including shared-wallet regression tests.
- Isolated loopback MongoDB fixtures: token withheld; completion with outstanding
  balance withheld; remaining payment after completion releases INR 900; 20
  concurrent retries produce one credit; another vendor sees zero; authenticated
  summary/history work; cancellation/refund removes the credit.
- Synthetic payment-ledger updates only; no gateway charge, real customer order,
  production database change, withdrawal, or bank payout. Test database removed.

Shared-wallet regression verification uses an isolated loopback MongoDB database:
existing service settlement -> actual shared balance; 20 concurrent wallet reads
credit once; shop/service tokens and both URL families agree; history contains
the booking and commission-adjusted amount; service funds can be debited; token
payments stay withheld; another vendor stays isolated; repeated cancellation
reverses once. Fixtures are removed afterwards. Live bookings are not accessed.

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

Use the service token and these paths in service mode, including both-account
registrations. Existing shop wallet routes remain scoped to the shop account;
service earnings are not mixed into or spent by the shop wallet. No service
withdrawal endpoint or bank payout is introduced by this change. The mobile
client source is not present here and must connect its service wallet screen to
these paths.

Settlement runs on vendor completion, admin booking updates, and payment
completion. Wallet reads also reconcile eligible older bookings safely, without
reapplying today's commission. Old records lacking an owning vendor or an
unambiguous full payment remain uncredited for manual reconciliation.

Vendor detail reads and status changes no longer infer payment receipt from
`confirmed`/`processing` alone.

## Local verification

- `npm test`: 234 tests passed.
- Isolated loopback MongoDB fixtures: token withheld; completion with outstanding
  balance withheld; remaining payment after completion releases INR 900; 20
  concurrent retries produce one credit; another vendor sees zero; authenticated
  summary/history work; cancellation/refund removes the credit.
- Synthetic payment-ledger updates only; no gateway charge, real customer order,
  production database change, withdrawal, or bank payout. Test database removed.

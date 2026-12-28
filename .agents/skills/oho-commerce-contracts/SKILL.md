---
name: oho-commerce-contracts
description: Implement or verify Oho E-Bazar catalog, cart and checkout integrations, including local end-to-end order tests and metadata checks on public product pages.
---

# Commerce contracts

Trace the customer action from `OhoEBazarWebsite/src/shop/Shop.tsx` or `Checkout.tsx` through the request helper in `src/shop/api.ts` to its Express route and controller under `Backend`. The existing client normalizes media URLs and consumes an envelope with a data array and optional totals and pagination. Preserve these contracts for the storefront and mobile callers.

For cart and checkout changes, exercise the actual selected variant, quantity, minimum order quantity and vendor. Include the sign-in handoff when adding as a guest. Delivery eligibility depends on vendor city and tehsil, and payment availability comes from public app configuration. Let the backend establish stock, eligibility, accepted payment and totals.

For an order-writing test, inspect the effective browser API origin and the backend database target before sending the request. Use the isolated local database with fixture stock, customer, vendor and matching delivery address. Use a configured test payment method. Exercise the shop in a fresh browser context and verify the receipt against order history, persisted quantity and amount, remaining stock and cleared cart. Record the local order number and outcome. Keep authentication tokens, delivery codes and personal addresses out of reports.

For public catalog SEO work, compare the initial HTTP document and the hydrated title, canonical URL and structured data on the specific product URL. A client-side dialog URL can return the same HTML as the catalog. Confirm prices and availability in any product metadata against the public API. Check that private account, cart and order data are absent from indexable output.

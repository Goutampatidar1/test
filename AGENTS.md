# OHO E-Bazar development

## Local-only workflow

- Work directly in `E:/oho/test`. Before a major edit, back up the affected local files outside the working tree and verify the copies. Preserve the existing Git directory. Use the local filesystem for collaboration. Do not create remote repositories, authenticate to GitHub, commit, push, pull or upload source code.
- Run the storefront on loopback with the existing local API. Preserve database connections, backend business logic and mobile contracts. Use only explicitly authorized endpoints. Send only public documentation questions to external documentation tools. Keep code, credentials, logs and customer data local.
- Test every website change with Playwright on localhost. Fix verified frontend bugs and build failures, rerun the affected checks and share the local preview URL. Use fixtures or an isolated test database for writes. Never create real production orders or payments.
- Keep production infrastructure outside local development. Deployment requires a separate explicit request.

## Applications and contracts

- Verify the animated homepage at `/`, the commerce catalogue at `/shop`, canonical product links, and the story alias at `/story`. During local development, Vite serves crawlable product HTML and a local-only sitemap through `OhoEBazarWebsite/storefront-seo.ts`. Keep private account and order details out of public metadata.

- `OhoEBazarWebsite` contains the public React and TypeScript site. Vite selects the informational site and the shop in `src/main.tsx`. Check both entry points when changing shared assets or routing.
- `Backend` is the CommonJS Express API. Follow the route through authentication middleware, controllers and Mongoose models before changing an integration. Keep request fields, status codes, response envelopes, pagination, media URL handling and existing client behavior compatible.
- `AdminPannel` and `VenueVendorPanel` are separate Vite applications with their own dependencies. The mobile application also consumes backend contracts. Preserve its behavior even when its source is outside this checkout.
- Run npm commands in the application that owns the change. Review its package scripts, lockfile and nearby implementations. Preserve existing conventions, use established helpers, and limit edits to the requested behavior.

## Coordinating specialists

Project roles live in `.codex/agents/`. Choose roles by their descriptions. The lead architect maps dependencies and assigns an owner to each writable path. The design director and UX specialist agree on user-visible behavior with the implementer. Animation, API, cart, checkout and media specialists own the specific components or services assigned to them. Accessibility, SEO, performance, security, QA and review specialists provide evidence in their areas.

Parallelize independent work. Give each implementer explicit paths. Keep shared contracts, styles, package manifests and lockfiles under one writer at a time. When two changes require the same file, sequence those edits and reread the current version before integration. Preserve pre-existing work and report verification gaps to the lead.

## Interface, motion and performance

- Use the existing logo and homepage tokens for brand continuity. Keep prices, stock, selected variants, totals and checkout actions readable across phone, tablet and desktop widths.
- Keep primary actions operable with a keyboard and touch. Label controls, preserve visible focus, return focus after a dialog closes, and announce meaningful errors or changes to assistive technology.
- Respect reduced-motion preferences. Scope GSAP timelines, observers and input handlers to their component lifetime, including cleanup during React Strict Mode remounts. Keep one animation engine responsible for each animated property.
- Provide a usable static view while optional 3D, media or animation code loads or fails. Reserve image dimensions, defer heavy effects off the critical path, and compare bundle size and local performance traces when changing those features.

## Data, security and local verification

- Keep credentials, tokens, signing keys and connection strings server-side. Use redacted logs and synthetic fixtures. Review authorization and input validation at the API boundary and verify authoritative prices, inventory and payment state on the server.
- Keep S3 storage private. Use the existing authorized media delivery path or scoped, short-lived access appropriate to the item. Validate media type and size server-side, enforce ownership, and scope object operations to the intended keys. Keep AWS access keys out of browser bundles and git.
- Verify the actual API URL and database before running a seed, migration or order test. Use an isolated local database and a test payment provider or local cash-on-delivery flow. Store screenshots, traces and reports locally and exclude real customer data.
- Run the affected application's build and existing tests. For backend changes run `npm test` in `Backend`. For storefront changes run `npm run build` and the applicable lint and browser checks in `OhoEBazarWebsite`. For shopping changes exercise selection, sign-in, cart updates, delivery eligibility, checkout and confirmation at the appropriate level.
- Report the environment, inputs, checks run and observed outcomes. Distinguish browser, API, database and simulated evidence. The production workflow runs on pushes to `main`. Keep local setup and verification off that deployment path. Production releases, infrastructure, DNS, payments, media storage and data migrations require their own explicitly authorized task.

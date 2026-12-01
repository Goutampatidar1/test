# redesign-3d — report

Branch `redesign-3d`, not merged and not deployed. Every part is a separate commit (`git log main..redesign-3d`).

## What changed
| Part | Result |
|---|---|
| 1 Audit | `AUDIT.md`: stack, working features, risks. Baseline commit of the existing in-progress storefront. |
| 2 Design system | `src/styles/tokens.css` ("Digital Bazaar, after dark"): colours, fluid type scale, 8px spacing, radii, 3 shadows + lantern glow, layout and motion tokens, marigold focus ring. Self-hosted fonts (Fraunces, Yatra One, Mukta) replace Google Fonts; the two most-used files are preloaded. The whole storefront moved onto the tokens (dark theme). Dev-only style guide at `/design-system`. |
| 3 Motion library | `src/lib/motion`: `Reveal` (card stagger / image clip + scale), `Parallax`, `PinSection`, `Counter`, velocity-reactive `Marquee`, `useScrollProgress`, `ScrollProgressBar`, plus the existing `SplitText`, `Magnetic`, `HorizontalGallery`, `SmoothScroll` (Lenis on the GSAP ticker, lerp 0.1). All GSAP work is reverted on unmount and skipped for reduced motion. |
| 4 Home | `/` merges the story and the shop: 3D hero → story chapters → film → category marquee → featured products → categories → catalog → sellers → artisans → featured shops → deals → trust → final CTA → footer, with one header, bag and checkout. Header is transparent over the hero, blurred after 80px, hides on scroll down and returns on scroll up/focus. Marigold scroll progress bar. `/story` redirects to `/` (client + Apache 301, fragment kept). |
| 5 Commerce | Existing flow kept intact (catalog filters, product dialog with variants and stock, wishlist, bag, fly-to-bag, checkout with COD/wallet, tracking, account). Added marigold confetti on order success and 8°-max tilt + cursor glow on category tiles. |
| 6/7 Quality | Contrast, label-in-name and touch-target fixes found by the new tests; Playwright matrix, visual baselines, Lighthouse. |

## Routes
`/` home (also `/shop`, `/shop?product=<id>`, `/products/<id>-<slug>`), `/story` → `/` (301), `/design-system` (dev only), anything else → 404.

## Libraries added
`@fontsource-variable/fraunces`, `@fontsource/mukta`, `@fontsource/yatra-one`. Everything else in the brief was already installed. Deliberately not added: `pixelmatch`/`pngjs` (Playwright `toHaveScreenshot` already diffs with pixelmatch), `embla-carousel-react` (scroll-snap rails already exist), `lottie-react` (no assets), `@google/model-viewer` (no product has a GLB yet).

## Test results (local, Windows)
- `npm run test:all`: lint 0 errors (35 pre-existing warnings, unchanged), `tsc -b` clean, unit 4/4, Playwright **150/150** (Chromium + Firefox).
- Matrix: 7 viewports (360×740 … 1920×1080) × home / product / 404 for overflow, clipped headings, axe (0 serious/critical) and full-page visual baselines (`tests/__screenshots__/<browser>/`, 42 images, `maxDiffPixelRatio` 0.001, prices masked); scroll storyboard at 0–100% on desktop and mobile (screenshots attached to the HTML report); 44px touch targets; header never covers a focused input; clean console; `/story` redirect; browse → product → add to bag.
- WebKit: installed but does not launch on this Windows machine. The project is opt-in: `PW_WEBKIT=1 npm run test:all` on macOS/Linux CI.

## Added after the first report
- **Online payment**: UPI, cards and net banking through Razorpay, using the backend flow the mobile app already uses (`/user/checkout` → Razorpay Checkout → `/user/confirm-order-payment/:id`). Shown only when the backend enables "online". A closed payment window keeps the order "awaiting payment" and **Retry payment** reopens the same Razorpay order (no duplicates). COD and wallet unchanged. Live config: online and Razorpay are enabled, so this takes real payments once deployed.
- **Page URLs**: `/cart`, `/checkout`, `/account`, `/orders`, `/products`, `/category/<id>`, `/shop/<seller-id>` (signed-out visitors sign in first, then continue).
- **Ratings and reviews** in the product dialog: average, 5→1 star bars, newest reviews (public reviews API).
- **3D viewer**: optional `.glb` per product (new backend field `model3d`, admin "3D model (.glb)" field). Rotate/zoom, auto-rotate, poster, Draco/Meshopt, DPR ≤ 1.5, "View in your room" (Android Scene Viewer). A broken model hides the viewer; photos keep working.
- **Performance**: static branded splash paints before the app JavaScript; layout-shift fixes; lower chapters lazy-load.
- **CI**: `.github/workflows/website-tests.yml` runs everything (incl. WebKit) on Linux for pull requests and pushes to `redesign-3d`. It never deploys.

## Lighthouse (mobile, QA build, median of 3 runs on this machine)
| Page | Perf | A11y | Best practices | LCP | CLS | TBT |
|---|---|---|---|---|---|---|
| `/` | 84 (runs 84/86/84; earlier sessions 87-89) | 100 | 100 | 1.0 s | 0.019 | 338 ms |
| product | 88 | 100 | 100 | 1.2 s | 0.030 | 292 ms |

SEO is not measured locally: the preview server adds `noindex` on purpose; production `index.html` does not. `npm run test:perf` fails if the median performance, accessibility or best-practices drop, or CLS exceeds 0.05; simulated LCP is a warning (the splash paints ~0.1 s after the HTML in the observed trace). The home page is at the 85 line; the remaining cost is ~340 ms of main-thread work from the story and shop code.

## Not done, and why
- **Coupons**: e-commerce checkout has no coupon support in the backend. Needs your rules (percentage/flat, minimum order, who funds it, per-user limits, expiry) before building the backend model, validation, admin screen and checkout field.
- **iOS AR**: needs a `.usdz` file per product; Android AR works from the `.glb`.
- **Delivery estimate in days by PIN**: the backend only answers "do we deliver here"; the dialog shows that.
- **WebKit locally**: no WSL/Docker on this Windows machine; covered by the CI workflow once the branch is pushed.
- **Catalog data**: test products, screenshots used as photos and five missing images need cleaning in the admin panel (deleting data is your call).

## Adding a 3D model to a product
Binary glTF (`.glb`), Draco or Meshopt compressed, under ~5 MB, origin at the base, real-world scale in metres. Upload it to the server under `uploads/models/` (FTP) or any HTTPS host, then paste the URL (`/uploads/models/<name>.glb`) into Admin → Products → Edit → "3D model (.glb)".

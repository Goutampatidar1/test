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

## Lighthouse (mobile emulation, QA build with synthetic data)
| Page | Perf | A11y | Best practices | SEO | FCP | LCP | CLS | TBT |
|---|---|---|---|---|---|---|---|---|
| `/` | 65 | 100 | 100 | 69* | 0.8 s | 6.1 s | 0.076 | 320 ms |
| product | 64 | 100 | 100 | 66* | 0.8 s | 6.4 s | 0.061 | 460 ms |

\* The only failing SEO audit is `is-crawlable`: the local QA/preview server adds `noindex` on purpose. The production `index.html` has no `noindex`, so production SEO does not have this failure.

**Below target: Performance (≥ 85) and CLS (< 0.05).** Fonts were trimmed (984 → 718 KiB, LCP 7.7 → 6.1 s). The rest is design-driven: the opening logo curtain plus the hero headline reveal hold the largest paint back by design, and the R3F hero is a heavy first-view dependency. To reach 85: drop or shorten the curtain on `/`, render the hero headline without an entrance delay, and load the 3D stage after first paint (poster first). That changes the brand intro, so it is left for your decision.

## Known limitations
- Payments stay COD + OHO wallet exactly as the backend enables them. UPI/cards need the backend Razorpay flow wired to web checkout; not done to avoid touching payment logic.
- Not built because the backend has no data for them yet: coupons on the web, delivery estimate by PIN, review breakdown, shop slugs (`/shop/<slug>`), separate `/cart` and `/checkout` pages (the bag and checkout are dialogs on the home page), per-product GLB viewer with AR.
- The live catalog has test products ("Afbfwb", "test"), app screenshots used as product photos, and five products whose upload files are missing (404, shown as "Photo unavailable"). These are data, not code.
- Console in production will show 404s for those missing uploads until the images are re-uploaded or the products removed.
- `THREE.Clock` deprecation warning comes from `@react-three/fiber` with three 0.186 (third-party).
- Firefox logs an advisory for scroll-linked effects; every scroll animation triggers it. The console test tolerates exactly that message.
- No pixel-level spacing-scale assertion across all existing shop CSS: the legacy storefront still uses its own fluid `clamp()` spacing in places. New code uses only the spacing tokens.

## Adding a 3D model for a product (when the viewer is built)
Format: binary glTF (`.glb`), Draco or Meshopt compressed, KTX2 textures, under 2 MB, origin at the base, real-world scale in metres, plus a 1200×1200 poster PNG/WebP. Upload through the vendor/admin product media upload so it is served from `/uploads/product/`, and store its URL on the product (a new `model3d` field is needed in the backend product model and the public product-detail API).

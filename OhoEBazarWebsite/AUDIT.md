# Oho e-Bazaar storefront — audit (redesign-3d, Part 1)

## Stack
| Area | What is in use |
|---|---|
| Framework | React 19 + TypeScript 6, Vite 8 (rolldown), single-page app |
| Router | No router library. `src/main.tsx` picks a lazy page from `location.pathname`: `/`, `/shop`, `/products/:id-slug` → `shop/Shop.tsx`; `/story` → `App.tsx` (cinematic landing); anything else → `NotFound.tsx` |
| Styling | Tailwind CSS 4 (`@tailwindcss/vite`) for the story landing (`src/index.css`); plain CSS for the shop (`shop/*.css`) |
| UI / icons | Own components, `lucide-react` icons, `clsx` + `tailwind-merge` |
| Motion | `gsap` 3.15 (+ ScrollTrigger; SplitText ships free in 3.13+), `lenis` (story `SmoothScroll` synced to `gsap.ticker`), `motion` (Framer Motion) in the shop |
| 3D | `three`, `@react-three/fiber`, `@react-three/drei`, `@react-three/postprocessing`, `@theatre/*` (story hero `HeroStage`, shop `HeadphoneModel` / `ProductStudio`) |
| State | React state + `sessionStorage` (session token, recently viewed) + `useWishlist` hook; no global store |
| API | Existing Express + MongoDB backend (`/api`). Storefront calls `/public/*` (catalog, categories, vendors, hot deals, app-config, product detail), `/user/auth/*` (phone OTP / password sign-in), cart, checkout, orders, wishlist, profile |
| Auth | Customer phone OTP (`/user/auth/otp/send` + `/otp/verify`, now delivered by Fast2SMS) or password; JWT kept in `sessionStorage` |
| Payments | Checkout offers only the backend's active `cod` and `wallet` methods (`Checkout.tsx` filters `payment_methods`). Online/Razorpay exists in the backend but is intentionally not exposed on the web |
| Images | Backend `/uploads` (absolute URLs normalised by `lib/api.ts`), site media under `/media` (proxied to production in dev) |
| SEO | `storefront-seo.ts` Vite plugin: per-route meta, `robots.txt`, `sitemap.xml`, Product + BreadcrumbList JSON-LD (`lib/metadata.ts`) |
| Build / deploy | `npm run build` (tsc -b + vite build) → `dist/` uploaded to the cPanel document root next to `/admin` and `/vendor`; Apache `.htaccess` (copied from `public/.htaccess`) proxies `/api` and `/uploads` to Node on :5017 |
| Tests | Vitest unit tests (`tests/unit`), Playwright browser tests (`tests/browser`) against `scripts/qa/serve.mjs` (production build + synthetic read-only API), Lighthouse CI config, axe installed |

## Baseline (before any redesign change)
- `vitest run tests/unit`: 4/4 pass. `playwright test`: 10/10 pass (desktop 1440 + mobile 390).

## Features that work today (must not break)
- Catalog: search, category chips, price range, rating, sort, pagination, skeletons, empty and error/retry states.
- Product dialog with gallery, variants with per-option stock ceiling, quantity, MOQ, add to bag / buy now; deep links `/products/:id-slug`.
- Wishlist (saved products, persisted), recently viewed, shop-by-seller shelf.
- Bag sheet, fly-to-bag animation, checkout (address book + new address, COD / wallet), order tracking, account profile, sign-in (OTP / password).
- 3D product studio (headphone model) and brand film player.
- `/story`: R3F hero, brand story, market film, categories, product gallery, artisans, people/vendors, hot deals, values, final CTA, Hindi/English toggle.

## Plan: files that will change
- `src/main.tsx` (route `/` → merged home, `/story` → `/`), `public/.htaccess` (301 `/story` → `/`).
- `src/shop/Shop.tsx` (accept story chapters, move smooth scroll to the shared GSAP-synced provider).
- `src/components/layout/SmoothScroll.tsx` (dialogs keep native scroll, nested scrollers, anchors).
- New: `src/styles/tokens.css`, `src/lib/motion/*`, `src/pages/DesignSystem.tsx`, `src/home/*`, tests under `tests/browser/`.

## Dependencies to add
- Fonts only: `@fontsource/mukta`, `@fontsource/yatra-one` (self-hosted via npm, `font-display: swap`).
- Everything else requested is already installed. Not added on purpose: `pixelmatch`/`pngjs` (Playwright `toHaveScreenshot` already uses pixelmatch), `embla-carousel-react` (native scroll-snap rails already used), `lottie-react` (optional; no assets), `@google/model-viewer` (no product has a GLB yet; see REPORT.md).

## Risks
- Payments: must stay COD + wallet exactly as the backend allows. Adding UPI/cards needs backend + Razorpay web checkout work and is out of scope for a front-end-only change.
- Several requested features need backend data that does not exist yet: coupons on the web, delivery estimate by PIN, review breakdown per product, shop slugs, product GLB files.
- The live catalog contains test products and app screenshots as product photos; the design cannot hide that.
- Merging `/story` (GSAP pins) with the shop (dialogs, Framer Motion) requires one Lenis instance synced to ScrollTrigger and dialogs excluded from smooth scrolling.
- WebKit/Firefox Playwright browsers are not installed locally; tests run in Chrome unless they are installed.

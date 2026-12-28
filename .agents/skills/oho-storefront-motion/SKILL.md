---
name: oho-storefront-motion
description: Design or review Oho E-Bazar storefront interactions, brand styling and scroll animation against the existing homepage, including responsive, accessibility and performance checks.
---

# Storefront motion

1. Compare the same interaction on the homepage and shop. Read the brand tokens in `OhoEBazarWebsite/src/index.css`, the official mark in `src/components/brand/BrandMark.tsx`, and the shop styles in `src/shop/shop.css`. The homepage and shop load separate styles through `src/main.tsx`. Check computed colors and typography in each entry point.
2. Choose the motion owner for the interaction. Homepage scroll scenes use the scoped `useGsap` helper in `src/lib/gsap.ts`. The homepage Lenis instance already follows the GSAP ticker in `src/components/layout/SmoothScroll.tsx`. Shop components use Motion and CSS. Give each animated property one owner. Revert scoped timelines and release listeners on unmount so React Strict Mode remounts work.
3. For a product reveal, reserve the image's dimensions, keep its product name and price readable during image loading, and make the primary action usable before the animation settles. For gallery tilt, keep the keyboard-operable controls and gallery photo available on touch and with reduced motion. Keep optional Three.js scenes off the initial purchase path.
4. Capture the changed view at a narrow phone width and a desktop width. Repeat the interaction with reduced motion and keyboard navigation. Check for clipped content, horizontal overflow and focus return after closing the product sheet. For a performance claim, compare the same scroll or gallery interaction before and after at the same viewport and cache state. Record layout shifts, long frames and the relevant network requests.

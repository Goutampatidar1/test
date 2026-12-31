# Visual refresh: phase one review

Scope: header, existing home sections and product cards only. Source-of-truth review: current local React code, supplied screenshots, and localhost browser. The public URL was unavailable through the web tool. No production account or database was accessed.

## Existing flow retained

- `/`: shared header (logo home link, delivery location, search, navigation, language, wishlist, account/cart), regular banners and clickable dots, categories, nearby shops, category product groups, conditional catalogue, recently viewed, sponsored banners, trust information, existing app section and footer. Conditional visibility stays unchanged.
- Category and seller actions keep their existing filter state and `/shop?...#catalog` destinations. Product links retain canonical `/products/...` destinations and existing preview/detail handling.
- Wishlist and cart retain their existing sign-in handoff, quantities and variant selection. Cart Checkout retains the bilingual notice, agreement/cancel actions and existing checkout, delivery, payment and confirmation sequence.
- `/shop`, `/all-india`, `/story`, account, orders, wallet and referral routes remain. All India has an existing route but no main-header entry in the current code. No new destination was added.
- Mobile navigation and search remain in their current menus/dialogs; no fields, buttons, destinations, sections or steps were added or removed. The brand link now includes the supplied tagline as visual text.

## Problems and visual plan

Mixed serif/sans typography, oversized section titles, mobile header wrapping, horizontal product shelves, inconsistent card heights and button styling made scanning harder. Use #f5f3ef, white surfaces, charcoal text, deep orange #b94708, existing Mukta sans-serif (Hindi/rupee support), square product art, two-line names, 44px controls and 8px-based spacing. Home product grids use 2 mobile / 3 tablet / 4 desktop / 5 wide-screen columns. No content or prices were fabricated; the existing en-IN formatter remains.

## Boundaries

This phase adds one scoped CSS file and one text span inside the existing logo link; the Shop import loads the CSS. The earlier uncommitted filter layout/clear-subcategory fix remains separate pre-existing work. No API/model/database/routing/SEO/payment logic changed. Existing lazy image loading and image failure states are retained. No source images were recompressed or replaced because that would require a separate media review. Test/demo entries (including `the testing`, `Seed...`, demo shop names and QR-code imagery) are retained. Missing source images continue to use the existing image-unavailable fallback.

Before/after screenshots and navigation inventory live locally under scratch/visual-refresh. Browser acceptance checks cover responsive layout, original navigation inventory and section ordering, card links, language, keyboard controls, source-data/loading/empty/error states. Later screen and footer redesign is intentionally pending user review of phase one.


## Observed verification

Build and lint passed; all 21 existing unit tests passed. Playwright checked 360, 768, 1440 and 1920px, 2/3/4/5 home product columns, no page overflow, 44px card controls, Hindi/English keyboard switching, original header link/button inventory and section heading order against the captured before-state. The existing product-preview dialog and subsequent canonical detail link both worked. Separate fixtures confirmed existing loading, empty and retry/error states. Public browsing generated no API write requests. `/story` still rendered. Cart/payment logic was not edited; no production checkout/payment was executed. Source images, missing images and test data were not changed.


## Colour refinement after first review

The user requested a stronger visual identity. The follow-up changes only visual-refresh.css: peach/orange category panels, warm section surfaces with orange heading accents, framed product imagery, stronger buttons, and a warm header treatment. Source content, original button/link inventory, section order and product preview handling remain unchanged. Browser checks cover 320/360/768/1440/1920px; updated previews use the colour-header-* and colour-cards-* files in scratch/visual-refresh. Build and lint passed after this refinement.


## Requested colourful style and smooth effects

Palette: #FF6B35 orange primary actions with readable dark text; #5B2A86 headings, #12B5A5 teal decorative accents, #FFC233 yellow details; #FFF9F3 background and white cards. The existing brand/tagline and category-title areas receive an orange/pink gradient. There is no new hero section or action. Poppins 600 and Inter 400/600 are locally bundled font files with Hindi/Mukta fallback; only these two font packages were added to the lockfile.

CSS owns hover lift/image zoom (240ms), button transitions (200-220ms), and soft opacity reveals (240ms). A scoped IntersectionObserver adds a visual class once, with a batched MutationObserver for asynchronously arriving cards. Both observers, pending animation frames, and preference listeners clean up on unmount/Strict Mode remount. Content is visible and operable before animation; reduced motion disables these effects and uses static skeletons. The existing catalogue entrance animation is replaced for these cards so two engines do not animate the same property. Shimmer affects only the existing loading placeholders. No routes, action callbacks, form fields or APIs changed.

Verified locally: standard/reduced hover and reveal behavior, product preview and close, placeholder shimmer/static preference switching, mobile/tablet/desktop layout and keyboard language controls. Build/lint and all 21 existing unit tests passed. Cold mobile Vite development samples of the same scroll sequence are saved in scratch/visual-refresh/performance-before-colour-motion.json and performance-after-colour-motion.json: CLS 0.892 versus 0.904, long tasks 1 versus 2. These are development observations, not production speed claims. Initial API-content arrival already causes substantial layout shift in the baseline; that pre-existing loading geometry remains a separate optimization. Product source images and test data remain unchanged.


## Typography refinement

After user review, replaced the initial Poppins/Inter choice with self-hosted Outfit 600 headings/prices and Nunito Sans 400/600 body/product text. Mukta remains the Hindi fallback. Increased headline and price hierarchy, kept product names to two lines and preserved existing rupee formatting. Removed the superseded font packages rather than retaining unused assets. Build/lint passed; Playwright verified fonts, English/Hindi layouts and the existing product-preview action at 320/360/768/1440px. Updated previews: refined-fonts-360.png and refined-fonts-1440.png.


## Decorative Hindi and English display lettering

User requested more designed fonts. Added self-hosted Berkshire Swash for English section headings, category names and product titles, and switched the corresponding Hindi text to the existing Yatra One face. Controls/body copy remain Nunito Sans/Mukta and prices remain Outfit for legibility. The logo, product content and action callbacks are unchanged. Build/lint and 320/360/768/1440px Playwright checks passed for both scripts and product preview opening. English/Hindi mobile samples: display-fonts-en-360.png and display-fonts-hi-360.png.

## Current typography after final user feedback

User requested a simple treatment. Decorative Berkshire Swash/Yatra One overrides were removed from the retail refresh. Headings/product text now use clean Nunito Sans for English and Mukta for Hindi, with restrained weights and clear sizing; Outfit remains for prices. Removed the unused Berkshire package. Colours, layout and flow remain unchanged. Build/lint and desktop/mobile English/Hindi browser checks passed.

## Compact pastel reference treatment

User supplied a category/product grid reference and requested smaller cards in those colours. Category tiles now use the muted beige, peach, blush, sage, yellow and lavender palette, decorative numbering/arrows, existing image/icon data and simple editorial headings. Product image areas are shorter (2:1 desktop, 3:2 mobile), with thin cream borders, quiet concentric-ring decoration and tighter spacing. Existing wishlist buttons, add/view-options actions, quantity controls, prices, seller names, ratings and disabled states remain. Home products stay two columns on mobile and use five at desktop widths from 1280px. Dynamic category/product order and all callbacks remain unchanged; no sample products/images or ratings were created. Existing QR/missing source images remain as stored.

Browser evidence: 320/360/768/1440px, no horizontal page overflow, 44px card actions, existing category filtering and product preview, Hindi toggle, no API writes. Home card heights measured 264/278/297px at 320/360/768px respectively. Screenshots under scratch/visual-refresh/compact-market-*.png. Changes are local pending review.

## Marketplace background

Added a static warm-paper background with soft pastel washes, a fine dot texture and a small arch/ring motif behind the existing category area. CSS only, no additional images, network requests, animation, controls or flow changes. Decoration does not receive pointer events. Desktop/mobile localhost Playwright verified no overflow and unchanged category/product actions; build and lint passed. Previews: market-background-360.png and market-background-1440.png.

## Original illustrated background for sparse desktop rows

The user clarified that the blank right-hand region needs actual visual artwork. Added two original static SVG vignettes (a striped local shopfront and shopping bags/parcels/plant) totalling about 6 KB. CSS places them only beside desktop home product groups with one or two cards; groups with three or more cards and all phone/tablet layouts omit them. Artwork is decorative CSS background content, pointer-transparent, and adds no products, destinations, claims or steps. The fine dot texture was removed from the main backdrop. Build/lint and Playwright checks passed at 360/1440/1920px, including product clicks and omission for populated rows. Preview screenshots: illustrated-bazaar-*.png. These replace the earlier dots-only direction.

## Compact catalogue photo fitting correction

The old square aspect ratio on the inner product-image button exceeded the new short card frame and clipped photos. The button now fills its compact frame with 12px padding and centred object-fit: contain images. Geometry checks confirm the image/button remain within the frame at rest and on hover on 360/1440px, using the actual local Home/Kitchen category. Product click behavior, source images and card dimensions are unchanged. Build and lint passed. Evidence: full-product-images-*.png.

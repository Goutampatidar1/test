import "./styles/tokens.css";
import { lazy, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { productIdFromPath } from "./lib/store-routes";
import { applyMetadata } from "./lib/client-metadata";
import type { SeoProduct } from "./lib/metadata";
const path = location.pathname.replace(/\/$/, "") || "/";
// The brand story now lives on the home page (Apache also answers /story with a 301).
if (path === "/story") location.replace("/" + location.search + location.hash);
// Page URLs for storefront panels and filtered listings, mapped onto the shop's URL state (path kept).
const pageRoutes: [RegExp, (m: RegExpExecArray) => Record<string, string>][] = [
  [/^\/cart$/, () => ({ panel: "bag" })],
  [/^\/checkout$/, () => ({ panel: "checkout" })],
  [/^\/account$/, () => ({ panel: "account" })],
  [/^\/orders$/, () => ({ panel: "history" })],
  [/^\/products$/, () => ({})],
  [/^\/category\/([^/]+)$/, (r) => ({ category: decodeURIComponent(r[1]) })],
  [/^\/shop\/([^/]+)$/, (r) => ({ vendor: decodeURIComponent(r[1]) })],
];
const pageRoute = pageRoutes.map(([re, fn]) => [re.exec(path), fn] as const).find(([r]) => r);
if (pageRoute) {
  const params = new URLSearchParams(location.search);
  for (const [k, v] of Object.entries(pageRoute[1](pageRoute[0]!))) params.set(k, v);
  const listing = /^\/(category|shop)\//.test(path) || path === "/products";
  history.replaceState(null, "", path + (params.size ? "?" + params : "") + (location.hash || (listing ? "#catalog" : "")));
}
const shopping = path === "/" || path === "/shop" || !!pageRoute || !!productIdFromPath(path);
const Home = lazy(() => import("./home/Home"));
const NotFound = lazy(() => import("./NotFound"));
// Dev-only style guide; the import is dropped from production builds.
const DesignSystem = import.meta.env.DEV ? lazy(() => import("./pages/DesignSystem")) : NotFound;
const App = shopping || path === "/story" ? Home : path === "/design-system" ? DesignSystem : NotFound;
document.documentElement.lang = "en";
if (!productIdFromPath(path) || !document.querySelector("#store-schema")) applyMetadata();
window.addEventListener("oho-product", (e) => applyMetadata((e as CustomEvent<SeoProduct | null>).detail));

// Pinned sections are measured from the top; restoring a mid-page offset before they exist misplaces them.
if ("scrollRestoration" in history) history.scrollRestoration = "manual";
window.scrollTo(0, 0);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Suspense fallback={<div role="status" aria-label="Loading OHO E-Bazar" style={{ minHeight: "100svh", display: "grid", placeItems: "center", background: "#faf6ef" }}><img src="/oho-logo.png" alt="OHO E-Bazar" width="160" height="76" style={{objectFit:"contain"}} /></div>}><App /></Suspense>
  </StrictMode>,
);

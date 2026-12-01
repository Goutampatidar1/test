import "./styles/tokens.css";
import { lazy, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { productIdFromPath } from "./lib/store-routes";
import { applyMetadata } from "./lib/client-metadata";
import type { SeoProduct } from "./lib/metadata";
const path = location.pathname.replace(/\/$/, "") || "/";
const shopping = path === "/" || path === "/shop" || !!productIdFromPath(path);
const Shop = lazy(() => import("./shop/Shop"));
const Story = lazy(() => import("./App"));
const NotFound = lazy(() => import("./NotFound"));
// Dev-only style guide; the import is dropped from production builds.
const DesignSystem = import.meta.env.DEV ? lazy(() => import("./pages/DesignSystem")) : NotFound;
const App = shopping ? Shop : path === "/story" ? Story : path === "/design-system" ? DesignSystem : NotFound;
document.documentElement.lang = path === "/story" ? "hi" : "en";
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

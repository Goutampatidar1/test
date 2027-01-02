import "./styles/tokens.css";
import "./styles/inner-pages.css";
import "./shop/theme/oho.css";
import { Component, lazy, StrictMode, Suspense, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { productIdFromPath } from "./lib/store-routes";
import { applyMetadata } from "./lib/client-metadata";
import type { SeoProduct } from "./lib/metadata";
import { captureReferralFromLocation } from "./lib/referral-attribution";
import { LanguageProvider } from "./i18n/LanguageProvider";
import StartupGate from "./components/brand/StartupGate";
captureReferralFromLocation();
const path = location.pathname.replace(/\/$/, "") || "/";
const previewId = /^studio-preview-(\d+)$/.exec(new URLSearchParams(location.search).get("product") ?? "")?.[1];
const publishedPreviews: Record<string, string> = JSON.parse(import.meta.env.VITE_PUBLISHED_PREVIEWS || "{}");
const publishedProduct = previewId ? publishedPreviews[previewId] : undefined;
if (path === "/shop" && publishedProduct && /^[a-f0-9]{24}$/i.test(publishedProduct)) {
  location.replace("/products/" + publishedProduct);
}
// Page URLs for storefront panels and filtered listings, mapped onto the shop's URL state (path kept).
const pageRoutes: [RegExp, (m: RegExpExecArray) => Record<string, string>][] = [
  [/^\/cart$/, () => ({ panel: "bag" })],
  [/^\/checkout$/, () => ({ panel: "checkout" })],
  [/^\/account$/, () => ({ panel: "account" })],
  [/^\/wallet$/, () => ({ panel: "wallet" })],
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
const shopping = path === "/shop" || path === "/reels" || !!pageRoute || !!productIdFromPath(path);
const Home = lazy(() => import("./home/Home"));
const Store = lazy(() => import("./shop/Shop"));
const AllIndia = lazy(() => import("./all-india/AllIndiaPage"));
const NotFound = lazy(() => import("./NotFound"));
// Dev-only style guide; the import is dropped from production builds.
const DesignSystem = import.meta.env.DEV ? lazy(() => import("./pages/DesignSystem")) : NotFound;
const allIndia = /^\/all-india(?:\/(?:cart|checkout|orders(?:\/[a-f\d]{24})?|products\/[a-f\d]{24}))?$/i.test(path);
const referrals = path === "/refer-and-earn" || path === "/refer" || /^\/refer\/[^/]+$/.test(path);
// "/" is the store; the cinematic brand story lives on /story.
const App = path === "/story" ? Home : path === "/" ? Store : referrals ? Store : allIndia ? AllIndia : shopping ? Store : path === "/design-system" ? DesignSystem : NotFound;
document.documentElement.lang = "en";
if (!productIdFromPath(path) || !document.querySelector("#store-schema")) applyMetadata();
window.addEventListener("oho-product", (e) => applyMetadata((e as CustomEvent<SeoProduct | null>).detail));

// Pinned sections are measured from the top; restoring a mid-page offset before they exist misplaces them.
if ("scrollRestoration" in history) history.scrollRestoration = "manual";
window.scrollTo(0, 0);

const rootEl = document.getElementById("root")!;
const loadingScreen = (
  <div className="ohoSplash ohoLoading ohoPageLoader" role="status">
    <img src="/oho-logo.png" alt="" width="393" height="147" />
    <div className="ohoLoaderTrack" aria-hidden="true"><span /></div>
    <p lang="en">Loading…</p>
  </div>
);

function claimHomepageIntro() {
  if (path !== "/") return false;
  const key = "oho:homepage-intro-seen";
  try {
    if (sessionStorage.getItem(key) !== null) return false;
    sessionStorage.setItem(key, "1");
    return true;
  } catch {
    return false;
  }
}

const page = <Suspense fallback={loadingScreen}><App /></Suspense>;
const showHomepageIntro = claimHomepageIntro();

class StartupBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (this.state.failed) {
      const hindi = document.documentElement.lang === "hi";
      return (
        <main className="ohoSplash" role="alert">
          <img src="/oho-logo.png" alt="OHO E-Bazar" width="160" height="76" />
          <p>{hindi ? "पेज लोड नहीं हो सका। कृपया फिर कोशिश करें।" : "This page could not load. Please try again."}</p>
          <button onClick={() => location.reload()}>{hindi ? "फिर कोशिश करें" : "Try again"}</button>
        </main>
      );
    }
    return this.props.children;
  }
}

createRoot(rootEl).render(
  <StrictMode>
    <StartupBoundary>
      <LanguageProvider>
        {showHomepageIntro ? <StartupGate>{page}</StartupGate> : page}
      </LanguageProvider>
    </StartupBoundary>
  </StrictMode>,
);

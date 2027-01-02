import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useStoreI18n } from "../../i18n/LanguageProvider";
import { productIdFromPath, productPath } from "../../lib/store-routes";
import { applyMetadata } from "../../lib/client-metadata";
import { request, type Product, type Option, type Line, type Totals } from "../api";
import { useWishlist } from "../useWishlist";
import { readPendingPayment } from "../Checkout";
import ShoppingArea, { hasDeliveryArea, type DeliveryArea } from "../ShoppingArea";
import ShopDetails from "../ShopDetails";
import OrderConfirmation from "../OrderConfirmation";
import Header from "./components/Header";
import Footer from "./components/Footer";
import HomePage from "./pages/HomePage";
import ShopPage from "./pages/ShopPage";
import ProductPage from "./pages/ProductPage";
import LoginPage from "./pages/LoginPage";
import SignupPage from "./pages/SignupPage";
import CartPage from "./pages/CartPage";
import CheckoutPage from "./pages/CheckoutPage";
import AccountPage from "./pages/AccountPage";
import OrdersPage from "./pages/OrdersPage";
import OrderPage from "./pages/OrderPage";
import WalletPage from "./pages/WalletPage";
import ReelsPage from "./pages/ReelsPage";
import ReferPage from "./pages/ReferPage";
import LocationPage from "./pages/LocationPage";
import SellersPage from "./pages/SellersPage";
import Icon from "./Icon";
import { productDiscount } from "./components/ProductCard";
import ConfirmCart from "./components/ConfirmCart";
import { useCartMotion } from "./useCartMotion";
import type { Category, ProductActions } from "./contracts";
import type { HistoryRow } from "../OrderHistory";
import { addGuestCartProduct, changeGuestCartQuantity, readGuestCart, guestCartSummary, mergeGuestCart, GuestCartError, GUEST_CART_EVENT } from "../guestCart";

const empty: Totals = { subTotal: 0, taxTotal: 0, shippingCharge: 0, grandTotal: 0 };
type View = "home" | "shop" | "product" | "bag" | "checkout" | "account" | "wallet" | "history" | "tracking" | "receipt" | "area" | "reels" | "refer" | "sellers";
function route(): View {
  const url = new URL(location.href), path = url.pathname.replace(/\/$/, "") || "/";
  const panel = url.searchParams.get("panel");
  if (productIdFromPath(path) || url.searchParams.has("product")) return "product";
  if (path === "/reels") return "reels";
  if (path === "/refer-and-earn" || path === "/refer" || /^\/refer\/[^/]+$/.test(path)) return "refer";
  if (url.searchParams.get("view") === "sellers") return "sellers";
  return ({ "/cart": "bag", "/checkout": "checkout", "/account": "account", "/wallet": "wallet", "/orders": "history" } as Record<string, View>)[path]
    || ({ bag: "bag", checkout: "checkout", account: "account", wallet: "wallet", history: "history" } as Record<string, View>)[panel || ""]
    || (path === "/" && !url.search ? "home" : "shop");
}
const pathFor: Partial<Record<View, string>> = { home: "/", shop: "/shop", bag: "/cart", checkout: "/checkout", account: "/account", wallet: "/wallet", history: "/orders" };

export default function ThemeStore({ intro, outro }: { intro?: ReactNode; outro?: ReactNode } = {}) {
  const { translate: t, lang } = useStoreI18n();
  const initial = useRef(new URLSearchParams(location.search)).current;
  const [view, setView] = useState<View>(route);
  const [token, setToken] = useState(() => sessionStorage.getItem("oho.shop.session") || "");
  const [area, setArea] = useState<DeliveryArea | null>(() => { try { return JSON.parse(localStorage.getItem("oho.shop.area") || "null"); } catch { return null; } });
  const [categories, setCategories] = useState<Category[]>([]), [subcategories, setSubcategories] = useState<Option[]>([]);
  const [products, setProducts] = useState<Product[]>([]), [catalogLoading, setCatalogLoading] = useState(true), [catalogError, setCatalogError] = useState("");
  const [query, setQuery] = useState(initial.get("search") || ""), [category, setCategory] = useState(initial.get("category") || ""), [subCategory, setSubCategory] = useState(initial.get("subCategory") || "");
  const [sort, setSort] = useState(initial.get("sort") || ""), [maxPrice, setMaxPrice] = useState(initial.get("maxPrice") || ""), [minRating, setMinRating] = useState(initial.get("minRating") || "");
  const [offersOnly, setOffersOnly] = useState(initial.get("offers") === "1");
  const [seller, setSeller] = useState(initial.get("vendor") || ""), [onlySaved, setOnlySaved] = useState(initial.get("saved") === "1");
  const [page, setPage] = useState(Math.max(1, Number(initial.get("page")) || 1)), [pages, setPages] = useState(1), [total, setTotal] = useState<number>(), [retry, setRetry] = useState(0);
  const [product, setProduct] = useState<Product | null>(() => { const id = productIdFromPath(location.pathname) || initial.get("product"); return id ? { _id: id, name: "" } : null; });
  const [detailLoading, setDetailLoading] = useState(false), [detailError, setDetailError] = useState(""), [detailRetry, setDetailRetry] = useState(0);
  const [lines, setLines] = useState<Line[]>(() => token ? [] : readGuestCart()), [totals, setTotals] = useState<Totals>(() => token ? empty : guestCartSummary(readGuestCart()));
  const [cartReady, setCartReady] = useState(!token), [cartRetry, setCartRetry] = useState(0), [skipMerge, setSkipMerge] = useState(false), [mergeConflict, setMergeConflict] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [notice, setNotice] = useState("");
  const lock = useRef(false), loadedCartToken = useRef(""), returnPath = useRef("/shop"), afterLogin = useRef<View>(view === "checkout" || view === "bag" ? "checkout" : view);
  const cartLoads = useRef(new Map<string, Promise<{ data: Line[]; summary?: Totals }>>());
  const [orders, setOrders] = useState<HistoryRow[] | null>(null), [orderRetry, setOrderRetry] = useState(0), [trackingId, setTrackingId] = useState(""), [receipt, setReceipt] = useState("");
  const [orderError, setOrderError] = useState("");
  const [modal, setModal] = useState(false), dialog = useRef<HTMLDialogElement>(null);
  const [replaceAction, setReplaceAction] = useState<null | { product: Product; quantity: number; sku: string; now: boolean }>(null);
  const checkoutBusy = useRef(false);
  const captureCartMotion = useCartMotion();
  const { favorites, toggleSaved, wishlistError, wishlistLoading, retryWishlist } = useWishlist(token);
  const areaParams = new URLSearchParams();
  if (hasDeliveryArea(area)) { areaParams.set("catalogScope", "local"); if (area?.cityId) areaParams.set("cityId", area.cityId); else if (area?.city) areaParams.set("city", area.city); if (area?.subDistrictId) areaParams.set("subDistrictId", area.subDistrictId); else if (area?.subDistrict) areaParams.set("subDistrict", area.subDistrict); }
  const catalogArea = areaParams.toString();
  const showingProduct = view === "product" || modal;

  function open(next: View) {
    if (checkoutBusy.current) return;
    setError(""); setModal(false); setView(next);
    const path = pathFor[next]; if (path && location.pathname !== path) history.pushState(null, "", path);
    window.scrollTo({ top: 0, behavior: "instant" }); applyMetadata();
  }
  function account(next: View = "account") { afterLogin.current = next; open(token ? next : "account"); }
  const applyCart = useCallback((data: { data: Line[]; summary?: Totals }) => {
    const bill = data.summary || (!data.data.length ? empty : undefined);
    if (!bill || ![bill.subTotal, bill.taxTotal, bill.shippingCharge, bill.grandTotal].every(value => typeof value === "number" && Number.isFinite(value) && value >= 0)) {
      setCartReady(false); throw Error("Cart totals are unavailable. Please reload your cart.");
    }
    setLines(data.data); setTotals(bill); setCartReady(true);
  }, []);
  async function run(operation: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError("");
    try { await operation(); } catch (e) { setError((e as Error).message); }
    finally { lock.current = false; setBusy(false); }
  }
  useEffect(() => {
    const restore = () => {
      const q = new URLSearchParams(location.search); setView(route()); setOffersOnly(q.get("offers") === "1"); setQuery(q.get("search") || ""); setCategory(q.get("category") || ""); setSubCategory(q.get("subCategory") || ""); setSeller(q.get("vendor") || ""); setSort(q.get("sort") || ""); setMaxPrice(q.get("maxPrice") || ""); setMinRating(q.get("minRating") || ""); setOnlySaved(q.get("saved") === "1"); setPage(Math.max(1, Number(q.get("page")) || 1));
      const id = productIdFromPath(location.pathname) || q.get("product"); setProduct(id ? { _id: id, name: "" } : null); setModal(false); applyMetadata();
    };
    window.addEventListener("popstate", restore); return () => window.removeEventListener("popstate", restore);
  }, []);
  useEffect(() => {
    const expired = () => { sessionStorage.removeItem("oho.shop.session"); setToken(""); setSkipMerge(false); loadedCartToken.current = ""; setError(t("Your session ended. Please sign in again.", "सत्र समाप्त हो गया। फिर लॉगिन करें।")); setView("account"); };
    window.addEventListener("shop-session-expired", expired); return () => window.removeEventListener("shop-session-expired", expired);
  }, [t]);
  useEffect(() => {
    if (!token) return;
    const ac = new AbortController(); const load = () => request<{ user: DeliveryArea }>("/user/auth/me", token, undefined, ac.signal).then(r => { if (!ac.signal.aborted) setArea(r.data[0]?.user || null); }).catch(() => {});
    void load(); window.addEventListener("shop-profile-updated", load); return () => { ac.abort(); window.removeEventListener("shop-profile-updated", load); };
  }, [token]);
  useEffect(() => {
    const ac = new AbortController(); const load = () => request<Category>("/public/categories?mode=ecom&limit=100&includeEmpty=false&" + catalogArea, "", undefined, ac.signal).then(r => { if (!ac.signal.aborted) setCategories(r.data); }).catch(() => {});
    void load(); window.addEventListener("focus", load); return () => { ac.abort(); window.removeEventListener("focus", load); };
  }, [catalogArea, retry]);
  useEffect(() => {
    setSubcategories([]); if (!category) return;
    const ac = new AbortController(); void request<Option>("/public/sub-categories?category=" + encodeURIComponent(category) + "&mode=ecom&limit=100", "", undefined, ac.signal).then(r => { if (!ac.signal.aborted) setSubcategories(r.data); }).catch(() => {}); return () => ac.abort();
  }, [category]);
  useEffect(() => {
    const ac = new AbortController(); setCatalogLoading(true); setCatalogError("");
    const q = new URLSearchParams({ page: String(page), limit: "12", search: query.trim(), category, subCategory, vendor: seller, sort, maxPrice, minRating });
    if (offersOnly) q.set("minDiscount", "1");
    for (const [key, value] of new URLSearchParams(catalogArea)) q.set(key, value);
    const timer = setTimeout(() => { void request<Product>("/public/products?" + q, "", undefined, ac.signal).then(r => { if (!ac.signal.aborted) { setProducts(r.data); setPages(r.pagination?.pages || 1); setTotal(r.pagination?.total); } }).catch(e => { if (!ac.signal.aborted) { setProducts([]); setCatalogError(e.message); } }).finally(() => { if (!ac.signal.aborted) setCatalogLoading(false); }); }, query ? 180 : 0);
    return () => { clearTimeout(timer); ac.abort(); };
  }, [query, category, subCategory, seller, sort, maxPrice, minRating, page, catalogArea, retry, offersOnly]);
  useEffect(() => {
    if (view !== "shop") return;
    const url = new URL(location.href);
    for (const [key, value] of Object.entries({ search: query, category, subCategory, vendor: seller, sort, maxPrice, minRating, page: page > 1 ? String(page) : "", saved: onlySaved ? "1" : "", offers: offersOnly ? "1" : "" })) { if (value) url.searchParams.set(key, value); else url.searchParams.delete(key); }
    history.replaceState(null, "", url);
  }, [view, query, category, subCategory, seller, sort, maxPrice, minRating, page, onlySaved, offersOnly]);
  useEffect(() => {
    let active = true;
    const updateGuest = () => { if (!token) { const data = readGuestCart(); setLines(data); setTotals(guestCartSummary(data)); setCartReady(true); } };
    window.addEventListener(GUEST_CART_EVENT, updateGuest); window.addEventListener("storage", updateGuest);
    if (!token) updateGuest();
    else if (loadedCartToken.current !== token || cartRetry) {
      setCartReady(false);
      const key = `${token}:${cartRetry}:${skipMerge}`;
      let load = cartLoads.current.get(key);
      if (!load) {
        load = skipMerge ? request<Line>("/user/cart", token) : mergeGuestCart(token);
        cartLoads.current.set(key, load);
        void load.finally(() => cartLoads.current.delete(key)).catch(() => {});
      }
      void load.then(r => { if (active) { applyCart(r); loadedCartToken.current = token; setMergeConflict(false); } }).catch(e => { if (active) { if (e instanceof GuestCartError && e.code === "VENDOR_CONFLICT") setMergeConflict(true); else setError(e.message); } });
    }
    return () => { active = false; window.removeEventListener(GUEST_CART_EVENT, updateGuest); window.removeEventListener("storage", updateGuest); };
  }, [token, cartRetry, skipMerge, applyCart]);
  useEffect(() => {
    if (!showingProduct || !product?._id) return;
    const ac = new AbortController(); setDetailLoading(true); setDetailError("");
    void request<Product>("/public/product-detail/" + encodeURIComponent(product._id), "", undefined, ac.signal).then(r => {
      if (!r.data[0]) throw Error(t("This product is unavailable.", "यह उत्पाद उपलब्ध नहीं है।"));
      if (ac.signal.aborted) return; setProduct(r.data[0]);
      try { const prior = JSON.parse(sessionStorage.getItem("oho.shop.viewed") || "[]") as Product[]; const p = r.data[0]; sessionStorage.setItem("oho.shop.viewed", JSON.stringify([{ _id: p._id, name: p.name, thumbnail: p.thumbnail, price: p.price }, ...prior.filter(x => x._id !== p._id)].slice(0, 6))); } catch { /* Keep product usable without storage. */ }
      window.dispatchEvent(new CustomEvent("oho-product", { detail: r.data[0] }));
    }).catch(e => { if (!ac.signal.aborted) setDetailError(e.message); }).finally(() => { if (!ac.signal.aborted) setDetailLoading(false); }); return () => ac.abort();
  }, [product?._id, detailRetry, showingProduct, t]);
  useEffect(() => {
    if (view !== "history" || !token) return;
    const ac = new AbortController(); setOrders(null); setOrderError("");
    void request<HistoryRow>("/user/order-history", token, undefined, ac.signal).then(r => { if (!ac.signal.aborted) setOrders(r.data); }).catch(e => { if (!ac.signal.aborted) setOrderError(e.message); }); return () => ac.abort();
  }, [view, token, orderRetry]);
  useEffect(() => { const el = dialog.current; if (modal && !el?.open) el?.showModal(); else if (!modal && el?.open) el.close(); }, [modal]);
  useEffect(() => { if (!notice) return; const timer = setTimeout(() => setNotice(""), 4000); return () => clearTimeout(timer); }, [notice]);

  function browse(id = "", word = "") {
    setCategory(id); setSubCategory(""); setQuery(word); setSeller(""); setOnlySaved(false); setOffersOnly(false); setPage(1); setMinRating(""); setView("shop"); setModal(false);
    const q = new URLSearchParams(); if (id) q.set("category", id); if (word) q.set("search", word);
    history.pushState(null, "", "/shop" + (q.size ? "?" + q : "") + "#catalog"); applyMetadata(); window.scrollTo({ top: 0, behavior: "instant" });
  }
  function inspect(p: Product) {
    setError(""); setNotice("");
    if (!modal) returnPath.current = location.pathname + location.search + location.hash;
    setProduct(p); setDetailRetry(n => n + 1);
    setModal(view !== "product"); history.pushState(null, "", productPath(p));
    if (view === "product") { applyMetadata(); window.scrollTo({ top: 0, behavior: "instant" }); }
  }
  function closeProduct() { setModal(false); history.replaceState(null, "", returnPath.current); window.dispatchEvent(new CustomEvent("oho-product", { detail: null })); }
  function saved() { setOnlySaved(true); setOffersOnly(false); setCategory(""); setSubCategory(""); setQuery(""); setSeller(""); setPage(1); setView("shop"); setModal(false); history.pushState(null, "", "/shop?saved=1#catalog"); applyMetadata(); }
  async function reloadCart(session = token) {
    if (session) {
      try { applyCart(await request<Line>("/user/cart", session)); }
      catch (reason) { setCartReady(false); throw reason; }
    } else { const rows = readGuestCart(); setLines(rows); setTotals(guestCartSummary(rows)); setCartReady(true); }
  }
  async function purchase(p: Product, quantity: number, sku = "", now = false, allowReplace = false) {
    const playCartMotion = captureCartMotion();
    await run(async () => {
      const fresh = (await request<Product>("/public/product-detail/" + p._id)).data[0]; if (!fresh) throw Error(t("This product is unavailable.", "यह उत्पाद उपलब्ध नहीं है।"));
      if (fresh.variantType === "multi" && !sku) { inspect(fresh); return; }
      if (!token) {
        try { const rows = addGuestCartProduct(fresh, quantity, sku, { allowReplace }); setLines(rows); setTotals(guestCartSummary(rows)); }
        catch (e) { if (e instanceof GuestCartError && e.code === "VENDOR_CONFLICT") { setReplaceAction({ product: fresh, quantity, sku, now }); return; } throw e; }
      } else {
        const current = await request<Line>("/user/cart", token);
        if (!allowReplace && current.data.some(line => (line.vendor?._id || "") !== (fresh.vendor?._id || ""))) { setReplaceAction({ product: fresh, quantity, sku, now }); return; }
        const existing = current.data.find(line => line.productId === fresh._id && line.variantSku === sku);
        await request("/user/cart-add/" + fresh._id, token, { quantity: (existing?.quantity || 0) + quantity, variantSku: sku }); await reloadCart();
      }
      setNotice(t("Added to cart", "कार्ट में जोड़ दिया गया"));
      if (!now) playCartMotion();
      if (now) { setModal(false); if (token) open("checkout"); else { afterLogin.current = "checkout"; open("account"); } }
    });
  }
  function quickAdd(p: Product, direction = 1) {
    if (p.variantType === "multi") { inspect(p); return; }
    const line = lines.find(item => item.productId === p._id && !item.variantSku);
    if (direction < 0 && line) { change(line, line.quantity - 1 < Math.max(1, p.moq || 1) ? 0 : line.quantity - 1); return; }
    void purchase(p, line ? 1 : Math.max(1, p.moq || 1));
  }
  function change(line: Line, quantity: number) { void run(async () => {
    if (!token) { const fresh = (await request<Product>("/public/product-detail/" + line.productId)).data[0]; if (!fresh) throw Error("This product is unavailable."); const minimum = Math.max(1, fresh.moq || 1); changeGuestCartQuantity(fresh, quantity < minimum ? 0 : quantity, line.variantSku); await reloadCart(); }
    else { await request("/user/cart-add/" + line.productId, token, { quantity, variantSku: line.variantSku }); await reloadCart(); }
  }); }
  async function signedIn(nextToken: string) {
    sessionStorage.setItem("oho.shop.session", nextToken); loadedCartToken.current = ""; setToken(nextToken); setSkipMerge(false); setCartRetry(0);
    open(afterLogin.current === "account" || afterLogin.current === "product" ? "account" : afterLogin.current);
  }
  const actions: ProductActions = { onProduct: inspect, onAdd: quickAdd, onSave: toggleSaved, isSaved: p => favorites.some(row => row._id === p._id), quantity: p => lines.filter(line => line.productId === p._id).reduce((sum, line) => sum + line.quantity, 0), disabled: busy || (!!token && !cartReady) };
  const requireLogin = ["checkout", "wallet", "history", "tracking"].includes(view) && !token;
  const login = <LoginPage run={run} busy={busy} onToken={signedIn} />;
  const detail = <ProductPage key={product?._id} product={product} token={token} loading={detailLoading} error={detailError} actionError={error || wishlistError} notice={modal ? notice : ""} onRetry={() => setDetailRetry(n => n + 1)} onBuy={(p, n, sku, now) => void purchase(p, n, sku, now)} {...actions} />;
  return <div className="oho" lang={lang} data-view={view}>
    <Header categories={categories} catalogArea={catalogArea} signedIn={!!token} quantity={lines.reduce((sum, line) => sum + line.quantity, 0)} savedCount={favorites.length} locationLabel={[area?.city, area?.subDistrict].filter(Boolean).join(", ")} onLocation={() => open("area")} onCatalog={browse} onProduct={inspect} onSaved={saved} onAccount={() => account("account")} onOrders={() => account("history")} onWallet={() => account("wallet")} onBag={() => open("bag")} />
    <main id="shopping-main" aria-label={view === "checkout" ? t("Checkout", "चेकआउट") : view === "product" && !modal ? t("Product details", "उत्पाद की जानकारी") : undefined}>
      {intro}
      {error && view !== "history" && view !== "product" && !modal && <div className="wrap"><p className="bad panel" role="alert">{error} <button className="text" onClick={() => setError("")}>{t("Dismiss", "बंद करें")}</button></p></div>}
      {wishlistError && <div className="wrap"><p role="alert">{wishlistError} <button className="text" onClick={retryWishlist}>{t("Retry", "फिर कोशिश करें")}</button></p></div>}
      {mergeConflict && <section className="wrap page"><div className="panel" role="alert"><h2>{t("Choose which shop to keep", "किस दुकान के उत्पाद रखें?")}</h2><p>{t("Your saved account cart and guest cart contain different sellers. Replacing will remove the account cart's items.", "खाते और गेस्ट कार्ट में अलग विक्रेताओं का सामान है। बदलने पर खाते का पुराना सामान हटेगा।")}</p><div className="row"><button className="btn" disabled={busy} onClick={() => void run(async () => { applyCart(await mergeGuestCart(token, { allowReplace: true })); loadedCartToken.current = token; setMergeConflict(false); })}>{t("Replace with guest cart", "गेस्ट कार्ट रखें")}</button><button className="btn line" disabled={busy} onClick={() => { setSkipMerge(true); setMergeConflict(false); }}>{t("Keep account cart", "खाते का कार्ट रखें")}</button></div></div></section>}
      {!mergeConflict && (requireLogin ? login : <>
        {view === "home" && <HomePage categories={categories} areaParams={catalogArea} cityName={area?.city} token={token} onCatalog={browse} {...actions} />}
        {view === "shop" && <>{seller && <div className="legacySurface wrap"><ShopDetails vendorId={seller} /></div>}<ShopPage categories={categories} subcategories={subcategories} products={onlySaved ? favorites.filter(p => p.name.toLowerCase().includes(query.toLowerCase())) : offersOnly ? products.filter(p => productDiscount(p) > 0) : products} query={query} category={category} subCategory={subCategory} sort={sort} maxPrice={maxPrice} minRating={minRating} onlySaved={onlySaved} offersOnly={offersOnly} loading={onlySaved ? wishlistLoading : catalogLoading} error={onlySaved ? wishlistError : catalogError} total={onlySaved ? favorites.length : offersOnly ? products.filter(p => productDiscount(p) > 0).length : total} page={page} pages={onlySaved ? 1 : pages} onFilter={(filter, value) => { ({ query: setQuery, category: (id: string) => { setCategory(id); setSubCategory(""); }, subCategory: setSubCategory, sort: setSort, maxPrice: setMaxPrice, minRating: setMinRating })[filter](value); setPage(1); }} onPage={setPage} onRetry={() => onlySaved ? retryWishlist() : setRetry(n => n + 1)} seller={seller} onClearSeller={() => { setSeller(""); setPage(1); }} {...actions} /></>}
        {view === "product" && !modal && detail}
        {view === "bag" && <CartPage lines={lines} totals={totals} signedIn={!!token} busy={busy} ready={cartReady} notice={notice} onChange={change} onCheckout={() => { if (token) open("checkout"); else { afterLogin.current = "checkout"; open("account"); } }} onReload={() => { setError(""); setCartRetry(n => n + 1); }} />}
        {view === "account" && (token ? <AccountPage token={token} onOpenWallet={() => account("wallet")} onOrders={() => account("history")} onSavedItems={saved} onArea={() => open("area")} onSignOut={() => { sessionStorage.removeItem("oho.shop.session"); loadedCartToken.current = ""; setToken(""); setArea(null); setSkipMerge(false); open("home"); }} /> : initial.get("mode") === "signup" ? <SignupPage run={run} busy={busy} onToken={signedIn} /> : login)}
        {view === "checkout" && (!cartReady ? <div className="wrap page"><p role="status">{t("Loading your cart…", "कार्ट लोड हो रहा है…")}</p></div> : !lines.length && !readPendingPayment(token) ? <div className="wrap page empty"><h1>{t("Your cart is empty", "आपका कार्ट खाली है")}</h1><a className="btn" href="/shop">{t("Start shopping", "खरीदारी शुरू करें")}</a></div> : <div className="legacySurface"><CheckoutPage token={token} totals={totals} onManageWallet={() => account("wallet")} onSubmitting={value => { checkoutBusy.current = value; }} onPlaced={number => { setLines([]); setTotals(empty); setReceipt(number); checkoutBusy.current = false; open("receipt"); }} /></div>)}
        {view === "wallet" && <div className="legacySurface"><WalletPage token={token} /></div>}
        {view === "history" && <OrdersPage orders={orders} error={orderError} onRetry={() => setOrderRetry(n => n + 1)} onShop={() => open("shop")} onSelect={id => { setTrackingId(id); open("tracking"); }} />}
        {view === "tracking" && <OrderPage id={trackingId} token={token} onBack={() => open("history")} />}
        {view === "receipt" && <div className="wrap page legacySurface"><OrderConfirmation orderNumber={receipt} onOrders={() => open("history")} onShop={() => open("shop")} /></div>}
        {view === "area" && (token ? <div className="wrap page legacySurface"><ShoppingArea token={token} current={area} onSaved={selected => { setArea(selected); open("shop"); }} /></div> : <LocationPage current={area} onSaved={selected => { localStorage.setItem("oho.shop.area", JSON.stringify(selected)); setArea(selected); open("shop"); }} />)}
        {view === "reels" && <ReelsPage />}{view === "refer" && <ReferPage />}{view === "sellers" && <SellersPage areaParams={catalogArea} />}
      </>)}
      {outro}
    </main>
    <Footer categories={categories} signedIn={!!token} onAccount={page => page === "bag" ? open("bag") : account(page)} />
    <dialog ref={dialog} className="themeProductDialog" aria-label={t("Product details", "उत्पाद की जानकारी")} onCancel={event => { event.preventDefault(); closeProduct(); }} onClick={event => { if (event.target === event.currentTarget) closeProduct(); }}><button className="round modalClose" aria-label={t("Close product details", "उत्पाद की जानकारी बंद करें")} onClick={closeProduct}><Icon n="x" /></button>{modal && detail}</dialog>
    {replaceAction && <ConfirmCart onCancel={() => setReplaceAction(null)}><h2 id="replace-cart-title">{t("Replace your cart?", "कार्ट बदलें?")}</h2><p>{t("Your cart contains another seller's products. Switching sellers will replace those items.", "कार्ट में दूसरे विक्रेता के उत्पाद हैं। बदलने पर वे हट जाएँगे।")}</p><div className="row"><button className="btn" disabled={busy} onClick={() => { const action = replaceAction; setReplaceAction(null); void purchase(action.product, action.quantity, action.sku, action.now, true); }}>{t("Replace cart and add item", "कार्ट बदलकर उत्पाद जोड़ें")}</button><button className="btn line" onClick={() => setReplaceAction(null)}>{t("Keep current cart", "पुराना कार्ट रखें")}</button></div></ConfirmCart>}
    <div className={"toast" + (notice ? " on" : "")} role="status">{notice && <><Icon n="check" />{notice}<button className="text" onClick={() => open("bag")}>{t("View cart", "कार्ट देखें")}</button></>}</div>
  </div>;
}

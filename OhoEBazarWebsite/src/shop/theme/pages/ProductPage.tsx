import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { currency, photo, request, type Product } from "../../api";
import { productPath, productSharePath } from "../../../lib/store-routes";
import { useStoreI18n } from "../../../i18n/LanguageProvider";
import ProductReviews from "../../ProductReviews";
import ThemeImage from "../ThemeImage";
import { categoryTint } from "../palette";
import Icon from "../Icon";
import ProductCard from "../components/ProductCard";
import type { ProductActions } from "../contracts";
const ProductModel = lazy(() => import("../../ProductModel"));

type Props = ProductActions & {
  product: Product | null; token: string; loading: boolean; error: string; actionError?: string; notice?: string;
  onRetry: () => void; onBuy: (product: Product, quantity: number, sku: string, now: boolean) => void;
};

export default function ProductPage({ product: p, token, loading, error, actionError, notice, onRetry, onBuy, ...actions }: Props) {
  const { translate, categoryName } = useStoreI18n();
  const [sku, setSku] = useState("");
  const [quantity, setQuantity] = useState(Math.max(1, p?.moq || 1));
  const [index, setIndex] = useState(0);
  const [zoom, setZoom] = useState<number[] | null>(null);
  const [delivery, setDelivery] = useState("");
  const [share, setShare] = useState("");
  const [model, setModel] = useState(false);
  const deliveryRequest = useRef<AbortController | null>(null);
  useEffect(() => () => deliveryRequest.current?.abort(), []);
  useEffect(() => {
    setQuantity(Math.max(1, p?.moq || 1)); setSku(""); setIndex(0); setModel(false);
  }, [p?._id, p?.moq]);
  if (!p) return <section className="wrap page"><p role="status">{translate("Loading product…", "उत्पाद लोड हो रहा है…")}</p></section>;
  const variant = p.combinations?.find(item => item.sku === sku);
  const price = variant?.price ?? p.price;
  const mrp = variant ? variant.mrp : p.mrp;
  const stock = variant?.stock ?? p.stock;
  const discount = typeof price === "number" && typeof mrp === "number" && mrp > price ? Math.round((1 - price / mrp) * 100) : 0;
  const minimum = Math.max(1, p.moq || 1);
  const available = !loading && !error && typeof price === "number" && p.inStock !== false &&
    (p.variantType !== "multi" || !!variant) && (stock === undefined || stock >= quantity);
  const images = [...new Set([...(variant?.images || []), ...(p.gallery || []), p.thumbnail || p.image].filter((x): x is string => !!x))];
  const similar = p.similarProducts?.filter(item => item._id !== p._id) || [];
  async function checkDelivery(form: HTMLFormElement) {
    deliveryRequest.current?.abort();
    const controller = new AbortController(); deliveryRequest.current = controller;
    setDelivery(translate("Checking delivery area…", "डिलीवरी क्षेत्र जाँचा जा रहा है…"));
    try {
      const response = await request<{ available: boolean; reason?: string }>("/public/ecom-availability?pincode=" + encodeURIComponent(String(new FormData(form).get("pin") || "")), "", undefined, controller.signal);
      if (!controller.signal.aborted) setDelivery(response.data[0]?.available
        ? translate("Shopping is available here. Your seller's delivery is confirmed with your address at checkout.", "यहाँ खरीदारी उपलब्ध है। विक्रेता की डिलीवरी चेकआउट पर पते से सुनिश्चित होगी।")
        : response.data[0]?.reason || translate("Delivery is unavailable in this area.", "इस क्षेत्र में डिलीवरी उपलब्ध नहीं है।"));
    } catch { if (!controller.signal.aborted) setDelivery(translate("We could not check this PIN code. Please try again.", "पिन कोड की जाँच नहीं हो सकी। फिर कोशिश करें।")); }
  }
  return <section className="wrap page themeProductPage">
    <nav className="crumbs" aria-label="Breadcrumb"><a href="/">{translate("Home", "होम")}</a><a href={p.category?._id ? "/shop?category=" + encodeURIComponent(p.category._id) : "/shop"}>{p.category?.name ? categoryName(p.category.name) : translate("Shop", "खरीदारी")}</a><span>{p.name || translate("Product", "उत्पाद")}</span></nav>
    {loading && <p role="status">{translate("Checking product details…", "उत्पाद की जानकारी जाँची जा रही है…")}</p>}
    {error && <p className="bad" role="alert">{error} <button className="text" onClick={onRetry}>{translate("Retry", "फिर कोशिश करें")}</button></p>}
    <div className="pdp" data-p>
      <div>
        <div className="view" style={{ background: categoryTint(p.category?._id) }} onPointerMove={event => {
          if (event.pointerType !== "mouse" || matchMedia("(prefers-reduced-motion:reduce)").matches) return;
          const r = event.currentTarget.getBoundingClientRect(); setZoom([(event.clientX - r.x) / r.width * 100, (event.clientY - r.y) / r.height * 100]);
        }} onPointerLeave={() => setZoom(null)}>
          <ThemeImage src={images[index] || images[0]} alt={p.name} whiteBackground data-shot="" style={{ viewTransitionName: "shot", ...(zoom ? { transform: "scale(1.9)", transformOrigin: `${zoom[0]}% ${zoom[1]}%` } : {}) }} />
        </div>
        {images.length > 1 && <div className="opts galleryOptions" role="group" aria-label={translate("Product photos", "उत्पाद की तस्वीरें")}>{images.map((image, i) => <button className="round" key={image} onClick={() => setIndex(i)} aria-pressed={i === index} aria-label={`${translate("Image", "तस्वीर")} ${i + 1}`}><ThemeImage src={image} alt="" /></button>)}</div>}
        {p.model3d && <div className="panel"><button className="text" onClick={() => setModel(value => !value)} aria-expanded={model}>{translate("Explore in 3D", "3D में देखें")}</button>{model && <Suspense fallback={<p role="status">{translate("Loading 3D view…", "3D दृश्य खुल रहा है…")}</p>}><ProductModel src={photo(p.model3d) || p.model3d} name={p.name} poster={images[0]} /></Suspense>}</div>}
        {p.videos?.map(video => <video className="productFilm" key={video} controls playsInline preload="none" src={photo(video)} aria-label={p.name} />)}
      </div>
      <div className="info"><h1>{p.name}</h1>
        {actionError && <p className="bad" role="alert">{actionError}</p>}
        {notice && <p className="soft" role="status">{notice}</p>}
        <p className="price">{currency(price)}{discount > 0 && <><s>{currency(mrp)}</s><em>{discount}% {translate("off", "छूट")}</em></>}</p>
        {typeof p.rating === "number" && !!p.ratingCount && <p className="soft">{p.rating.toFixed(1)} ★ · {p.ratingCount} {translate("reviews", "समीक्षाएँ")}</p>}
        {p.shortDescription && <p>{p.shortDescription}</p>}
        {p.variantType === "multi" && <fieldset className="opts"><legend>{translate("Choose a variant", "विकल्प चुनें")}</legend>{p.combinations?.map(item => <label key={item.sku}><input type="radio" name="product-variant" value={item.sku} checked={sku === item.sku} disabled={item.stock < 1} onChange={() => { setSku(item.sku); setQuantity(minimum); setIndex(0); }} /><span>{[item.size, item.color].filter(Boolean).join(" / ") || item.sku}</span></label>)}</fieldset>}
        {(p.inStock === false || stock === 0) && <p className="bad">{translate("Out of stock", "स्टॉक में नहीं")}</p>}
        <div className="row buy"><span className="qty"><button aria-label={translate("One less", "एक कम")} disabled={quantity <= minimum || loading} onClick={() => setQuantity(n => n - 1)}><Icon n="minus" /></button><b>{quantity}</b><button aria-label={translate("One more", "एक अधिक")} disabled={loading || (stock != null && quantity >= stock)} onClick={() => setQuantity(n => n + 1)}><Icon n="plus" /></button></span><button className="btn sun" disabled={actions.disabled || !available} onClick={() => onBuy(p, quantity, sku, false)}>{translate("Add to cart", "कार्ट में डालें")}</button></div>
        <button className="btn wide" disabled={actions.disabled || !available} onClick={() => onBuy(p, quantity, sku, true)}>{translate("Buy now", "अभी खरीदें")}</button>
        <button className="text" aria-pressed={actions.isSaved(p)} onClick={() => actions.onSave(p)}><Icon n="heart" />{translate(actions.isSaved(p) ? "Saved" : "Save for later", actions.isSaved(p) ? "सहेजा गया" : "बाद के लिए सहेजें")}</button>
        <ul className="facts">{p.vendor?.name && <li><Icon n="shop" /><span>{translate("Sold by", "विक्रेता")} <a href={"/shop?vendor=" + encodeURIComponent(p.vendor._id)}>{p.vendor.name}</a></span></li>}{p.moq != null && <li><Icon n="box" /><span>{translate("Minimum order", "न्यूनतम ऑर्डर")}: {p.moq}</span></li>}{stock != null && <li><Icon n="check" /><span>{stock} {translate("in stock", "स्टॉक में")}</span></li>}</ul>
        <details className="panel" open><summary>{translate("Product details", "उत्पाद की जानकारी")}</summary>{p.description && <p>{p.description}</p>}{(variant?.sku || p.sku) && <p>{translate("Item code", "उत्पाद कोड")}: {variant?.sku || p.sku}</p>}{p.subCategory?.name && <p>{p.subCategory.name}</p>}</details>
        <details className="panel"><summary>{translate("Check delivery", "डिलीवरी जाँचें")}</summary><form className="form" onSubmit={event => { event.preventDefault(); void checkDelivery(event.currentTarget); }}><label className="field">{translate("Delivery PIN code", "डिलीवरी पिन कोड")}<input name="pin" required inputMode="numeric" pattern="[0-9]{6}" maxLength={6} /></label><button className="btn small">{translate("Check PIN code", "पिन कोड जाँचें")}</button></form><p role="status">{delivery}</p></details>
        <details className="panel legacySurface"><summary>{translate("Ratings and reviews", "रेटिंग और समीक्षाएँ")}</summary><ProductReviews productId={p._id} token={token} /></details>
        <button className="text" onClick={async () => {
          const url = new URL(productSharePath(p), location.origin).href;
          try { if (navigator.share) await navigator.share({ title: p.name, url }); else { await navigator.clipboard.writeText(url); setShare(translate("Product link copied.", "उत्पाद का लिंक कॉपी हुआ।")); } }
          catch (e) { if ((e as Error).name !== "AbortError") setShare(url); }
        }}>{translate("Share product", "उत्पाद शेयर करें")}</button><p role="status">{share}</p>
      </div>
    </div>
    {similar.length > 0 && <section className="block like" aria-label={translate("Similar products", "मिलते-जुलते उत्पाद")}><div className="head"><h2>{translate("You may also like", "आपको यह भी पसंद आ सकता है")}</h2><a href={p.category?._id ? "/shop?category=" + p.category._id : "/shop"}>{translate("View all", "सभी देखें")}<Icon n="arrow" /></a></div><div className="grid">{similar.map(item => <ProductCard key={item._id} product={item} {...actions} />)}</div></section>}
    <a className="text productCanonical" href={productPath(p)}>{translate("Open product link", "उत्पाद लिंक खोलें")}</a>
  </section>;
}

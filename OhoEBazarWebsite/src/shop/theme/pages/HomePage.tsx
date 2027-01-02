import { useEffect, useState, type CSSProperties } from "react";
import { currency, request, type Product } from "../../api";
import { productPath } from "../../../lib/store-routes";
import type { AppConfig, PublicVendor } from "../../../lib/types";
import { useStoreI18n } from "../../../i18n/LanguageProvider";
import type { Category, ProductActions } from "../contracts";
import ThemeImage from "../ThemeImage";
import { categoryTint } from "../palette";
import Icon from "../Icon";
import Banners from "../components/Banners";
import CategoryStrip from "../components/CategoryStrip";
import ProductRow from "../components/ProductRow";
import RecentlyViewed from "../components/RecentlyViewed";
import { openProduct, productDiscount } from "../components/ProductCard";

type Props = ProductActions & { categories: Category[]; areaParams: string; cityName?: string; token: string; onCatalog: (category: string, query: string) => void };
type ReferralConfig = { enabled: boolean; referrerReward: number; inviteeReward: number };
type Config = AppConfig & { payment_methods?: { type: string; isActive: boolean }[] };
type Group = { category: Category; products: Product[] };
export default function HomePage({ categories, areaParams, cityName, token, onCatalog, ...actions }: Props) {
  const { translate, categoryName } = useStoreI18n();
  const [products, setProducts] = useState<Product[]>([]), [groups, setGroups] = useState<Group[]>([]), [vendors, setVendors] = useState<PublicVendor[]>([]), [referral, setReferral] = useState<ReferralConfig | null>(null), [methods, setMethods] = useState<string[]>([]);
  const [loading, setLoading] = useState(true), [error, setError] = useState(false), [retry, setRetry] = useState(0);
  useEffect(() => {
    const ac = new AbortController(); setLoading(true); setError(false);
    void request<Product>("/public/products?limit=40&" + areaParams, "", undefined, ac.signal)
      .then(r => { if (!ac.signal.aborted) setProducts(r.data); }).catch(() => { if (!ac.signal.aborted) setError(true); }).finally(() => { if (!ac.signal.aborted) setLoading(false); });
    void request<PublicVendor>((areaParams ? "/public/nearby-vendors" : "/public/vendors") + "?limit=6&" + areaParams, "", undefined, ac.signal).then(r => { if (!ac.signal.aborted) setVendors(r.data); }).catch(() => {});
    void request<ReferralConfig>("/public/referrals/config", "", undefined, ac.signal).then(r => { if (!ac.signal.aborted) setReferral(r.data[0] || null); }).catch(() => {});
    void request<Config>("/public/app-config", "", undefined, ac.signal).then(r => { if (!ac.signal.aborted) setMethods((r.data[0]?.payment_methods || []).filter(method => method.isActive).map(method => method.type)); }).catch(() => {});
    return () => ac.abort();
  }, [areaParams, retry]);
  const categoryKey = categories.slice(0, 4).map(category => category._id).join(",");
  useEffect(() => {
    const ac = new AbortController();
    const selected = categories.slice(0, 4);
    void Promise.all(selected.map(async category => {
      try { const r = await request<Product>(`/public/products?limit=8&category=${encodeURIComponent(category._id)}&${areaParams}`, "", undefined, ac.signal); return { category, products: r.data }; }
      catch { return { category, products: [] as Product[] }; }
    })).then(rows => { if (!ac.signal.aborted) setGroups(rows.filter(row => row.products.length > 0)); });
    return () => ac.abort();
  // Category identity, rather than a new parent array, controls directory requests.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [categoryKey, areaParams, retry]);
  const discounts = products.filter(product => productDiscount(product) > 0).slice(0, 4);
  const paymentLabel = (type: string) => type === "cod" ? translate("Cash on delivery", "कैश ऑन डिलीवरी") : type === "wallet" ? translate("OHO wallet", "ओहो वॉलेट") : type === "online" ? translate("UPI · Cards · Net banking", "यूपीआई · कार्ड · नेट बैंकिंग") : "";
  const pay = methods.map(paymentLabel).filter(Boolean);
  return <>
    <h1 className="ohoSrOnly">{translate("Shop your local bazaar", "अपने स्थानीय बाज़ार से खरीदें")}</h1>
    <Banners token={token} areaParams={areaParams} cityName={cityName} />
    <CategoryStrip categories={categories} />
    {loading && <div className="wrap"><div className="ohoSkeletons" role="status" aria-label={translate("Loading products", "उत्पाद लोड हो रहे हैं")}>{[0, 1, 2, 3].map(i => <div key={i} />)}</div></div>}
    {error && <section className="wrap"><div className="panel ohoInlineNotice" role="alert"><p>{translate("We could not load the latest products.", "नए उत्पाद लोड नहीं हो सके।")}</p><button type="button" className="btn line small" onClick={() => setRetry(value => value + 1)}>{translate("Try again", "फिर कोशिश करें")}</button></div></section>}
    {groups.length > 0 && <section className="wrap quads" aria-label={translate("Discover by category", "श्रेणी के अनुसार खोजें")}>{groups.map(({ category, products: list }) => <div className="block" key={category._id}><h2>{categoryName(category.name)}</h2><div>{list.slice(0, 4).map(product => <a key={product._id} href={productPath(product)} data-p onClick={event => openProduct(event, product, actions.onProduct)}><span style={{ background: categoryTint(category._id) }}><ThemeImage src={product.thumbnail || product.image || undefined} alt="" loading="lazy" whiteBackground /></span>{product.name}</a>)}</div><a className="more" href={`/shop?category=${encodeURIComponent(category._id)}#catalog`}>{translate("View all", "सभी देखें")}<Icon n="arrow" /></a></div>)}</section>}
    {discounts.length > 0 && <section className="drops"><div className="wrap" style={{ "--drop-count": discounts.length } as CSSProperties}><div className="lead"><h2>{translate("Price drops", "घटे हुए दाम")}</h2><p>{translate("Fresh finds, with savings from your local shops.", "स्थानीय दुकानों के उत्पादों पर बचत पाएँ।")}</p><a className="btn" href="/shop?offers=1#catalog">{translate("See offers", "ऑफ़र देखें")}<Icon n="arrow" /></a></div>{discounts.map(product => <a className="drop" key={product._id} href={productPath(product)} data-p onClick={event => openProduct(event, product, actions.onProduct)}><strong>{productDiscount(product)}%<small>{translate("off", "छूट")}</small></strong><span style={{ background: categoryTint(product.category?._id) }}><ThemeImage src={product.thumbnail || product.image || undefined} alt="" loading="lazy" whiteBackground /></span><b>{product.name}</b><p className="price">{currency(product.price)}<s>{currency(product.mrp)}</s></p></a>)}</div></section>}
    <ProductRow title={translate("Fresh in the bazaar", "बाज़ार में नया")} products={products.slice(0, 10)} {...actions} />
    <RecentlyViewed {...actions} />
    {groups.length > 0 && <section className="wrap promos">{groups.slice(0, 3).map(({ category, products: list }) => <a key={category._id} href={`/shop?category=${encodeURIComponent(category._id)}#catalog`} style={{ background: categoryTint(category._id) }}><div><h2>{categoryName(category.name)}</h2><p>{translate("Discover your next favourite", "अपना नया पसंदीदा चुनें")}</p><span className="btn small">{translate("Shop now", "अभी खरीदें")}</span></div><span className="promoArtwork" aria-hidden="true">{list.slice(0, 2).map(product => <ThemeImage key={product._id} src={product.thumbnail || product.image || undefined} alt="" loading="lazy" whiteBackground />)}</span></a>)}</section>}
    {groups.slice(0, 2).map(({ category, products: list }) => <ProductRow key={category._id} title={categoryName(category.name)} href={`/shop?category=${encodeURIComponent(category._id)}#catalog`} products={list} {...actions} />)}
    {pay.length > 0 && <section className="ticker" aria-label={translate("Ways to pay", "भुगतान के तरीके")}><div>{[0, 1].map(index => <ul key={index} aria-hidden={index === 1}>{[...pay, ...pay].map((label, i) => <li key={`${label}-${i}`}>{label}</li>)}</ul>)}</div></section>}
    <ProductRow title={translate("Under ₹5,000", "₹5,000 से कम")} href="/shop?maxPrice=5000#catalog" products={products.filter(product => typeof product.price === "number" && product.price <= 5000).slice(0, 10)} {...actions} />
    {vendors.length > 0 && <section className="wrap" id={areaParams ? "nearby-shops" : "seller-discovery"}><div className="block"><div className="head"><h2>{translate("Shop by seller", "विक्रेता से खरीदें")}</h2><a href="/shop?view=sellers">{translate("View all", "सभी देखें")}<Icon n="arrow" /></a></div><div className="sellers">{vendors.slice(0, 6).map(vendor => {
      const own = products.filter(product => product.vendor?._id === vendor._id).slice(0, 3);
      return <a key={vendor._id} href={`/shop?vendor=${encodeURIComponent(vendor._id)}`}><span className="trio">{own.length ? own.map(product => <i key={product._id} style={{ background: categoryTint(product.category?._id) }}><ThemeImage src={product.thumbnail || product.image || undefined} alt="" loading="lazy" whiteBackground /></i>) : <i style={{ background: categoryTint(vendor._id) }}><ThemeImage src={vendor.coverImage || vendor.shopLogo || undefined} alt="" loading="lazy" /></i>}</span><b>{vendor.businessName || vendor.name}</b>{typeof vendor.productCount === "number" && <small>{vendor.productCount} {translate("products", "उत्पाद")}</small>}{(vendor.city || vendor.location) && <small>{vendor.city || vendor.location}</small>}</a>;
    })}</div></div></section>}
    {referral?.enabled && <section className="wrap"><div className="refer"><div><h2>{translate(`Give ${currency(referral.inviteeReward)}, get ${currency(referral.referrerReward)}`, `${currency(referral.inviteeReward)} दें, ${currency(referral.referrerReward)} पाएँ`)}</h2><p>{translate("Share OHO with a friend. Check the referral page for eligibility, approval and reward details.", "दोस्त को ओहो से जोड़ें। पात्रता, स्वीकृति और इनाम की जानकारी रेफ़रल पेज पर देखें।")}</p><a className="btn" href="/refer-and-earn">{translate("Refer & earn", "रेफ़र करें और कमाएँ")}<Icon n="arrow" /></a></div><span className="duo2"><ThemeImage src="/images/cart.webp" alt="" loading="lazy" /></span></div></section>}
    {!loading && !error && !products.length && <section className="wrap"><div className="empty"><h2>{translate("Your bazaar is getting ready", "आपका बाज़ार तैयार हो रहा है")}</h2><p>{translate("Try another delivery area or browse the full catalogue.", "दूसरा डिलीवरी क्षेत्र चुनें या पूरा कैटलॉग देखें।")}</p><button type="button" className="btn" onClick={() => onCatalog("", "")}>{translate("Browse products", "उत्पाद देखें")}</button></div></section>}
  </>;
}

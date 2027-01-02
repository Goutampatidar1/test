import { useEffect, useRef, useState, type FormEvent } from "react";
import { useStoreI18n } from "../../../i18n/LanguageProvider";
import { currency, request, type Product } from "../../api";
import { productPath } from "../../../lib/store-routes";
import type { HeaderProps } from "../contracts";
import Icon from "../Icon";
import ThemeImage from "../ThemeImage";
import { categoryTint } from "../palette";
import { openProduct } from "./ProductCard";

export default function Header(props: HeaderProps) {
  const { translate, lang, setLang, categoryName } = useStoreI18n();
  const [query, setQuery] = useState(() => new URLSearchParams(location.search).get("search") || "");
  const [menu, setMenu] = useState(false), [focused, setFocused] = useState(false);
  const [hits, setHits] = useState<Product[]>([]), [loading, setLoading] = useState(false);
  const root = useRef<HTMLElement>(null), categoryButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!menu) return;
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") { setMenu(false); categoryButton.current?.focus(); } };
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setMenu(false); };
    addEventListener("keydown", escape); addEventListener("pointerdown", outside);
    return () => { removeEventListener("keydown", escape); removeEventListener("pointerdown", outside); };
  }, [menu]);
  useEffect(() => {
    setHits([]);
    if (query.trim().length < 2 || !focused) { setLoading(false); return; }
    const ac = new AbortController();
    const timer = setTimeout(() => {
      setLoading(true);
      void request<Product>("/public/products?limit=5&search=" + encodeURIComponent(query.trim()) + "&" + props.catalogArea, "", undefined, ac.signal)
        .then(response => { if (!ac.signal.aborted) setHits(response.data); })
        .catch(() => {})
        .finally(() => { if (!ac.signal.aborted) setLoading(false); });
    }, 250);
    return () => { clearTimeout(timer); ac.abort(); };
  }, [query, focused, props.catalogArea]);
  const submit = (event: FormEvent) => { event.preventDefault(); setFocused(false); setMenu(false); props.onCatalog("", query.trim()); };
  const path = location.pathname;
  const deliveryLabel = `${translate("Delivering to", "डिलीवरी")} ${props.locationLabel || translate("Choose area", "क्षेत्र चुनें")}. ${translate("Choose delivery area", "डिलीवरी क्षेत्र चुनें")}`;
  const languageLabel = `EN हिं — ${translate("Switch to Hindi", "अंग्रेज़ी में बदलें")}`;
  const open = (action: () => void) => { setMenu(false); setFocused(false); action(); };
  return <>
    <a className="ohoSkip" href="#shopping-main">{translate("Skip to products", "उत्पादों पर जाएँ")}</a>
    <header className="ohoHeader" ref={root}><div className="wrap top"><a className="logo" href="/" aria-label={translate("OHO E-Bazar home", "ओहो ई-बाज़ार होम")}><ThemeImage src="/images/logo.webp" alt="OHO E-Bazar" width={136} height={64} /></a>
      <div className="bar"><form role="search" onSubmit={submit}>
        <button type="button" className="has area" onClick={() => props.onLocation?.()} aria-label={deliveryLabel}><Icon n="pin" /><span><small>{translate("Delivering to", "डिलीवरी")}</small>{" "}{props.locationLabel || translate("Choose area", "क्षेत्र चुनें")}</span><Icon n="down" /></button>
        <input id="search" type="search" autoComplete="off" value={query} placeholder={translate("What are you looking for?", "आप क्या ढूँढ रहे हैं?")} aria-label={translate("Search products", "उत्पाद खोजें")} aria-controls={focused && query.trim().length >= 2 ? "oho-search-suggestions" : undefined} onFocus={() => { setFocused(true); setMenu(false); }} onBlur={event => { if (!event.currentTarget.form?.contains(event.relatedTarget as Node)) setFocused(false); }} onKeyDown={event => { if (event.key === "Escape") setFocused(false); }} onChange={event => setQuery(event.target.value)} />
        <button type="submit" className="find" aria-label={translate("Search", "खोजें")}><Icon n="search" /></button>
        {focused && query.trim().length >= 2 && <div className="hits" id="oho-search-suggestions" aria-label={translate("Search suggestions", "खोज सुझाव")} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setFocused(false); }}>
          {loading ? <p role="status">{translate("Searching…", "खोज रहे हैं…")}</p> : hits.length ? hits.map(product => <a key={product._id} href={productPath(product)} onClick={event => { setFocused(false); openProduct(event, product, props.onProduct); }}><span className="thumb" style={{ background: categoryTint(product.category?._id) }}><ThemeImage src={product.thumbnail || product.image || undefined} alt="" /></span><span>{product.name}<small>{product.category && categoryName(product.category.name)}</small></span>{typeof product.price === "number" && <b>{currency(product.price)}</b>}</a>) : <p>{translate("Press Enter to see all matching products.", "सभी संबंधित उत्पाद देखने के लिए एंटर दबाएँ।")}</p>}
        </div>}
      </form>
      <button type="button" className="ic lang" onClick={() => setLang(lang === "hi" ? "en" : "hi")} aria-label={languageLabel}><span className={lang === "en" ? "on" : ""}>EN</span>{" "}<span className={lang === "hi" ? "on" : ""}>हिं</span></button>
      <button type="button" className="ic big" onClick={() => open(props.onSaved)} aria-label={translate("Saved items", "पसंदीदा सामान")}><Icon n="heart" />{props.savedCount > 0 && <em key={props.savedCount}>{props.savedCount}</em>}</button>
      <button type="button" className="ic big" onClick={() => open(props.onAccount)}><Icon n="user" /><span>{translate(props.signedIn ? "Account" : "Login", props.signedIn ? "खाता" : "लॉगिन")}</span></button>
      <button type="button" className="ic cartb bagButton" onClick={() => open(props.onBag)} aria-label={`${translate("Cart", "कार्ट")}, ${props.quantity} ${translate("items", "उत्पाद")}`}><Icon n="cart" /><span>{translate("Cart", "कार्ट")}</span>{props.quantity > 0 && <em key={props.quantity}>{props.quantity}</em>}</button></div>
      <nav className="sub" aria-label={translate("Main navigation", "मुख्य नेविगेशन")}><button type="button" ref={categoryButton} className="has" aria-expanded={menu} aria-controls="oho-category-menu" onClick={() => { setMenu(!menu); setFocused(false); }}><Icon n="grid" />{translate("Categories", "श्रेणियाँ")}<Icon n="down" /></button>
        <a href="/shop#catalog" aria-current={path === "/shop" && !location.search ? "page" : undefined}>{translate("Shop", "खरीदारी")}</a><a href="/shop?offers=1#catalog">{translate("Offers", "ऑफ़र")}</a><a href="/shop?view=sellers">{translate("Sellers", "विक्रेता")}</a><a href="/reels" aria-current={path === "/reels" ? "page" : undefined}>{translate("Reels", "रील्स")}</a><a href="/refer-and-earn">{translate("Refer & earn", "रेफ़र करें और कमाएँ")}</a><button type="button" onClick={() => open(props.onOrders)}>{translate("My orders", "मेरे ऑर्डर")}</button>
      </nav>
      {menu && <div className="pop mega" id="oho-category-menu">{props.categories.length ? props.categories.map(category => <a key={category._id} href={`/shop?category=${encodeURIComponent(category._id)}#catalog`} onClick={() => setMenu(false)}><span style={{ background: categoryTint(category._id) }}><ThemeImage src={category.image} alt="" loading="lazy" /></span>{categoryName(category.name)}</a>) : <p>{translate("Categories are loading. You can still search the shop.", "श्रेणियाँ लोड हो रही हैं। आप दुकान में खोज सकते हैं।")}</p>}</div>}
    </div></header>
    <nav className="dock" aria-label={translate("Shortcuts", "शॉर्टकट")}><a href="/" aria-current={path === "/" ? "page" : undefined}><Icon n="home" />{translate("Home", "होम")}</a><a href="/shop#catalog" aria-current={path === "/shop" ? "page" : undefined}><Icon n="grid" />{translate("Shop", "खरीदारी")}</a><a href="/reels" aria-current={path === "/reels" ? "page" : undefined}><Icon n="play" />{translate("Reels", "रील्स")}</a><button type="button" onClick={props.onSaved}><Icon n="heart" />{translate("Saved", "पसंदीदा")}</button><button type="button" onClick={props.onAccount}><Icon n="user" />{translate(props.signedIn ? "Account" : "Login", props.signedIn ? "खाता" : "लॉगिन")}</button></nav>
  </>;
}

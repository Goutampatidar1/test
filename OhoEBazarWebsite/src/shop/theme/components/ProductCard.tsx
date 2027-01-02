import { flushSync } from "react-dom";
import type { MouseEvent } from "react";
import { currency, type Product } from "../../api";
import { productPath } from "../../../lib/store-routes";
import { useStoreI18n } from "../../../i18n/LanguageProvider";
import type { ProductActions } from "../contracts";
import Icon from "../Icon";
import ThemeImage from "../ThemeImage";
import { categoryTint } from "../palette";

export function openProduct(event: MouseEvent<HTMLAnchorElement>, product: Product, onProduct: ProductActions["onProduct"]) {
  if (event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
  event.preventDefault();
  const image = event.currentTarget.closest("[data-p]")?.querySelector<HTMLImageElement>("img");
  document.querySelectorAll<HTMLElement>("[data-shot]").forEach(node => { node.style.viewTransitionName = "none"; });
  if (image) image.style.viewTransitionName = "shot";
  if (document.startViewTransition && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    const transition = document.startViewTransition(() => flushSync(() => onProduct(product)));
    void transition.finished.catch(() => {});
  } else onProduct(product);
}

export function productDiscount(product: Product) {
  return typeof product.price === "number" && typeof product.mrp === "number" && product.mrp > product.price && product.price >= 0
    ? Math.round((1 - product.price / product.mrp) * 100) : 0;
}

export default function ProductCard({ product, ...actions }: ProductActions & { product: Product }) {
  const { translate } = useStoreI18n();
  const saved = actions.isSaved(product), quantity = actions.quantity(product), discount = productDiscount(product);
  const out = product.inStock === false || (typeof product.stock === "number" && product.stock <= 0);
  const choose = product.variantType === "multi" || (product.combinations?.length ?? 0) > 1;
  const realPrice = typeof product.price === "number" && Number.isFinite(product.price);
  const rating = typeof product.rating === "number" && product.rating > 0;
  const href = productPath(product);
  return <article className="card" data-p>
    <a className="shot" href={href} style={{ background: categoryTint(product.category?._id) }} onClick={event => openProduct(event, product, actions.onProduct)} tabIndex={-1} aria-hidden="true"><ThemeImage src={product.thumbnail || product.image || undefined} alt="" loading="lazy" decoding="async" whiteBackground /></a>
    {discount > 0 && <span className="off">{discount}% {translate("off", "छूट")}</span>}
    <button type="button" className="save" aria-pressed={saved} aria-label={`${translate(saved ? "Unsave" : "Save", saved ? "पसंदीदा से हटाएँ" : "पसंदीदा में रखें")} ${product.name}`} onClick={() => actions.onSave(product)}><Icon n="heart" /></button>
    <div className="body"><h3><a href={href} onClick={event => openProduct(event, product, actions.onProduct)}>{product.name}</a></h3>
      {(product.vendor?.name || rating) && <small className="sellerLine">{product.vendor?.name && <span className="sellerName" title={product.vendor.name}>{product.vendor.name}</span>}{rating && <b className="rate">{product.rating!.toFixed(1)} <span aria-label={translate("stars", "सितारे")}>★</span></b>}</small>}
      <p className="price">{realPrice ? currency(product.price) : translate("Price unavailable", "कीमत उपलब्ध नहीं")}{discount > 0 && <s>{currency(product.mrp)}</s>}</p>
      {out ? <span className="quick gone">{translate("Out of stock", "स्टॉक में नहीं")}</span> : choose ? <a className="quick" href={href} onClick={event => openProduct(event, product, actions.onProduct)}>{translate("Choose option", "विकल्प चुनें")}</a> : quantity > 0 ? <span className="qty cardQty"><button type="button" disabled={actions.disabled} aria-label={`${translate("Decrease", "कम करें")} ${product.name}`} onClick={() => actions.onAdd(product, -1)}><Icon n="minus" /></button><b aria-live="polite">{quantity}</b><button type="button" disabled={actions.disabled || (typeof product.stock === "number" && quantity >= product.stock)} aria-label={`${translate("Increase", "बढ़ाएँ")} ${product.name}`} onClick={() => actions.onAdd(product, 1)}><Icon n="plus" /></button></span> : <button type="button" className="quick" disabled={actions.disabled || !realPrice} onClick={() => actions.onAdd(product, 1)}><Icon n="cart" />{translate("Add to cart", "कार्ट में डालें")}</button>}
    </div>
  </article>;
}

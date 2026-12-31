import { useEffect, useState, type ReactNode } from "react";
import { ArrowUpRight, Heart, MapPin, Minus, Plus, ShoppingCart, Star, Store, ImageOff } from "lucide-react";
import { currency, photo, request, type Option, type Product } from "./api";
import { productPath } from "../lib/store-routes";
import "./home-collections.css";

function CardImage({ src, alt }: { src?: string | null; alt: string }) {
  const [failed, setFailed] = useState(false);
  return src && !failed ? <img src={photo(src)} alt={alt} width="480" height="480" loading="lazy" onError={() => setFailed(true)} /> : <span className="homeImageFallback" role="img" aria-label={alt + ": image unavailable"}><ImageOff size={34} aria-hidden="true" /><span>Image unavailable</span></span>;
}

type Shop = { _id: string; name: string; image?: string; shopLogo?: string; coverImage?: string; city?: string; subDistrict?: string; state?: string; location?: string; rating?: number | null; ratingCount?: number; productCount?: number; discountBadge?: string };

export function HomeProductCard({ product: p, saved, onSave, onProduct, onAdd, quantity, disabled }: { product: Product; saved: boolean; onSave: (p: Product) => void; onProduct: (p: Product) => void; onAdd: (p: Product, delta?: number) => void; quantity: number; disabled: boolean }) {
  const off = p.price != null && p.mrp != null && p.mrp > p.price ? Math.round((1 - p.price / p.mrp) * 100) : 0;
  const unavailable = p.inStock === false || p.stock === 0;
  return <article className="homeProductCard">
    <div className="homeProductArt"><a href={productPath(p)} aria-label={"View " + p.name} onClick={e => { if (!e.metaKey && !e.ctrlKey && !e.shiftKey && e.button === 0) { e.preventDefault(); onProduct(p); } }}><CardImage key={p.thumbnail || p.image} src={p.thumbnail || p.image} alt={p.name} /></a>
      {off > 0 && <span className="homeDiscount">{off}% OFF</span>}
      <button type="button" className="homeSave" aria-label={"Save " + p.name} aria-pressed={saved} onClick={() => onSave(p)}><Heart size={21} fill={saved ? "currentColor" : "none"} aria-hidden="true" /></button>
    </div>
    <div className="homeProductBody"><a className="homeProductName" href={productPath(p)} onClick={e => { if (!e.metaKey && !e.ctrlKey && !e.shiftKey && e.button === 0) { e.preventDefault(); onProduct(p); } }}>{p.name}</a>
      {p.vendor?.name && <p className="homeProductSeller"><Store size={15} aria-hidden="true" />{p.vendor.name}</p>}
      <div className="homeProductPrice"><strong>{currency(p.price)}</strong>{off > 0 && <del>{currency(p.mrp)}</del>}</div>
      {p.rating != null && !!p.ratingCount && <p className="homeRating"><Star size={13} fill="currentColor" aria-hidden="true" />{Number(p.rating).toFixed(1)} <span>({p.ratingCount})</span></p>}
      <div className="homeProductAction">{quantity > 0 && p.variantType !== "multi" ? <div className="homeQuantity" aria-label={"Cart quantity for " + p.name}><button type="button" aria-label={"Decrease quantity: " + p.name} disabled={disabled} onClick={() => onAdd(p, -1)}><Minus size={18} /></button><output aria-live="polite">{quantity} in cart</output><button type="button" aria-label={"Increase quantity: " + p.name} disabled={disabled || unavailable || (p.stock !== undefined && quantity >= p.stock)} onClick={() => onAdd(p)}><Plus size={18} /></button></div> : <button type="button" className="homeAdd" disabled={unavailable || disabled} onClick={() => p.variantType === "multi" ? onProduct(p) : onAdd(p)}>{unavailable ? "Out of stock" : p.variantType === "multi" ? <>View options <ArrowUpRight size={17} /></> : <><ShoppingCart size={17} />Add to cart</>}</button>}</div>
    </div>
  </article>;
}

export function RecentlyViewed({ products, renderProduct }: { products: Product[]; renderProduct: (p: Product) => ReactNode }) {
  const [rows, setRows] = useState<Product[]>([]);
  useEffect(() => {
    const ac = new AbortController();
    void Promise.all(products.map(p => request<Product>("/public/product-detail/" + p._id, "", undefined, ac.signal).then(r => r.data[0]).catch(() => null)))
      .then(result => { if (!ac.signal.aborted) setRows(result.filter((p): p is Product => !!p)); });
    return () => ac.abort();
  }, [products]);
  if (!rows.length) return null;
  return <section className="homeCollection homeCollection--recent" aria-label="Recently viewed"><header><h2>Recently viewed</h2></header><div className="homeCategoryProducts">{rows.map(renderProduct)}</div></section>;
}

export function NearbyShops({ areaParams }: { areaParams: string }) {
  const [shops, setShops] = useState<Shop[]>([]);
  useEffect(() => {
    const ac = new AbortController(); setShops([]);
    if (areaParams) void request<typeof shops[number]>("/public/nearby-vendors?limit=8&" + areaParams, "", undefined, ac.signal)
      .then(r => { if (!ac.signal.aborted) setShops(r.data); }).catch(() => {});
    return () => ac.abort();
  }, [areaParams]);
  if (!shops.length) return null;
  return <section className="homeCollection" id="nearby-shops" aria-label="Nearby shops"><header><div><h2>Nearby shops</h2><p className="homeCollectionLead">Discover shops from your trusted local sellers</p></div></header><div className="nearbyShopGrid">{shops.map(shop => <a key={shop._id} href={"/shop?vendor=" + encodeURIComponent(shop._id)}>
    <div className="nearbyShopArt">{shop.coverImage || shop.image || shop.shopLogo ? <CardImage key={shop.coverImage || shop.image || shop.shopLogo} src={shop.coverImage || shop.image || shop.shopLogo} alt={shop.name} /> : <Store size={48} aria-hidden="true" />}{shop.discountBadge && <span className="homeDiscount">{shop.discountBadge}</span>}</div>
    <div className="nearbyShopBody"><div className="nearbyShopTitle"><h3>{shop.name}</h3>{shop.rating != null && <span className="homeRating">{Number(shop.rating).toFixed(1)} <Star size={13} fill="currentColor" aria-hidden="true" /></span>}</div><p><MapPin size={16} aria-hidden="true" />{[shop.city, shop.subDistrict, shop.state].filter(Boolean).join(", ") || shop.location || "Local shop"}</p>{shop.productCount != null && <small>{shop.productCount} {shop.productCount === 1 ? "product" : "products"}</small>}<span className="nearbyShopLink">Visit shop <ArrowUpRight size={17} aria-hidden="true" /></span></div>
  </a>)}</div></section>;
}
export function CategoryCollections({ categories, areaParams, renderProduct }: { categories: Option[]; areaParams: string; renderProduct: (product: Product) => ReactNode }) {
  const [groups, setGroups] = useState<{ category: Option; products: Product[] }[]>([]);
  useEffect(() => {
    const ac = new AbortController(); setGroups([]);
    void Promise.all(categories.map(async category => {
      try { const r = await request<Product>("/public/products?limit=4&category=" + category._id + "&" + areaParams, "", undefined, ac.signal); return { category, products: r.data }; }
      catch { return { category, products: [] }; }
    })).then(rows => { if (!ac.signal.aborted) setGroups(rows.filter(row => row.products.length)); });
    return () => ac.abort();
  }, [categories, areaParams]);
  return <>{groups.map(group => <section key={group.category._id} className="homeCollection" aria-label={group.category.name + " products"}>
    <header><h2>{group.category.name}</h2><a href={"/shop?category=" + group.category._id + "#catalog"}>View all <ArrowUpRight size={17} /></a></header>
    <div className="homeCategoryProducts">{group.products.map(renderProduct)}</div>
  </section>)}</>;
}

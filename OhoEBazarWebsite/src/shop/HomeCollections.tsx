import { useEffect, useState } from "react";
import { ArrowUpRight, Store } from "lucide-react";
import { currency, photo, request, type Option, type Product } from "./api";
import { productPath } from "../lib/store-routes";
import "./home-collections.css";

export function NearbyShops({ areaParams }: { areaParams: string }) {
  const [shops, setShops] = useState<{ _id: string; name: string; image?: string; shopLogo?: string; city?: string; subDistrict?: string }[]>([]);
  useEffect(() => {
    const ac = new AbortController(); setShops([]);
    if (areaParams) void request<typeof shops[number]>("/public/nearby-vendors?limit=8&" + areaParams, "", undefined, ac.signal)
      .then(r => { if (!ac.signal.aborted) setShops(r.data); }).catch(() => {});
    return () => ac.abort();
  }, [areaParams]);
  if (!shops.length) return null;
  return <section className="homeCollection" aria-label="Nearby shops"><header><h2>Nearby shops</h2></header><div className="nearbyShopGrid">{shops.map(shop => <a key={shop._id} href={"/shop?vendor=" + shop._id + "#catalog"}>
    {shop.image || shop.shopLogo ? <img src={photo(shop.image || shop.shopLogo)} alt="" width="64" height="64" loading="lazy" /> : <Store size={32} aria-hidden="true" />}
    <div><h3>{shop.name}</h3><p>{[shop.subDistrict, shop.city].filter(Boolean).join(", ")}</p></div><ArrowUpRight size={18} />
  </a>)}</div></section>;
}
export function CategoryCollections({ categories, areaParams, onProduct }: { categories: Option[]; areaParams: string; onProduct: (product: Product) => void }) {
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
    <div className="homeCategoryProducts">{group.products.map(product => <a key={product._id} href={productPath(product)} onClick={event => { if (event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey) { event.preventDefault(); onProduct(product); } }}>
      <img src={photo(product.thumbnail || product.image)} alt="" width="320" height="320" loading="lazy" /><h3>{product.name}</h3><strong>{currency(product.price)}</strong><span>View product <ArrowUpRight size={16} /></span>
    </a>)}</div>
  </section>)}</>;
}

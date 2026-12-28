import { useEffect, useState } from "react";
import ShopNavigation from "./ShopNavigation";
import { request, type Line, type Option } from "./api";
import { productPath } from "../lib/store-routes";
import "./shop.css";
import "./retail.css";
import "./commerce.css";
import "./storefront.css";

const go = (url: string) => () => {
  location.href = url;
};

/** The storefront header for pages outside the shop (All India, Refer & Earn, 404): same header, links instead of panels. */
export default function SiteHeader({ onAccount }: { onAccount?: () => void }) {
  const token = sessionStorage.getItem("oho.shop.session") || "";
  const [categories, setCategories] = useState<Option[]>([]);
  const [quantity, setQuantity] = useState(0);
  useEffect(() => {
    const ac = new AbortController();
    request<Option>("/public/categories?mode=ecom&limit=100", "", undefined, ac.signal)
      .then((r) => setCategories(r.data))
      .catch(() => {});
    if (token)
      request<Line>("/user/cart", token, undefined, ac.signal)
        .then((r) => setQuantity(r.data.reduce((n, l) => n + l.quantity, 0)))
        .catch(() => {});
    return () => ac.abort();
  }, [token]);
  return (
    <div className="store retailStore siteHeader">
      <ShopNavigation
        categories={categories}
        catalogArea=""
        signedIn={!!token}
        catalogHref="/#catalog"
        quantity={quantity}
        savedCount={0}
        savedActive={false}
        onCatalog={(category, query) => {
          const q = new URLSearchParams();
          if (category) q.set("category", category);
          if (query) q.set("search", query);
          location.href = "/" + (q.size ? "?" + q : "") + "#catalog";
        }}
        onProduct={(p) => {
          location.href = productPath(p);
        }}
        onSaved={go("/?saved=1#catalog")}
        onAccount={onAccount ?? go("/account")}
        onWallet={go("/wallet")}
        onOrders={go("/orders")}
        onBag={go("/cart")}
      />
    </div>
  );
}

import { useEffect, useState } from "react";
import { request, type Product } from "../../api";
import { useStoreI18n } from "../../../i18n/LanguageProvider";
import type { ProductActions } from "../contracts";
import ProductRow from "./ProductRow";

export default function RecentlyViewed(actions: ProductActions) {
  const { translate } = useStoreI18n();
  const [rows, setRows] = useState<Product[]>([]);
  useEffect(() => {
    let controller: AbortController;
    const load = () => {
      controller?.abort(); controller = new AbortController();
      const signal = controller.signal;
      let ids: string[] = [];
      try { ids = (JSON.parse(sessionStorage.getItem("oho.shop.viewed") || "[]") as Product[]).map(p => p._id).filter(id => typeof id === "string").slice(0, 6); } catch { /* Storage is optional. */ }
      void Promise.all(ids.map(id => request<Product>("/public/product-detail/" + encodeURIComponent(id), "", undefined, signal).then(r => r.data[0]).catch(() => null)))
        .then(products => { if (!signal.aborted) setRows(products.filter((p): p is Product => !!p)); });
    };
    load(); window.addEventListener("oho-product", load);
    return () => { controller?.abort(); window.removeEventListener("oho-product", load); };
  }, []);
  return <ProductRow title={translate("Recently viewed", "हाल में देखे गए")} products={rows} {...actions} />;
}

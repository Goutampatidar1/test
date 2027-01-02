import { useRef } from "react";
import type { Product } from "../../api";
import type { ProductActions } from "../contracts";
import { useStoreI18n } from "../../../i18n/LanguageProvider";
import ProductCard from "./ProductCard";
import Icon from "../Icon";

export default function ProductRow({ title, href = "/shop#catalog", products, ...actions }: ProductActions & { title: string; href?: string; products: Product[] }) {
  const rail = useRef<HTMLDivElement>(null);
  const { translate } = useStoreI18n();
  const scroll = (direction: number) => rail.current?.scrollBy({ left: direction * rail.current.clientWidth * .8, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  if (!products.length) return null;
  return <section className="wrap"><div className="block"><div className="head"><h2>{title}</h2><span className="ctl"><a href={href}>{translate("View all", "सभी देखें")}</a><button type="button" aria-label={translate(`Scroll ${title} back`, `${title} पीछे देखें`)} onClick={() => scroll(-1)}><Icon n="back" /></button><button type="button" aria-label={translate(`Scroll ${title} forward`, `${title} आगे देखें`)} onClick={() => scroll(1)}><Icon n="arrow" /></button></span></div><div className="rail" ref={rail}>{products.map(product => <ProductCard key={product._id} product={product} {...actions} />)}</div></div></section>;
}

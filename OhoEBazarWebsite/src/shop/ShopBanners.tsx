import { useEffect, useRef, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { photo, request } from "./api";
import { productPath } from "../lib/store-routes";
import "./shop-banners.css";

type Banner = {
  _id: string; title?: string; image?: string; bannerImage?: string; bannerUrl?: string;
  subtitle?: string; ctaText?: string; related?: string; relatedId?: string;
  category?: string | { _id: string }; categoryId?: string; ownerType?: string; targetType?: string;
  targetProductId?: string; productId?: string; targetVendorId?: string; vendorId?: string;
};
function destination(banner: Banner) {
  const product = banner.targetProductId || banner.productId || (banner.related === "product" ? banner.relatedId : "");
  const vendor = banner.targetVendorId || banner.vendorId || (banner.related === "vendor" ? banner.relatedId : "");
  const category = banner.categoryId || (typeof banner.category === "object" ? banner.category._id : banner.category) || (banner.related === "category" ? banner.relatedId : "");
  if (product) return productPath({ _id: product, name: banner.title || "product" });
  if (vendor) return "/shop?vendor=" + encodeURIComponent(vendor) + "#catalog";
  if (banner.related === "category" && category) return "/shop?category=" + encodeURIComponent(category) + "#catalog";
  return "/shop#catalog";
}
function BannerImage({ banner }: { banner: Banner }) {
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  return <div className="shopBannerMedia" style={size ? { aspectRatio: `${size.width} / ${size.height}`, maxWidth: size.width } : undefined}>
    <img src={photo(banner.image || banner.bannerImage || banner.bannerUrl)} alt={banner.title || "Shop offer"} loading="lazy" decoding="async" onLoad={event => {
      const image = event.currentTarget;
      if (image.naturalWidth && image.naturalHeight) setSize({ width: image.naturalWidth, height: image.naturalHeight });
    }} />
  </div>;
}
function BannerRail({ title, banners, sponsored = false }: { title: string; banners: Banner[]; sponsored?: boolean }) {
  const rail = useRef<HTMLDivElement>(null);
  const current = useRef(0);
  const [active, setActive] = useState(0);
  const [reducedMotion, setReducedMotion] = useState(() => matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [interacting, setInteracting] = useState(false);
  const [focused, setFocused] = useState(false);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const preference = matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(preference.matches);
    preference.addEventListener("change", update);
    return () => preference.removeEventListener("change", update);
  }, []);
  useEffect(() => {
    const element = rail.current;
    if (!element) return;
    const update = () => { current.current = Math.round(element.scrollLeft / (element.clientWidth || 1)); setActive(current.current); };
    const observer = new ResizeObserver(() => {
      element.scrollTo({ left: current.current * element.clientWidth, behavior: "instant" });
      update();
    });
    observer.observe(element);
    const visibility = new IntersectionObserver(entries => setVisible(entries[0].isIntersecting), { threshold: 0.25 });
    visibility.observe(element);
    element.addEventListener("scroll", update, { passive: true });
    update();
    return () => { observer.disconnect(); visibility.disconnect(); element.removeEventListener("scroll", update); };
  }, [banners]);
  useEffect(() => {
    if (reducedMotion || interacting || focused || !visible || banners.length < 2) return;
    const timer = window.setInterval(() => {
      const element = rail.current;
      if (!element || document.hidden) return;
      const next = (current.current + 1) % banners.length;
      element.scrollTo({ left: next * element.clientWidth, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
    }, 3000);
    return () => clearInterval(timer);
  }, [reducedMotion, interacting, focused, visible, banners.length]);
  if (!banners.length) return null;
  return <section className="shopBanners" aria-label={title} aria-roledescription="carousel"
    onMouseEnter={() => setInteracting(true)} onMouseLeave={() => setInteracting(false)}
    onFocusCapture={() => setFocused(true)} onBlurCapture={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}>
    <header><h2>{title}</h2></header>
    <div ref={rail} className="shopBannerRail">
      {banners.map((banner, index) => <a key={banner._id} className="shopBanner" href={destination(banner)} tabIndex={active === index ? 0 : -1} aria-hidden={active !== index}>
        <BannerImage banner={banner} />
        <div className="shopBannerCaption"><div>{sponsored && <span>Sponsored</span>}<h3>{banner.title || "Discover local offers"}</h3>{banner.subtitle && <p>{banner.subtitle}</p>}</div><span className="shopBannerCta">{banner.ctaText || "Explore"}<ArrowUpRight size={18} /></span></div>
      </a>)}
    </div>
    {banners.length > 1 && <p className="shopBannerPosition" aria-live="off">{active + 1} / {banners.length}</p>}
  </section>;
}
export default function ShopBanners({ token, areaParams, city = "", section = "all" }: { token: string; areaParams: string; city?: string; section?: "regular" | "sponsored" | "all" }) {
  const [regular, setRegular] = useState<Banner[]>([]);
  const [sponsored, setSponsored] = useState<Banner[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    setRegular([]); setSponsored([]);
    if (section !== "sponsored") void request<Banner>("/public/banners?type=user&city=" + encodeURIComponent(city), "", undefined, controller.signal)
      .then(response => { if (!controller.signal.aborted) setRegular(response.data.filter(b => !!(b.image || b.bannerImage || b.bannerUrl) && !["venue", "service"].includes(b.targetType || ""))); })
      .catch(() => {});
    if (section !== "regular" && token && areaParams) void request<Banner>("/user/promotional-banners?ownerType=ecom&" + areaParams, token, undefined, controller.signal)
      .then(response => { if (!controller.signal.aborted) setSponsored(response.data.filter(b => b.ownerType === "ecom" && !!(b.image || b.bannerImage || b.bannerUrl))); })
      .catch(() => {});
    return () => controller.abort();
  }, [token, areaParams, city, section]);
  return <><BannerRail title="Offers for you" banners={regular} /><BannerRail title="Sponsored shops" banners={sponsored} sponsored /></>;
}

import { useEffect, useRef, useState } from "react";
import { photo, request } from "./api";
import { productPath } from "../lib/store-routes";
import "./shop-banners.css";

type Banner = {
  _id: string; title?: string; image?: string; bannerImage?: string; bannerUrl?: string;
  subtitle?: string; ctaText?: string; related?: string; relatedId?: string;
  category?: string | { _id: string }; categoryId?: string; ownerType?: string; targetType?: string;
  targetProductId?: string; productId?: string; targetVendorId?: string; vendorId?: string;
  imageWidth?: number; imageHeight?: number;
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
function BannerImage({ banner, sponsored, first }: { banner: Banner; sponsored: boolean; first: boolean }) {
  return <div className="shopBannerMedia">
    <img src={photo(banner.image || banner.bannerImage || banner.bannerUrl)} alt={banner.title || "Shop offer"}
      width={banner.imageWidth || (sponsored ? 2600 : 1200)} height={banner.imageHeight || (sponsored ? 1000 : 600)}
      loading={!sponsored && first ? "eager" : "lazy"} fetchPriority={!sponsored && first ? "high" : "auto"} decoding="async" />
  </div>;
}
function BannerRail({ title, banners, sponsored = false }: { title: string; banners: Banner[]; sponsored?: boolean }) {
  const rail = useRef<HTMLDivElement>(null);
  const current = useRef(0);
  const [active, setActive] = useState(0);
  const [reducedMotion, setReducedMotion] = useState(() => matchMedia("(prefers-reduced-motion: reduce)").matches);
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
    if (reducedMotion || focused || !visible || banners.length < 2) return;
    const timer = window.setInterval(() => {
      const element = rail.current;
      if (!element || document.hidden) return;
      const next = (current.current + 1) % banners.length;
      element.scrollTo({ left: next * element.clientWidth, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
    }, 3000);
    return () => clearInterval(timer);
  }, [reducedMotion, focused, visible, banners.length]);
  if (!banners.length) return null;
  return <section className={"shopBanners" + (sponsored ? " shopBanners--sponsored" : "")} aria-label={title} aria-roledescription="carousel"
    onFocusCapture={() => setFocused(true)} onBlurCapture={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}>
    <div ref={rail} className="shopBannerRail">
      {banners.map((banner, index) => <a key={banner._id} className="shopBanner" href={destination(banner)} tabIndex={active === index ? 0 : -1} aria-hidden={active !== index}>
        <BannerImage banner={banner} sponsored={sponsored} first={index === 0} />
      </a>)}
    </div>
    {banners.length > 1 && <div className="shopBannerDots" role="group" aria-label="Choose banner">
      {banners.map((banner, index) => <button key={banner._id} type="button"
        aria-label={`Show banner ${index + 1} of ${banners.length}`} aria-pressed={active === index}
        onClick={() => rail.current?.scrollTo({ left: index * rail.current.clientWidth, behavior: reducedMotion ? "instant" : "smooth" })}>
        <span aria-hidden="true" />
      </button>)}
    </div>}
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

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { photo, request } from "../../api";
import { productPath } from "../../../lib/store-routes";
import { useStoreI18n } from "../../../i18n/LanguageProvider";
import Icon from "../Icon";

type ApiBanner = { _id: string; image?: string; bannerImage?: string; bannerUrl?: string; title?: string; related?: string; relatedId?: string; targetProductId?: string; productId?: string; targetVendorId?: string; vendorId?: string; categoryId?: string; category?: string | { _id: string }; ownerType?: string; targetType?: string };
type MeasuredBanner = { banner: ApiBanner; source: string; width: number; height: number };
type Props = { token?: string; areaParams?: string; cityName?: string };

function bannerHref(banner: ApiBanner) {
  const product = banner.targetProductId || banner.productId || (banner.related === "product" ? banner.relatedId : "");
  const vendor = banner.targetVendorId || banner.vendorId || (banner.related === "vendor" ? banner.relatedId : "");
  const category = banner.categoryId || (typeof banner.category === "object" ? banner.category._id : banner.category) || (banner.related === "category" ? banner.relatedId : "");
  return product ? productPath({ _id: product, name: banner.title || "product" }) : vendor ? `/shop?vendor=${encodeURIComponent(vendor)}#catalog` : category ? `/shop?category=${encodeURIComponent(category)}#catalog` : "/shop#catalog";
}

function measureBanner(banner: ApiBanner, signal: AbortSignal): Promise<MeasuredBanner | null> {
  return new Promise(resolve => {
    const image = new Image();
    const raw = banner.image || banner.bannerImage || banner.bannerUrl || "";
    const source = raw.startsWith("/images/") ? raw : photo(raw);
    if (!source || signal.aborted) { resolve(null); return; }
    let finished = false;
    const finish = (loaded: boolean) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      image.onload = null; image.onerror = null;
      resolve(loaded && image.naturalWidth > 0 && image.naturalHeight > 0 ? { banner, source, width: image.naturalWidth, height: image.naturalHeight } : null);
    };
    const abort = () => finish(false);
    const timer = setTimeout(() => finish(false), 8000);
    image.onload = () => finish(true);
    image.onerror = () => finish(false);
    signal.addEventListener("abort", abort, { once: true });
    image.src = source;
  });
}

export default function Banners({ token = "", areaParams = "", cityName = "" }: Props) {
  const { translate } = useStoreI18n();
  const [slides, setSlides] = useState<MeasuredBanner[]>([]), [loading, setLoading] = useState(true), [active, setActive] = useState(0);
  const [hover, setHover] = useState(false), [focused, setFocused] = useState(false), [paused, setPaused] = useState(false), [visible, setVisible] = useState(false);
  const [documentVisible, setDocumentVisible] = useState(() => !document.hidden);
  const [reduced, setReduced] = useState(() => matchMedia("(prefers-reduced-motion: reduce)").matches);
  const rail = useRef<HTMLDivElement>(null), section = useRef<HTMLElement>(null), current = useRef(0);
  const count = slides.length;

  useEffect(() => {
    const ac = new AbortController();
    setLoading(true); setSlides([]); setActive(0); current.current = 0; setPaused(false);
    const city = cityName || new URLSearchParams(areaParams).get("city") || "";
    const regular = request<ApiBanner>("/public/banners?type=user&city=" + encodeURIComponent(city), "", undefined, ac.signal)
      .then(r => r.data.filter(banner => !["venue", "service"].includes(banner.targetType || ""))).catch(() => [] as ApiBanner[]);
    const sponsored = token && areaParams ? request<ApiBanner>("/user/promotional-banners?ownerType=ecom&" + areaParams, token, undefined, ac.signal)
      .then(r => r.data.filter(banner => banner.ownerType === "ecom")).catch(() => [] as ApiBanner[]) : Promise.resolve([] as ApiBanner[]);
    void Promise.all([regular, sponsored]).then(async groups => {
      if (ac.signal.aborted) return;
      const banners = [...new Map(groups.flat().filter(banner => banner._id && !!(banner.image || banner.bannerImage || banner.bannerUrl)).map(banner => [banner._id, banner])).values()];
      // Commit once all images settle, preserving API order regardless of download speed.
      const measured = await Promise.all(banners.map(banner => measureBanner(banner, ac.signal)));
      if (!ac.signal.aborted) { setSlides(measured.filter((item): item is MeasuredBanner => item !== null)); setLoading(false); }
    });
    return () => ac.abort();
  }, [token, areaParams, cityName]);

  useEffect(() => {
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(media.matches);
    const updateVisibility = () => setDocumentVisible(!document.hidden);
    media.addEventListener("change", update); document.addEventListener("visibilitychange", updateVisibility);
    return () => { media.removeEventListener("change", update); document.removeEventListener("visibilitychange", updateVisibility); };
  }, []);
  useEffect(() => {
    const element = section.current, track = rail.current;
    if (!element || !track || !count) return;
    const observer = new IntersectionObserver(entries => setVisible(entries[0]?.isIntersecting ?? false), { threshold: .1 });
    const resize = new ResizeObserver(() => track.scrollTo({ left: current.current * track.clientWidth, behavior: "instant" }));
    observer.observe(element); resize.observe(track);
    return () => { observer.disconnect(); resize.disconnect(); };
  }, [count, loading]);
  useEffect(() => {
    if (hover || focused || paused || reduced || !visible || !documentVisible || count < 2) return;
    const timer = setTimeout(() => {
      const element = rail.current;
      if (element && !document.hidden) element.scrollTo({ left: ((current.current + 1) % count) * element.clientWidth, behavior: "smooth" });
    }, 5000);
    return () => clearTimeout(timer);
  }, [active, hover, focused, paused, reduced, visible, documentVisible, count]);

  const to = (index: number) => {
    if (!count) return;
    rail.current?.scrollTo({ left: ((index + count) % count) * rail.current.clientWidth, behavior: reduced ? "auto" : "smooth" });
  };
  if (loading) return <div className="dynamicBannerLoading" role="status" aria-label={translate("Loading offers", "ऑफ़र लोड हो रहे हैं")} />;
  if (!count) return null;
  const ratio = slides[active]?.width / slides[active]?.height || slides[0].width / slides[0].height;
  return <section ref={section} className="banners dynamicBanners" style={{ "--banner-ratio": ratio } as CSSProperties} aria-label={translate("Offers", "ऑफ़र")} aria-roledescription={translate("carousel", "स्लाइडर")} aria-describedby={count > 1 ? "banner-instructions" : undefined}
    onPointerEnter={() => setHover(true)} onPointerLeave={() => setHover(false)} onFocus={() => setFocused(true)} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setFocused(false); }}
    onKeyDown={event => { if (event.key === "Escape") { setPaused(true); return; } if (event.key === "ArrowRight" || event.key === "ArrowLeft") { event.preventDefault(); to(active + (event.key === "ArrowRight" ? 1 : -1)); } }}>
    <div className="track2" ref={rail} onScroll={event => { const index = Math.max(0, Math.min(count - 1, Math.round(event.currentTarget.scrollLeft / (event.currentTarget.clientWidth || 1)))); current.current = index; setActive(index); }}>
      {slides.map(({ banner, source, width, height }, index) => <div className={`slide apiSlide${index === active ? " on" : ""}`} key={banner._id} aria-hidden={index !== active}>
        <a href={bannerHref(banner)} tabIndex={index === active ? 0 : -1} aria-label={banner.title || translate("View offer", "ऑफ़र देखें")}><img src={source} alt={banner.title || translate("Shop offer", "दुकान का ऑफ़र")} width={width} height={height} loading={index ? "lazy" : "eager"} fetchPriority={index ? "auto" : "high"} decoding="async" onError={() => { current.current = 0; setActive(0); setSlides(items => items.filter(item => item.banner._id !== banner._id)); }} /></a>
      </div>)}
    </div>
    {count > 1 && <><p className="ohoSrOnly" id="banner-instructions">{translate("Use arrow keys to change offer. Press Escape to stop automatic sliding.", "ऑफ़र बदलने के लिए तीर कुंजियाँ दबाएँ। स्लाइडशो रोकने के लिए Escape दबाएँ।")}</p><div className="bannerControls" role="group" aria-label={translate("Offer controls", "ऑफ़र नियंत्रण")}>
      <button type="button" className="nav prev" aria-label={translate("Previous offer", "पिछला ऑफ़र")} onClick={() => to(active - 1)}><Icon n="back" /></button>
      <div className="dots">{slides.map(({ banner }, index) => <button type="button" key={banner._id} aria-label={`${translate("Offer", "ऑफ़र")} ${index + 1} / ${count}`} aria-pressed={index === active} onClick={() => to(index)}><i /></button>)}</div>
      <button type="button" className="nav next" aria-label={translate("Next offer", "अगला ऑफ़र")} onClick={() => to(active + 1)}><Icon n="arrow" /></button>
      <span className="bannerCounter" aria-hidden="true">{String(active + 1).padStart(2, "0")}<span> / {String(count).padStart(2, "0")}</span></span>
    </div></>}
  </section>;
}

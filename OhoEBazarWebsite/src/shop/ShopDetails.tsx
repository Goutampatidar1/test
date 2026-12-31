import { useEffect, useRef, useState } from "react";
import type { MouseEvent } from "react";
import { ArrowLeft, ArrowRight, Images, ImageOff, Mail, MapPin, Phone, ShoppingBag, Star, Store, X } from "lucide-react";
import { photo, request } from "./api";
import { useStoreI18n } from "../i18n/LanguageProvider";
import "./shop-details.css";

type ShopProfile = {
  _id: string; name: string; businessName?: string; coverImage?: string; shopLogo?: string;
  about?: string; description?: string; fullAddress?: string; address?: string; location?: string;
  email?: string; phone?: string; canCall?: boolean; showPhoneOnApp?: boolean;
  productCount?: number; shopPhotos?: string[]; rating?: number | null; ratingCount?: number;
};

function ShopPhoto({ src, alt, eager = false }: { src: string; alt: string; eager?: boolean }) {
  const [failed, setFailed] = useState(false);
  return src && !failed ? <img src={photo(src)} alt={alt} width="960" height="640" loading={eager ? "eager" : "lazy"} onError={() => setFailed(true)} />
    : <span className="shopDetailsImageFallback"><ImageOff size={32} aria-hidden="true" />{alt}</span>;
}

export default function ShopDetails({ vendorId }: { vendorId: string }) {
  const { translate } = useStoreI18n();
  const [profile, setProfile] = useState<ShopProfile | null>(null);
  const [error, setError] = useState("");
  const [version, retry] = useState(0);
  const gallery = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const controller = new AbortController();
    void request<ShopProfile>("/public/vendor-profile/" + encodeURIComponent(vendorId), "", undefined, controller.signal)
      .then(result => {
        if (controller.signal.aborted) return;
        const row = result.data[0];
        if (!row || row._id !== vendorId) throw Error(translate("This shop is unavailable.", "यह दुकान उपलब्ध नहीं है।"));
        setProfile(row);
      })
      .catch(reason => { if (!controller.signal.aborted) setError(reason.message || translate("Shop details could not load.", "दुकान की जानकारी लोड नहीं हुई।")); });
    return () => controller.abort();
  }, [vendorId, version, translate]);
  useEffect(() => {
    const dialog = gallery.current;
    if (!dialog) return;
    const close = () => { document.body.style.overflow = previousOverflow; };
    const previousOverflow = document.body.style.overflow;
    const target = location.hash === "#catalog" ? "catalog" : location.hash === "#shop-photos" ? "shop-photos" : "";
    const frame = target ? requestAnimationFrame(() => document.getElementById(target)?.scrollIntoView({ behavior: "instant", block: "start" })) : 0;
    dialog.addEventListener("close", close);
    return () => { cancelAnimationFrame(frame); dialog.removeEventListener("close", close); document.body.style.overflow = previousOverflow; };
  }, [profile]);
  function openGallery() {
    gallery.current?.showModal(); document.body.style.overflow = "hidden";
  }
  function showSection(event: MouseEvent<HTMLAnchorElement>, id: string) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const target = document.getElementById(id);
    if (!target) return;
    const url = new URL(location.href); url.hash = id;
    history.replaceState(null, "", url);
    target.scrollIntoView({ behavior: "instant", block: "start" });
    if (id === "catalog") document.getElementById("shop-products-heading")?.focus({ preventScroll: true });
  }
  const name = profile?.businessName || profile?.name || "";
  const photos = [...new Set((profile?.shopPhotos || []).filter(Boolean))];
  const address = profile?.fullAddress || profile?.address || profile?.location;
  const products = typeof profile?.productCount === "number" ? profile.productCount : null;
  return <section className="shopDetails" aria-label={translate("Shop details", "दुकान की जानकारी")}>
    <a className="shopDetailsBack" href="/#nearby-shops"><ArrowLeft size={18} aria-hidden="true" />{translate("Back to shops", "दुकानों पर वापस जाएँ")}</a>
    {error ? <div className="shopDetailsState" role="alert"><Store size={32} aria-hidden="true" /><p>{error}</p><button type="button" onClick={() => { setError(""); setProfile(null); retry(value => value + 1); }}>{translate("Retry", "फिर कोशिश करें")}</button></div>
      : !profile ? <div className="shopDetailsState shopDetailsLoading" role="status">{translate("Loading shop details…", "दुकान की जानकारी लोड हो रही है…")}</div>
      : <>
        <header className="shopDetailsHero">
          <div className="shopDetailsIdentity">
            <span className="shopDetailsEyebrow"><Store size={16} aria-hidden="true" />{translate("Shop on OHO E-Bazar", "ओहो ई-बाज़ार पर दुकान")}</span>
            <h1>{name}</h1>
            {profile.location && <p><MapPin size={17} aria-hidden="true" />{profile.location}</p>}
            {profile.rating != null && !!profile.ratingCount && <span className="shopDetailsRating"><Star size={16} fill="currentColor" aria-hidden="true" />{Number(profile.rating).toFixed(1)} <span>({profile.ratingCount})</span></span>}
          </div>
          {profile.coverImage || profile.shopLogo ? <div className="shopDetailsCover"><ShopPhoto key={profile.coverImage || profile.shopLogo} src={profile.coverImage || profile.shopLogo || ""} alt={name} eager /></div> : <div className="shopDetailsCover shopDetailsCover--empty"><Store size={64} aria-hidden="true" /></div>}
        </header>
        <div className="shopDetailsSummary">
          <a href="#catalog" onClick={event => showSection(event, "catalog")}><span className="shopDetailsStatIcon"><ShoppingBag size={22} aria-hidden="true" /></span><strong>{products ?? "—"}</strong><span>{translate("Products", "उत्पाद")}</span></a>
          <a href="#shop-photos" onClick={event => showSection(event, "shop-photos")}><span className="shopDetailsStatIcon shopDetailsStatIcon--photos"><Images size={22} aria-hidden="true" /></span><strong>{photos.length}</strong><span>{translate("Shop photos", "दुकान की तस्वीरें")}</span></a>
          <a className="shopDetailsProducts" href="#catalog" onClick={event => showSection(event, "catalog")}><ShoppingBag size={24} aria-hidden="true" /><span>{translate("Our Products", "हमारे उत्पाद")}</span><ArrowRight size={21} aria-hidden="true" /></a>
        </div>
        <div className="shopDetailsInfo">
          <section><h2>{translate("About us", "हमारे बारे में")}</h2><div className="shopDetailsInfoCard"><p>{profile.about || profile.description || translate("This shop has not added a description yet.", "इस दुकान ने अभी विवरण नहीं जोड़ा है।")}</p></div></section>
          <section><h2>{translate("Contact details", "संपर्क विवरण")}</h2><div className="shopDetailsInfoCard">
            {address && <p><MapPin size={20} aria-hidden="true" /><span>{address}</span></p>}
            {profile.canCall && profile.showPhoneOnApp !== false && profile.phone && <a href={"tel:" + profile.phone.replace(/[^+\d]/g, "")}><Phone size={19} aria-hidden="true" />{profile.phone}</a>}
            {profile.email && <a href={"mailto:" + profile.email}><Mail size={19} aria-hidden="true" />{profile.email}</a>}
            {!address && !profile.email && !(profile.canCall && profile.showPhoneOnApp !== false && profile.phone) && <p>{translate("No public contact details provided.", "सार्वजनिक संपर्क विवरण उपलब्ध नहीं हैं।")}</p>}
          </div></section>
        </div>
        <section className="shopDetailsPhotos" id="shop-photos"><div className="shopDetailsSectionHead"><h2>{translate("Shop photos", "दुकान की तस्वीरें")}</h2>{photos.length > 0 && <button type="button" onClick={openGallery}>{translate("View all", "सभी देखें")} ({photos.length})<ArrowRight size={16} aria-hidden="true" /></button>}</div>
          {photos.length ? <div className="shopDetailsPhotoGrid">{photos.slice(0, 4).map((src, index) => <button type="button" key={src} onClick={openGallery} aria-label={translate("View shop photo ", "दुकान की तस्वीर देखें ") + (index + 1)}><ShopPhoto src={src} alt={name + " · " + translate("Shop photo ", "दुकान की तस्वीर ") + (index + 1)} /></button>)}</div> : <p className="shopDetailsEmpty">{translate("No shop photos added yet.", "अभी दुकान की तस्वीरें नहीं जोड़ी गई हैं।")}</p>}
        </section>
        <dialog ref={gallery} className="shopDetailsGallery" aria-labelledby="shop-gallery-title" onClick={event => { if (event.target === event.currentTarget) gallery.current?.close(); }}><div className="shopDetailsSectionHead"><h2 id="shop-gallery-title">{name} · {translate("Shop photos", "दुकान की तस्वीरें")}</h2><button type="button" autoFocus aria-label={translate("Close shop photos", "तस्वीरें बंद करें")} onClick={() => gallery.current?.close()}><X size={22} /></button></div><div>{photos.map((src, index) => <ShopPhoto key={src} src={src} alt={name + " · " + (index + 1)} />)}</div></dialog>
      </>}
  </section>;
}

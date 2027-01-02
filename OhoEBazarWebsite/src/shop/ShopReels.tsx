import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, ArrowUp, ArrowDown, Clapperboard } from "lucide-react";
import { request, photo } from "./api";
import { productPath } from "../lib/store-routes";
import { useStoreI18n } from "../i18n/LanguageProvider";
import "./shop-reels.css";

type Reel = {
  _id: string; type: string; video: string; thumbnail?: string; title?: string;
  vendor?: { _id: string; name: string };
  product?: { _id: string; name: string; slug?: string } | null;
};

export function useShopReelsAvailable() {
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    const ac = new AbortController();
    const check = async () => {
      try {
        const config = await request<{ features?: { videoEnabledUser?: boolean } }>("/public/app-config", "", undefined, ac.signal);
        if (config.data[0]?.features?.videoEnabledUser !== true) { setAvailable(false); return; }
        const feed = await request<Reel>("/public/video-feeds?type=ecom&limit=1", "", undefined, ac.signal);
        setAvailable(feed.data.some(row => row.type === "ecom" && !!row.video));
      } catch { if (!ac.signal.aborted) setAvailable(false); }
    };
    void check(); window.addEventListener("focus", check);
    return () => { ac.abort(); window.removeEventListener("focus", check); };
  }, []);
  return available;
}

export default function ShopReels() {
  const { translate } = useStoreI18n();
  const [reels, setReels] = useState<Reel[]>([]);
  const [page, setPage] = useState(1);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const feedRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const [unavailable, setUnavailable] = useState<string[]>([]);
  useEffect(() => {
    const ac = new AbortController();
    const load = async () => {
      setBusy(true);
      setFailed(false);
      try {
        const config = await request<{ features?: { videoEnabledUser?: boolean } }>("/public/app-config", "", undefined, ac.signal);
        if (config.data[0]?.features?.videoEnabledUser !== true) {
          setReels([]); setMore(false); return;
        }
        const response = await request<Reel>(`/public/video-feeds?type=ecom&page=${page}&limit=6`, "", undefined, ac.signal);
        const shop = response.data.filter(row => row.type === "ecom" && row.video);
        setReels(previous => page === 1 ? shop : [...new Map([...previous, ...shop].map(row => [row._id, row])).values()]);
        setMore(page < (response.pagination?.pages ?? 1));
      } catch {
        if (!ac.signal.aborted) { setReels([]); setMore(false); setFailed(true); }
      } finally { if (!ac.signal.aborted) setBusy(false); }
    };
    void load();
    const refresh = () => { if (document.visibilityState === "visible") void load(); };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => { ac.abort(); window.removeEventListener("focus", refresh); document.removeEventListener("visibilitychange", refresh); };
  }, [page]);
  useEffect(() => {
    const root = feedRef.current;
    if (!root) return;
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        const video = entry.target.querySelector("video");
        if (!video) continue;
        if (entry.isIntersecting && entry.intersectionRatio >= .7) {
          setActive(Number((entry.target as HTMLElement).dataset.index));
          video.muted = true;
          void video.play().catch(() => {});
        } else video.pause();
      }
    }, { root, threshold: [.2, .7] });
    root.querySelectorAll(".shopReel").forEach(node => observer.observe(node));
    const pause = () => { if (document.hidden) root.querySelectorAll("video").forEach(video => video.pause()); };
    document.addEventListener("visibilitychange", pause);
    return () => { observer.disconnect(); document.removeEventListener("visibilitychange", pause); root.querySelectorAll("video").forEach(video => video.pause()); };
  }, [reels]);
  const move = (step: number) => feedRef.current?.children[Math.max(0, Math.min(reels.length - 1, active + step))]?.scrollIntoView({ behavior: "instant", block: "nearest" });
  if (!reels.length) return <section className="wrap page reelsEmpty"><h1>{translate("Shop reels", "शॉप रील्स")}</h1><p>{busy ? translate("Loading reels…", "रील्स लोड हो रही हैं…") : translate("No shop reels are available right now.", "अभी कोई शॉप रील उपलब्ध नहीं है।")}</p><a href="/shop">{translate("Continue shopping", "खरीदारी जारी रखें")}</a></section>;
  return <section className="shopReels reelsPage" aria-labelledby="shop-reels-title">
    <div className="shopReelsHeading"><div><p><Clapperboard size={16} aria-hidden="true" /> {translate("From your local shops", "आपकी स्थानीय दुकानों से")}</p><h2 id="shop-reels-title">{translate("Shop reels", "शॉप रील्स")}</h2></div>
      {more && <button type="button" className="textBtn" disabled={busy} onClick={() => setPage(p => p + 1)}>{translate(busy ? "Loading…" : "Show more", busy ? "लोड हो रहा है…" : "और देखें")}</button>}</div>
    {failed && <p role="status">{translate("Reels could not load. Please try again later.", "रील्स लोड नहीं हो सकीं। बाद में कोशिश करें।")}</p>}
    <div className="reelsViewer reels"><div className="shopReelsGrid reel" ref={feedRef} tabIndex={0} aria-label="Shop reels feed. Use up and down arrow keys to browse." onKeyDown={event => { if (event.target !== event.currentTarget) return; if (["ArrowDown", "ArrowUp"].includes(event.key)) { event.preventDefault(); move(event.key === "ArrowDown" ? 1 : -1); } }}>{reels.map((reel, index) => <article className="shopReel" data-index={index} key={reel._id}>
      <div className="shopReelMedia"><video controls playsInline loop muted preload="metadata" poster={photo(reel.thumbnail)} onError={() => setUnavailable(previous => [...new Set([...previous, reel._id])])} aria-label={reel.title || reel.product?.name || translate("Shop reel", "शॉप रील")} onPlay={event => {
        document.querySelectorAll<HTMLVideoElement>(".shopReel video").forEach(video => { if (video !== event.currentTarget) video.pause(); });
      }} src={photo(reel.video)}>{translate("Your browser cannot play this video.", "आपका ब्राउज़र यह वीडियो नहीं चला सकता।")}</video>
      {unavailable.includes(reel._id) && <div className="shopReelUnavailable" role="status">{translate("This video is currently unavailable. You can still visit the shop below.", "यह वीडियो अभी उपलब्ध नहीं है। नीचे दुकान देख सकते हैं।")}</div>}</div>
      <div className="shopReelInfo cap"><small>{reel.vendor?.name}</small><h3>{reel.title || reel.product?.name || translate("Discover this shop", "इस दुकान को देखें")}</h3>
        {(reel.product || reel.vendor) && <a href={reel.product ? productPath(reel.product) : `/shop?vendor=${encodeURIComponent(reel.vendor!._id)}#catalog`}>{translate(reel.product ? "View product" : "Visit shop", reel.product ? "उत्पाद देखें" : "दुकान देखें")}<ArrowUpRight size={16} aria-hidden="true" /></a>}</div>
    </article>)}</div><div className="reelsNavigation"><button aria-label="Previous reel" disabled={active === 0} onClick={() => move(-1)}><ArrowUp aria-hidden="true" /></button><span>{active + 1} / {reels.length}</span><button aria-label="Next reel" disabled={active === reels.length - 1} onClick={() => move(1)}><ArrowDown aria-hidden="true" /></button></div></div>
  </section>;
}

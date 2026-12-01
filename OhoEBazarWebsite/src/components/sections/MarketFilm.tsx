import { useEffect, useRef, useState } from "react";
import { Maximize, Pause, Play, ShoppingBag } from "lucide-react";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import "./marketFilm.css";

export function MarketFilm({ hindi = false, catalog = false }: { hindi?: boolean; catalog?: boolean }) {
  const section = useRef<HTMLElement>(null);
  const clip = useRef<HTMLVideoElement>(null);
  const [near, setNear] = useState(false);
  const [visible, setVisible] = useState(false);
  const [preference, setPreference] = useState<"play"|"pause"|null>(null);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const reduced = useReducedMotion();
  const link = catalog ? "#catalog" : "/shop#catalog";
  useEffect(() => {
    const el = section.current!;
    const preload = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) { setNear(true); preload.disconnect(); }
    }, {rootMargin:"180px"});
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), {threshold:0.15});
    preload.observe(el); observer.observe(el);
    return () => { preload.disconnect(); observer.disconnect(); };
  }, []);
  useEffect(() => {
    const video = clip.current;
    if (!video) return;
    const sync = () => {
      if (near && visible && document.visibilityState === "visible" && (preference === "play" || (!reduced && preference !== "pause"))) {
        void video.play().catch(()=>{});
      } else video.pause();
    };
    sync();
    document.addEventListener("visibilitychange",sync);
    return () => document.removeEventListener("visibilitychange",sync);
  }, [near,visible,preference,reduced]);
  useEffect(() => {
    if (!expanded) return;
    const key = (e:KeyboardEvent) => { if(e.key==="Escape") setExpanded(false); };
    document.addEventListener("keydown",key);
    return () => document.removeEventListener("keydown",key);
  }, [expanded]);
  function toggle() {
    const video=clip.current;
    if(!video)return;
    if(playing){ setPreference("pause"); video.pause(); }
    else { setNear(true); setPreference("play"); void video.play().catch(()=>{}); }
  }
  return <section ref={section} id="market-film" aria-label={hindi?"बाज़ार की फ़िल्म":"Marketplace film"} data-nav="dark" className={"marketCinema"+(catalog?" compact":"")+(expanded?" expanded":"")}>
    <video ref={clip} muted playsInline loop preload={near?"auto":"none"} src={near&&!failed?"/media/shop/market-film.webm":undefined} poster="/media/shop/market-film-poster.webp" onPlay={()=>setPlaying(true)} onPause={()=>setPlaying(false)} onError={()=>setFailed(true)} aria-hidden="true"/>
    <div className="cinemaText">
      <span>{hindi?"ओहो ई-बाज़ार · फ़िल्म":"OHO E-BAZAR · THE FILM"}</span>
      <h2>{hindi?"बाज़ार की":"The market"} <em>{hindi?"झलक।":"in motion."}</em></h2>
      <a href={link}><ShoppingBag size={17}/>{hindi?"खरीदारी करें":"Shop the collection"}</a>
    </div>
    {!failed&&<div className="cinemaControls">
      <button onClick={toggle} aria-label={playing?(hindi?"फ़िल्म रोकें":"Pause film"):(hindi?"फ़िल्म चलाएँ":"Play film")}>{playing?<Pause/>:<Play/>}</button>
      <button onClick={()=>{if(document.fullscreenElement){void document.exitFullscreen()}else if(section.current?.requestFullscreen){void section.current.requestFullscreen().catch(()=>setExpanded(v=>!v))}else setExpanded(v=>!v)}} aria-label={hindi?"फ़ुल स्क्रीन":"Toggle fullscreen"}><Maximize/></button>
    </div>}
  </section>;
}


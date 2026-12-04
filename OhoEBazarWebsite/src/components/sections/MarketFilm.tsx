import { useEffect, useRef, useState } from "react";
import { ArrowDownRight } from "lucide-react";
import "./marketFilm.css";

export function MarketFilm({ hindi = false, catalog = false }: { hindi?: boolean; catalog?: boolean }) {
  const clip = useRef<HTMLVideoElement>(null);
  const [failed, setFailed] = useState(false);
  const label = hindi ? "बाज़ार की फ़िल्म" : "Marketplace film";

  useEffect(() => {
    const video = clip.current;
    if (!video) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting && !document.fullscreenElement) video.pause();
    });
    const pauseWhenHidden = () => {
      if (document.hidden) video.pause();
    };
    observer.observe(video);
    document.addEventListener("visibilitychange", pauseWhenHidden);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", pauseWhenHidden);
    };
  }, []);

  return (
    <section id="market-film" aria-labelledby="market-film-title" data-nav="dark" className="marketCinema">
      <div className="frame cinemaLayout">
        <div className="cinemaText">
          <h2 id="market-film-title" lang={hindi ? "hi" : "en"}>
            {hindi ? "बाज़ार की" : "The market"} <em>{hindi ? "झलक" : "in motion"}</em>
          </h2>
          <a href={catalog ? "#catalog" : "/shop#catalog"}>
            {hindi ? "खरीदारी करें" : "Shop the collection"}
            <ArrowDownRight size={18} aria-hidden="true" />
          </a>
        </div>
        <figure className="cinemaPlayer">
          <video
            ref={clip}
            aria-label={label}
            controls={!failed}
            playsInline
            muted
            preload="none"
            src="/media/shop/market-film.webm"
            poster="/media/shop/market-film-poster.webp"
            onError={() => setFailed(true)}
          />
          {failed && (
            <figcaption className="cinemaError">
              {hindi ? "फ़िल्म अभी उपलब्ध नहीं है।" : "The film is currently unavailable."}
            </figcaption>
          )}
        </figure>
      </div>
    </section>
  );
}

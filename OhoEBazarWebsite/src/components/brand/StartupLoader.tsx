import { useEffect, useRef, useState } from "react";

/** User-supplied animation with an accessible still fallback. */
export default function StartupLoader({ onPlaybackReady, onPlaybackComplete, onFallback }: { onPlaybackReady?: () => void; onPlaybackComplete?: () => void; onFallback?: () => void } = {}) {
  const video = useRef<HTMLVideoElement>(null);
  const [animate, setAnimate] = useState(false), [playing, setPlaying] = useState(false);
  useEffect(() => {
    const preference = matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => { setAnimate(!preference.matches); if (preference.matches) { video.current?.pause(); setPlaying(false); onFallback?.(); } };
    update(); preference.addEventListener("change", update);
    return () => preference.removeEventListener("change", update);
  }, [onFallback]);
  return <div className="ohoSplash ohoLoading" role="status" aria-label="Loading OHO E-Bazar" aria-busy="true">
    <div className="ohoLoaderCore">
      <div className="ohoLoaderAnimation" data-playing={playing}>
        <img src="/oho-logo.png" alt="OHO E-Bazar" width="393" height="147" decoding="async" />
        {animate && <video ref={video} autoPlay muted playsInline preload="auto" aria-hidden="true" tabIndex={-1} width="1920" height="1080" onLoadedMetadata={(event) => { event.currentTarget.playbackRate = 1.5; }} onPlaying={() => { setPlaying(true); onPlaybackReady?.(); }} onEnded={onPlaybackComplete} onError={() => { setPlaying(false); onFallback?.(); }}>
          <source src="/media/brand/oho-logo-animation.webm" type="video/webm" />
          <source src="/media/brand/oho-logo-animation.mp4" type="video/mp4" />
        </video>}
      </div>
      <p className="ohoLoaderTitle" lang="en">Your bazaar is on its way<span lang="hi">आपका बाज़ार बस खुलने वाला है</span></p>
      <div className="ohoLoaderTrack" aria-hidden="true"><span /></div>
      <p className="ohoLoaderNote" lang="en">A little closer to your favourites.</p>
    </div>
    <span className="ohoLoaderSignature" aria-hidden="true">LOCAL FINDS. EVERYDAY JOY.</span>
  </div>;
}

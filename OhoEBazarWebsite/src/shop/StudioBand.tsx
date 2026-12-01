import { useRef } from "react";
import {
  useInView,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
} from "motion/react";
import { Disc3, Play } from "lucide-react";
export default function StudioBand({ openFilm }: { openFilm: () => void }) {
  const section = useRef<HTMLElement>(null),
    clip = useRef<HTMLVideoElement>(null);
  const visible = useInView(section, { margin: "150px 0px", once: true }),
    reduced = useReducedMotion();
  const { scrollYProgress } = useScroll({
    target: section,
    offset: ["start end", "end start"],
  });
  function seek(progress: number) {
    const video = clip.current;
    if (video && Number.isFinite(video.duration) && !video.seeking) {
      video.currentTime = Math.max(
        0,
        Math.min(video.duration - 0.04, progress * video.duration),
      );
    }
  }
  useMotionValueEvent(scrollYProgress, "change", seek);
  return (
    <section className="filmBand" ref={section}>
      <div>
        <span className="kicker">
          <Disc3 size={16} /> OHO STUDIO
        </span>
        <h2>Sound in motion.</h2>
        <button className="lightBtn" onClick={openFilm}>
          <Play size={16} fill="currentColor" />
          Play studio film
        </button>
      </div>
      {visible && !reduced ? (
        <video
          className="scrollFilm"
          ref={clip}
          src="/media/shop/studio-loop.webm"
          poster="/media/shop/studio-poster.webp"
          playsInline
          muted
          preload="auto"
          aria-hidden="true"
          onLoadedMetadata={() => seek(scrollYProgress.get())}
        />
      ) : (
        <img
          loading="lazy"
          src="/media/shop/studio-poster.webp"
          alt="Headphones in the sound studio"
        />
      )}
    </section>
  );
}

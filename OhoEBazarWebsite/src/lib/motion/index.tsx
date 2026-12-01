/**
 * Shared scroll-animation primitives. Every GSAP tween and ScrollTrigger is created inside
 * `useGsap` (a gsap.context) and reverted on unmount. With prefers-reduced-motion they render static.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { gsap, ScrollTrigger, useGsap } from "@/lib/gsap";
import "./motion.css";

export { SplitTextReveal as SplitText } from "@/components/motion/SplitTextReveal";
export { MagneticButton as Magnetic } from "@/components/motion/MagneticButton";
export { HorizontalGallery } from "@/components/motion/HorizontalGallery";
export { SmoothScroll, useSmoothScroll } from "@/components/layout/SmoothScroll";

type Common = { children: ReactNode; className?: string; as?: "div" | "section" | "article" | "ul" };

/**
 * `cards`: direct children fade up (y 40 → 0, stagger 0.08s) when the group reaches 85% of the viewport.
 * `image`: clip-path inset 100% → 0 plus scale 1.15 → 1, scrubbed while the element scrolls in.
 */
export function Reveal({ children, className, as: Tag = "div", variant = "cards" }: Common & { variant?: "cards" | "image" }) {
  const ref = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  useGsap(
    () => {
      const el = ref.current;
      if (!el || reduced) return;
      if (variant === "image") {
        const media = el.querySelector("img, video, canvas") ?? el;
        gsap.fromTo(el, { clipPath: "inset(100% 0% 0% 0%)" }, {
          clipPath: "inset(0% 0% 0% 0%)", ease: "none",
          scrollTrigger: { trigger: el, start: "top 95%", end: "top 45%", scrub: 0.6 },
        });
        gsap.fromTo(media, { scale: 1.15 }, {
          scale: 1, ease: "none",
          scrollTrigger: { trigger: el, start: "top 95%", end: "bottom 30%", scrub: 0.6 },
        });
        return;
      }
      gsap.from(el.children, {
        y: 40, opacity: 0, duration: 0.7, stagger: 0.08, ease: "expo.out",
        scrollTrigger: { trigger: el, start: "top 85%", once: true },
      });
    },
    [reduced, variant],
  );
  const T = Tag as "div";
  return <T ref={ref} className={className}>{children}</T>;
}

/** Moves its content at `speed` × scroll (0.2–0.5 for background layers). */
export function Parallax({ children, className, as: Tag = "div", speed = 0.3 }: Common & { speed?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  useGsap(
    () => {
      if (!ref.current || reduced) return;
      gsap.fromTo(ref.current, { yPercent: -speed * 50 }, {
        yPercent: speed * 50, ease: "none",
        scrollTrigger: { trigger: ref.current, start: "top bottom", end: "bottom top", scrub: true },
      });
    },
    [reduced, speed],
  );
  const T = Tag as "div";
  return <T ref={ref} className={className}>{children}</T>;
}

/** Pins the section for `length` of scroll (CSS length relative to the viewport, e.g. "+=150%"). */
export function PinSection({ children, className, as: Tag = "section", length = "+=100%" }: Common & { length?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  useGsap(
    () => {
      if (!ref.current || reduced) return;
      ScrollTrigger.create({ trigger: ref.current, start: "top top", end: length, pin: true, anticipatePin: 1 });
    },
    [reduced, length],
  );
  const T = Tag as "div";
  return <T ref={ref} className={className}>{children}</T>;
}

/** Page scroll progress, 0 → 1. */
export function useScrollProgress() {
  const [progress, setProgress] = useState(0);
  useEffect(() => {
    const st = ScrollTrigger.create({ start: 0, end: "max", onUpdate: (self) => setProgress(self.progress) });
    return () => st.kill();
  }, []);
  return progress;
}

/** Thin marigold bar at the top of the page. Uses transform only. */
export function ScrollProgressBar() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const st = ScrollTrigger.create({
      start: 0,
      end: "max",
      onUpdate: (self) => ref.current?.style.setProperty("transform", `scaleX(${self.progress})`),
    });
    return () => st.kill();
  }, []);
  return <div ref={ref} aria-hidden className="motion-progress" />;
}

/** Counts from 0 to `value` once it is visible. */
export function Counter({ value, suffix = "", className }: { value: number; suffix?: string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const reduced = useReducedMotion();
  const format = (n: number) => Math.round(n).toLocaleString("en-IN") + suffix;
  useGsap(
    () => {
      const el = ref.current;
      if (!el || reduced) return;
      const state = { n: 0 };
      el.textContent = format(0);
      gsap.to(state, {
        n: value, duration: 1.6, ease: "expo.out",
        scrollTrigger: { trigger: el, start: "top 90%", once: true },
        onUpdate: () => { el.textContent = format(state.n); },
      });
    },
    [reduced, value, suffix],
  );
  return <span ref={ref} className={className}>{format(value)}</span>;
}

/**
 * Endless strip. Base speed `speed` px/s; scroll velocity speeds it up, and scrolling up reverses it.
 * Items are rendered twice so the loop is seamless.
 */
export function Marquee({ items, speed = 40, className }: { items: ReactNode[]; speed?: number; className?: string }) {
  const track = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  useEffect(() => {
    const el = track.current;
    if (!el || reduced) return;
    let x = 0, dir = 1, boost = 0;
    const st = ScrollTrigger.create({
      onUpdate: (self) => {
        dir = self.direction;
        boost = Math.min(Math.abs(self.getVelocity()) / 8, 600);
      },
    });
    const tick = (_t: number, dt: number) => {
      const half = el.scrollWidth / 2;
      if (!half) return;
      x -= dir * (speed + boost) * (dt / 1000);
      boost *= 0.92;
      x = ((x % half) - half) % half;
      el.style.transform = `translate3d(${x}px,0,0)`;
    };
    gsap.ticker.add(tick);
    return () => { gsap.ticker.remove(tick); st.kill(); };
  }, [reduced, speed]);
  return (
    <div className={"motion-marquee " + (className ?? "")}>
      <div ref={track} className="motion-marquee-track">
        {items}
        <span aria-hidden inert className="motion-marquee-copy">{items}</span>
      </div>
    </div>
  );
}

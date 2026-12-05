import {
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import "@/index.css";
import "./home.css";
import { HeroSection } from "@/components/hero/HeroSection";
import { BrandStory } from "@/components/sections/BrandStory";
import { MarketFilm } from "@/components/sections/MarketFilm";
import { useLandingData } from "@/hooks/useLandingData";
import { useI18n } from "@/i18n/LanguageProvider";
import { ScrollTrigger } from "@/lib/gsap";
import { Marquee, ScrollProgressBar, SmoothScroll } from "@/lib/motion";
import Shop from "@/shop/Shop";

// Chapters below the catalog load after the first screen so their code does not block the initial render.
const ArtisanBridge = lazy(() =>
  import("@/components/sections/ArtisanBridge").then((m) => ({
    default: m.ArtisanBridge,
  })),
);
const PeopleSection = lazy(() =>
  import("@/components/sections/PeopleSection").then((m) => ({
    default: m.PeopleSection,
  })),
);
const PromoSection = lazy(() =>
  import("@/components/sections/PromoSection").then((m) => ({
    default: m.PromoSection,
  })),
);
const ValueSection = lazy(() =>
  import("@/components/sections/ValueSection").then((m) => ({
    default: m.ValueSection,
  })),
);
const FinalCta = lazy(() =>
  import("@/components/sections/FinalCta").then((m) => ({
    default: m.FinalCta,
  })),
);
const CommunitySections = lazy(() =>
  import("@/components/sections/CommunitySections").then((m) => ({
    default: m.CommunitySections,
  })),
);

function ChaptersReady({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      ScrollTrigger.refresh();
      let targetId = window.location.hash.slice(1);
      try {
        targetId = decodeURIComponent(targetId);
      } catch {
        return;
      }
      const target = document.getElementById(targetId);
      if (target && ref.current?.contains(target)) target.scrollIntoView();
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  return <div ref={ref}>{children}</div>;
}

function DeferredChapters({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(() => Boolean(window.location.hash));
  useEffect(() => {
    const node = ref.current;
    if (!node || visible) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) setVisible(true);
      },
      { rootMargin: "800px" },
    );
    observer.observe(node);
    const openAnchor = () => setVisible(true);
    window.addEventListener("hashchange", openAnchor);
    return () => {
      observer.disconnect();
      window.removeEventListener("hashchange", openAnchor);
    };
  }, [visible]);
  return (
    <div ref={ref} style={{ minHeight: visible ? undefined : "100svh" }}>
      {visible && (
        <Suspense fallback={<div style={{ minHeight: "100svh" }} />}>
          <ChaptersReady>{children}</ChaptersReady>
        </Suspense>
      )}
    </div>
  );
}

function Story() {
  const data = useLandingData();
  const { lang, t } = useI18n();
  const ready = data.status === "ready";

  useEffect(() => {
    document.title = t.meta.title;
  }, [t.meta.title]);

  // Pinned chapters are measured from the top; re-measure after data arrives or the script changes height.
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      ScrollTrigger.sort();
      ScrollTrigger.refresh();
    });
    return () => cancelAnimationFrame(id);
  }, [lang, ready]);

  const intro = (
    <div lang={lang}>
      <HeroSection />
      <BrandStory />
      <MarketFilm hindi={lang === "hi"} catalog />
      {data.ecomCategories.length > 0 && (
        <Marquee
          className="homeMarquee"
          items={data.ecomCategories.map((c) => (
            <a key={c._id} href="#departments" className="homeMarquee-item">
              {c.name}
            </a>
          ))}
        />
      )}
    </div>
  );
  const outro = ready && (
    <div lang={lang} className="homeAfterDark">
      <DeferredChapters>
        <ArtisanBridge />
        <PeopleSection vendors={data.vendors} />
        <PromoSection
          hotDeals={data.hotDeals}
          fashionId={
            data.ecomCategories.find((category) => category.name === "Fashion")
              ?._id
          }
        />
        <ValueSection />
        <CommunitySections />
        <FinalCta />
      </DeferredChapters>
    </div>
  );

  return (
    <div lang={lang}>
      <ScrollProgressBar />
      <Shop intro={intro} outro={outro} />
      <div aria-hidden className="grain-overlay" />
    </div>
  );
}

/** The cinematic brand story shares the storefront language and shopping flow. */
export default function Home() {
  return (
    <SmoothScroll>
      <Story />
    </SmoothScroll>
  );
}

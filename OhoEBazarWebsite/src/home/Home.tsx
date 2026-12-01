import { lazy, Suspense, useEffect } from "react";
import "@/index.css";
import "./home.css";
import { HeroSection } from "@/components/hero/HeroSection";
import { PageTransition } from "@/components/layout/PageTransition";
import { BrandStory } from "@/components/sections/BrandStory";
import { MarketFilm } from "@/components/sections/MarketFilm";
import { useLandingData } from "@/hooks/useLandingData";
import { LanguageProvider, useI18n } from "@/i18n/LanguageProvider";
import { ScrollTrigger } from "@/lib/gsap";
import { Marquee, ScrollProgressBar, SmoothScroll } from "@/lib/motion";
import Shop from "@/shop/Shop";

// Chapters below the catalog load after the first screen so their code does not block the initial render.
const ArtisanBridge = lazy(() => import("@/components/sections/ArtisanBridge").then((m) => ({ default: m.ArtisanBridge })));
const PeopleSection = lazy(() => import("@/components/sections/PeopleSection").then((m) => ({ default: m.PeopleSection })));
const PromoSection = lazy(() => import("@/components/sections/PromoSection").then((m) => ({ default: m.PromoSection })));
const ValueSection = lazy(() => import("@/components/sections/ValueSection").then((m) => ({ default: m.ValueSection })));
const FinalCta = lazy(() => import("@/components/sections/FinalCta").then((m) => ({ default: m.FinalCta })));

function Story() {
  const data = useLandingData();
  const { lang } = useI18n();
  const ready = data.status === "ready";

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
      <MarketFilm hindi={lang === "hi"} />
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
      <Suspense fallback={null}>
      <ArtisanBridge />
      <PeopleSection vendors={data.vendors} />
      <PromoSection hotDeals={data.hotDeals} />
      <ValueSection />
      <FinalCta />
      </Suspense>
    </div>
  );

  return (
    <div lang="en">
      <ScrollProgressBar />
      <Shop intro={intro} outro={outro} />
      <div aria-hidden className="grain-overlay" />
    </div>
  );
}

/** "/" — the brand story merged with the storefront: one header, one bag, one checkout. */
export default function Home() {
  return (
    <LanguageProvider>
      <SmoothScroll>
        <PageTransition>
          <Story />
        </PageTransition>
      </SmoothScroll>
    </LanguageProvider>
  );
}

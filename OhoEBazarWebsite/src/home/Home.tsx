import { useEffect } from "react";
import "@/index.css";
import "./home.css";
import { HeroSection } from "@/components/hero/HeroSection";
import { PageTransition } from "@/components/layout/PageTransition";
import { ArtisanBridge } from "@/components/sections/ArtisanBridge";
import { BrandStory } from "@/components/sections/BrandStory";
import { FinalCta } from "@/components/sections/FinalCta";
import { MarketFilm } from "@/components/sections/MarketFilm";
import { PeopleSection } from "@/components/sections/PeopleSection";
import { PromoSection } from "@/components/sections/PromoSection";
import { ValueSection } from "@/components/sections/ValueSection";
import { useLandingData } from "@/hooks/useLandingData";
import { LanguageProvider, useI18n } from "@/i18n/LanguageProvider";
import { ScrollTrigger } from "@/lib/gsap";
import { Marquee, ScrollProgressBar, SmoothScroll } from "@/lib/motion";
import Shop from "@/shop/Shop";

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
      <ArtisanBridge />
      <PeopleSection vendors={data.vendors} />
      <PromoSection hotDeals={data.hotDeals} />
      <ValueSection />
      <FinalCta />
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

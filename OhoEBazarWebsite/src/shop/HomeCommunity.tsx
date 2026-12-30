import { useEffect, useRef } from "react";
import {
  ArrowDownToLine,
  ArrowRight,
  Heart,
  UserRound,
  ShoppingBag,
  Smartphone,
} from "lucide-react";
import { Cutout } from "../components/media/Photo";
import { useStoreI18n } from "../i18n/LanguageProvider";
import "./homeCommunity.css";

// Existing Android destination used by the brand site's CommunitySections.
const PLAY_STORE =
  "https://play.google.com/store/apps/details?id=com.ohoebazar.user";

export default function HomeCommunity() {
  const { translate, lang } = useStoreI18n();
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let frame = 0;
    function restoreSectionAnchor() {
      cancelAnimationFrame(frame);
      const id = location.hash.slice(1);
      if (id !== "download-app" && id !== "refer-with-oho") return;
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => {
          root.current?.querySelector<HTMLElement>(`#${id}`)?.scrollIntoView({
            behavior: "instant",
            block: "start",
          });
        });
      });
    }
    restoreSectionAnchor();
    window.addEventListener("hashchange", restoreSectionAnchor);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("hashchange", restoreSectionAnchor);
    };
  }, []);

  useEffect(() => {
    const sections = root.current?.querySelectorAll<HTMLElement>(
      "[data-community-panel]",
    );
    if (!sections || !window.IntersectionObserver) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const section = entry.target as HTMLElement;
          section.dataset.active = String(entry.isIntersecting);
          if (entry.isIntersecting) section.dataset.entered = "true";
        }
      },
      { threshold: 0.12 },
    );
    sections.forEach((section) => observer.observe(section));
    return () => observer.disconnect();
  }, []);

  return (
    <div className="homeCommunity" ref={root} lang={lang}>


      <section
        className="hcApp"
        id="download-app"
        data-community-panel
        aria-labelledby="hc-app-title"
      >
        <div className="hcInner">
          <div className="hcPhoneArt">
            <div className="hcPhoneHalo" aria-hidden="true" />
            <div className="hcPhone" aria-hidden="true">
              <div className="hcPhoneCamera" />
              <div className="hcPhoneScreen">
                <div className="hcPhoneBrand">
                  <img
                    src="/oho-logo.png"
                    alt=""
                    width="94"
                    height="44"
                    loading="lazy"
                  />
                  <ShoppingBag size={19} />
                </div>
                <span>{translate("Your next good find", "आपकी अगली पसंद")}</span>
                <strong>
                  {translate("A little special.", "थोड़ा खास।")}
                  <br />
                  {translate("Every day.", "हर दिन।")}
                </strong>
                <div className="hcPhoneProducts">
                  <div>
                    <Cutout name="watch" alt="" sizes="110px" />
                    <span>{translate("Style", "स्टाइल")}</span>
                  </div>
                  <div>
                    <Cutout name="perfume" alt="" sizes="100px" />
                    <span>{translate("Everyday finds", "रोज़ की पसंद")}</span>
                  </div>
                </div>
                <div className="hcPhoneBrowse">
                  {translate("Find your favourites", "अपनी पसंद खोजें")}
                  <ArrowRight size={16} />
                </div>
                <div className="hcPhoneNav">
                  <ShoppingBag size={17} />
                  <Heart size={17} />
                  <UserRound size={17} />
                </div>
              </div>
            </div>
            <span className="hcPreviewCaption">
              {translate("Illustrative app preview", "ऐप का सांकेतिक दृश्य")}
            </span>
          </div>
          <div className="hcCopy">
            <span className="hcEyebrow">
              <Smartphone size={16} aria-hidden="true" />
              {translate("Your bazaar, in your pocket", "ओहो, अब आपकी जेब में")}
            </span>
            <h2 id="hc-app-title">
              {translate("Your next favourite.", "आपकी अगली पसंद।")}
              <br />
              <em>{translate("Always within reach.", "अब आपके फ़ोन पर।")}</em>
            </h2>
            <p>
              {translate(
                "Bring your everyday discoveries along. Download OHO E-Bazar for Android and explore your favourite products from your phone.",
                "अपनी रोज़ की पसंद साथ रखें। Android के लिए ओहो ई-बाज़ार ऐप डाउनलोड करें और अपने फ़ोन से पसंदीदा उत्पाद खोजें।",
              )}
            </p>
            <div className="hcAppActions">
              <a
                className="hcDownload"
                href={PLAY_STORE}
                target="_blank"
                rel="noopener noreferrer"
              >
                <ArrowDownToLine size={25} aria-hidden="true" />
                <span>
                  <small>{translate("GET IT ON", "डाउनलोड करें")}</small>
                  <strong>Google Play</strong>
                </span>
                <ArrowRight size={18} aria-hidden="true" />
                <span className="hcScreenReader">
                  {translate(
                    "OHO E-Bazar, opens a new tab",
                    "ओहो ई-बाज़ार, नई टैब में खुलेगा",
                  )}
                </span>
              </a>
              <a className="hcShopLink" href="/shop">
                {translate("Shop on the web", "वेबसाइट पर खरीदारी करें")}
                <ArrowRight size={16} aria-hidden="true" />
              </a>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

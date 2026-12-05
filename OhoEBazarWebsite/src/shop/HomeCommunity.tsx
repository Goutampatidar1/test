import { useEffect, useRef } from "react";
import {
  ArrowDownToLine,
  ArrowRight,
  Gift,
  Heart,
  Link2,
  ShoppingBag,
  Smartphone,
  UserRound,
  Wallet,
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
        className="hcReferral"
        id="refer-with-oho"
        data-community-panel
        aria-labelledby="hc-referral-title"
      >
        <div className="hcInner">
          <div className="hcCopy">
            <span className="hcEyebrow">
              <Heart size={16} aria-hidden="true" />
              {translate("Better together", "अपनों के साथ, ओहो के साथ")}
            </span>
            <h2 id="hc-referral-title">
              {translate("Good finds deserve", "अच्छी पसंद,")}
              <br />
              <em>{translate("good company.", "अपनों के संग।")}</em>
            </h2>
            <p>
              {translate(
                "Invite your people to OHO. Keep your referral links, their progress and your wallet rewards together in one place.",
                "अपनों को ओहो पर आमंत्रित करें। अपने रेफ़रल लिंक, उनकी प्रगति और वॉलेट रिवॉर्ड की जानकारी एक ही जगह पाएँ।",
              )}
            </p>
            <a className="hcPrimary" href="/refer-and-earn">
              {translate("Refer & Earn", "रेफ़र करें और कमाएँ")}
              <ArrowRight size={18} aria-hidden="true" />
            </a>
            <p className="hcTerms">
              {translate(
                "Explore the current programme rules and eligibility.",
                "कार्यक्रम की मौजूदा शर्तें और पात्रता देखें।",
              )}
            </p>
          </div>
          <div className="hcInvitation" aria-hidden="true">
            <div className="hcOrbit" />
            <div className="hcInviteCard">
              <div className="hcInviteTop">
                <Gift size={29} />
                <img
                  src="/oho-logo.png"
                  alt=""
                  width="98"
                  height="46"
                  loading="lazy"
                />
              </div>
              <span>
                {translate("Your personal invitation", "आपका निजी निमंत्रण")}
              </span>
              <strong>
                {translate("Pass a good thing on.", "खुशियाँ आगे बढ़ाएँ।")}
              </strong>
              <div className="hcInviteLink">
                <Link2 size={17} />
                <span>{translate("Your referral link", "आपका रेफ़रल लिंक")}</span>
                <ArrowRight size={16} />
              </div>
            </div>
            <div className="hcFriend">
              <UserRound size={20} />
              <span>{translate("A friend joins", "एक दोस्त जुड़ता है")}</span>
            </div>
            <div className="hcWallet">
              <Wallet size={23} />
              <span>
                {translate("Follow your rewards", "रिवॉर्ड पर नज़र रखें")}
              </span>
            </div>
          </div>
        </div>
      </section>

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

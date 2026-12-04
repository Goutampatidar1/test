import { useRef } from "react";
import {
  ArrowDownToLine,
  ArrowRight,
  Check,
  Gift,
  Heart,
  Home,
  LayoutGrid,
  Link2,
  Send,
  ShoppingBag,
  Smartphone,
  UserRound,
  Wallet,
} from "lucide-react";
import { Cutout } from "@/components/media/Photo";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useI18n } from "@/i18n/LanguageProvider";
import { gsap, useGsap } from "@/lib/gsap";
import "./CommunitySections.css";

const PLAY_STORE =
  "https://play.google.com/store/apps/details?id=com.ohoebazar.user";

export function CommunitySections() {
  const { lang } = useI18n();
  const hindi = lang === "hi";
  const reduced = useReducedMotion();
  const scope = useRef<HTMLDivElement>(null);

  useGsap(
    () => {
      const element = scope.current;
      if (!element || reduced) return;
      const sections = element.querySelectorAll<HTMLElement>(
        "[data-community-section]",
      );
      sections.forEach((section) => {
        gsap.from(section.querySelectorAll("[data-community-reveal]"), {
          y: 24,
          autoAlpha: 0,
          duration: 0.7,
          stagger: 0.09,
          ease: "power2.out",
          scrollTrigger: { trigger: section, start: "top 85%", once: true },
        });
        gsap.fromTo(
          section.querySelector("[data-community-parallax]"),
          { y: 20 },
          {
            y: -16,
            ease: "none",
            scrollTrigger: {
              trigger: section,
              start: "top bottom",
              end: "bottom top",
              scrub: 0.8,
            },
          },
        );
      });
    },
    [reduced, lang],
    scope,
  );

  return (
    <div className="ohoCommunity" ref={scope} lang={lang}>
      <section
        className="ohoCommunityReferral"
        id="refer-with-oho"
        data-community-section
        data-nav="light"
        aria-labelledby="community-referral-title"
      >
        <div className="ohoCommunityInner">
          <div className="ohoCommunityCopy">
            <span className="ohoCommunityEyebrow" data-community-reveal>
              <Heart size={16} aria-hidden="true" />
              {hindi ? "अपनों के साथ, ओहो के साथ" : "A little OHO goes a long way"}
            </span>
            <h2 id="community-referral-title" data-community-reveal>
              {hindi ? (
                <>
                  अच्छी खोजें।
                  <br />
                  <em>अपनों के साथ।</em>
                </>
              ) : (
                <>
                  Good finds.
                  <br />
                  <em>Better together.</em>
                </>
              )}
            </h2>
            <p data-community-reveal>
              {hindi
                ? "अपना निमंत्रण दोस्तों तक पहुँचाएँ। रेफ़रल, उनकी प्रगति और वॉलेट रिवॉर्ड की जानकारी एक ही जगह पाएँ।"
                : "Found something worth sharing? Invite your friends to OHO and keep your referrals, their progress and wallet rewards in one place."}
            </p>
            <div className="ohoCommunityActions" data-community-reveal>
              <a className="ohoCommunityPrimary" href="/refer-and-earn">
                {hindi ? "रेफ़र करें और कमाएँ" : "Refer & Earn"}
                <ArrowRight size={18} aria-hidden="true" />
              </a>
              <span className="ohoCommunityNote">
                {hindi
                  ? "कार्यक्रम की मौजूदा शर्तें और पात्रता देखें।"
                  : "See current programme rules and eligibility."}
              </span>
            </div>
          </div>
          <div
            className="ohoInvitationArt"
            data-community-reveal
            aria-hidden="true"
          >
            <div className="ohoInvitationOrbit" />
            <div data-community-parallax className="ohoInvitationCards">
              <div className="ohoInviteMain">
                <div className="ohoInviteMainTop">
                  <span className="ohoInviteIcon">
                    <Gift size={23} />
                  </span>
                  <img
                    src="/oho-logo.png"
                    alt=""
                    width="81"
                    height="39"
                    loading="lazy"
                  />
                </div>
                <span>
                  {hindi ? "आपका निजी निमंत्रण" : "Your personal invitation"}
                </span>
                <strong>
                  {hindi ? "खुशियाँ आगे बढ़ाएँ।" : "Pass a good thing on."}
                </strong>
                <div className="ohoInviteLink">
                  <Link2 size={15} />
                  <span>{hindi ? "आपका रेफ़रल लिंक" : "Your referral link"}</span>
                  <Send size={15} />
                </div>
              </div>
              <div className="ohoInviteConnection ohoInviteConnectionFriend" />
              <div className="ohoInviteConnection ohoInviteConnectionWallet" />
              <div className="ohoInviteFriend">
                <span className="ohoInviteAvatar">
                  <UserRound size={20} />
                </span>
                <div>
                  <strong>{hindi ? "एक दोस्त जुड़ता है" : "A friend joins"}</strong>
                  <span>{hindi ? "एक नई शुरुआत" : "A new connection"}</span>
                </div>
                <Check size={15} />
              </div>
              <div className="ohoInviteWallet">
                <span className="ohoInviteWalletIcon">
                  <Wallet size={22} />
                </span>
                <div>
                  <strong>
                    {hindi ? "रिवॉर्ड पर नज़र रखें" : "Follow your rewards"}
                  </strong>
                  <span>{hindi ? "अपने ओहो वॉलेट में" : "In your OHO wallet"}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
      <section
        className="ohoCommunityApp"
        id="get-oho-app"
        data-community-section
        data-nav="dark"
        aria-labelledby="community-app-title"
      >
        <div className="ohoCommunityInner">
          <div className="ohoAppArt" data-community-reveal>
            <div className="ohoAppHalo" aria-hidden="true" />
            <div
              className="ohoPhoneParallax"
              data-community-parallax
              aria-hidden="true"
            >
              <div className="ohoAppPhone">
                <div className="ohoPhoneCamera" />
                <div className="ohoPhoneScreen">
                  <div className="ohoPhoneBrand">
                    <img
                      src="/oho-logo.png"
                      alt=""
                      width="75"
                      height="34"
                      loading="lazy"
                    />
                    <ShoppingBag size={17} />
                  </div>
                  <span className="ohoPhoneGreeting">
                    {hindi ? "आपकी अगली पसंद" : "Your next good find"}
                  </span>
                  <strong className="ohoPhoneTitle">
                    {hindi
                      ? "थोड़ा खास।\nहर दिन।"
                      : "A little special.\nEvery day."}
                  </strong>
                  <div className="ohoPhoneProducts">
                    <div>
                      <Cutout name="watch" alt="" sizes="100px" />
                      <span>{hindi ? "स्टाइल" : "Style"}</span>
                    </div>
                    <div>
                      <Cutout name="perfume" alt="" sizes="90px" />
                      <span>{hindi ? "ज़रूरी पसंद" : "Everyday finds"}</span>
                    </div>
                  </div>
                  <div className="ohoPhoneBrowse">
                    {hindi ? "अपनी पसंद खोजें" : "Find your favourites"}
                    <ArrowRight size={15} />
                  </div>
                  <div className="ohoPhoneTabs">
                    <Home size={17} />
                    <LayoutGrid size={17} />
                    <Heart size={17} />
                    <UserRound size={17} />
                  </div>
                </div>
              </div>
            </div>
            <span className="ohoAppPreviewLabel">
              {hindi ? "ऐप का सांकेतिक दृश्य" : "Illustrative app preview"}
            </span>
          </div>
          <div className="ohoCommunityCopy">
            <span className="ohoCommunityEyebrow" data-community-reveal>
              <Smartphone size={16} aria-hidden="true" />
              {hindi ? "ओहो, अब आपकी जेब में" : "Your bazaar, in your pocket"}
            </span>
            <h2 id="community-app-title" data-community-reveal>
              {hindi ? (
                <>
                  आपकी दुनिया।
                  <br />
                  <em>आपका ओहो ऐप।</em>
                </>
              ) : (
                <>
                  Take the finds.
                  <br />
                  <em>Keep them close.</em>
                </>
              )}
            </h2>
            <p data-community-reveal>
              {hindi
                ? "ओहो ई-बाज़ार के साथ अपनी अगली पसंद खोजें। Android ऐप डाउनलोड करें और अपने फ़ोन से खरीदारी की शुरुआत करें।"
                : "A good find is always worth keeping close. Download OHO E-Bazar for Android and start exploring from your phone."}
            </p>
            <div className="ohoCommunityActions" data-community-reveal>
              <a
                href={PLAY_STORE}
                target="_blank"
                rel="noopener noreferrer"
                className="ohoPlayStoreLink"
              >
                <ArrowDownToLine size={25} aria-hidden="true" />
                <span>
                  <small>{hindi ? "डाउनलोड करें" : "GET IT ON"}</small>
                  <strong>Google Play</strong>
                </span>
                <span className="sr-only">
                  {hindi ? "ओहो ई-बाज़ार, नई टैब में खुलेगा" : "OHO E-Bazar, opens a new tab"}
                </span>
                <ArrowRight size={18} aria-hidden="true" />
              </a>
              <a className="ohoCommunityShopLink" href="/shop">
                {hindi ? "वेबसाइट पर खरीदारी करें" : "Keep shopping on the web"}
                <ArrowRight size={16} aria-hidden="true" />
              </a>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

import { useEffect, useState } from "react";
import { useStoreI18n } from "../../../i18n/LanguageProvider";
import { request } from "../../api";
import type { FooterProps } from "../contracts";
import type { AppConfig } from "../../../lib/types";
import Icon from "../Icon";
import { API_BASE, VENDOR_PANEL_URL } from "../../../lib/api";

type Config = AppConfig & { payment_methods?: { type: string; isActive: boolean }[] };
export default function Footer({ categories, signedIn, onAccount }: FooterProps) {
  const { translate, categoryName } = useStoreI18n();
  const [config, setConfig] = useState<Config | null>(null);
  const [year] = useState(() => new Date().getFullYear());
  const [showTop, setShowTop] = useState(false);
  const [failed, setFailed] = useState(false), [retry, setRetry] = useState(0);
  useEffect(() => {
    const update = () => setShowTop(window.scrollY > 400);
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);
  useEffect(() => {
    const ac = new AbortController(); setFailed(false);
    void request<Config>("/public/app-config", "", undefined, ac.signal).then(r => { if (!ac.signal.aborted) setConfig(r.data[0] || null); }).catch(() => { if (!ac.signal.aborted) setFailed(true); });
    return () => ac.abort();
  }, [retry]);
  const email = config?.app_email?.trim() || "", phone = config?.app_mobile?.trim() || "";
  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), phoneValid = /^\+?[\d\s()-]+$/.test(phone) && phone.replace(/\D/g, "").length >= 7;
  const paymentOptions = {
    cod: { label: translate("Cash on delivery", "कैश ऑन डिलीवरी"), detail: translate("Pay when your order arrives", "ऑर्डर मिलने पर भुगतान करें"), icon: "cash" },
    online: { label: translate("UPI, cards and net banking", "यूपीआई, कार्ड और नेट बैंकिंग"), detail: translate("Pay online at checkout", "चेकआउट पर ऑनलाइन भुगतान करें"), icon: "card" },
    wallet: { label: translate("OHO wallet", "ओहो वॉलेट"), detail: translate("Use your wallet balance", "अपने वॉलेट बैलेंस से भुगतान करें"), icon: "wallet" },
  } as const;
  const methods = [...new Set(config?.payment_methods?.filter(method => method.isActive).map(method => method.type) || [])].flatMap(type => {
    if (type !== "cod" && type !== "online" && type !== "wallet") return [];
    return [{ type, ...paymentOptions[type] }];
  });
  return <footer className="ohoFooter">
    <div className="footerBenefits"><div className="wrap footerBenefitsGrid">{([
      ["wallet", "Flexible ways to pay", "भुगतान के विकल्प", "Available methods at checkout", "चेकआउट पर उपलब्ध तरीके"],
      ["shield", "Secure checkout", "सुरक्षित चेकआउट", "Shop with confidence", "बेफ़िक्र होकर खरीदारी करें"],
      ["shop", "Your local bazaar", "आपका स्थानीय बाज़ार", "Discover shops in your area", "अपने क्षेत्र की दुकानें खोजें"],
      ["truck", "Track every order", "हर ऑर्डर की जानकारी", "From packing to your doorstep", "पैकिंग से आपके दरवाज़े तक"],
    ] as const).map(([icon, title, hi, text, textHi]) => <div className="footerBenefit" key={icon}><span className="footerBenefitIcon"><Icon n={icon} /></span><span><b>{translate(title, hi)}</b><small>{translate(text, textHi)}</small></span></div>)}</div></div>

    <div className="wrap footerGrid">
      <div className="footerBrand" id="download-app">
        <a className="footerLogo" href="/" aria-label={translate("OHO E-Bazar home", "ओहो ई-बाज़ार होम")}><img src="/oho-logo.png" alt="OHO E-Bazar" width={252} height={94} decoding="async" /></a>
        <p>{translate("Discover products from local sellers and shop them in one place.", "स्थानीय विक्रेताओं के उत्पाद खोजें और एक ही जगह खरीदें।")}</p>
        <a className="footerApp" href="https://play.google.com/store/apps/details?id=com.ohoebazar.user" target="_blank" rel="noopener noreferrer"><Icon n="play" /><span><small>{translate("Take your bazaar with you", "आपका बाज़ार, हमेशा साथ")}</small><b>{translate("Get the OHO app", "ओहो ऐप डाउनलोड करें")}</b></span><Icon n="arrow" /></a>
      </div>

      <nav className="footerShop" aria-label={translate("Shop", "खरीदारी")}>
        <h2>{translate("Explore the bazaar", "बाज़ार में खोजें")}</h2>
        <div className="footerShopLinks"><a href="/shop#catalog">{translate("All products", "सभी उत्पाद")}</a>{categories.slice(0, 5).map(category => <a key={category._id} href={`/shop?category=${encodeURIComponent(category._id)}#catalog`}>{categoryName(category.name)}</a>)}<a href="/all-india">{translate("All India products", "पूरे भारत के उत्पाद")}</a><a href="/story">{translate("Our story", "हमारी कहानी")}</a></div>
      </nav>

      <nav className="footerAccount" aria-label={translate("Your account", "आपका खाता")}>
        <h2>{translate("Your OHO", "आपका ओहो")}</h2>
        <button type="button" onClick={() => onAccount("history")}>{translate("My orders", "मेरे ऑर्डर")}</button>
        <a href="/shop?saved=1#catalog">{translate("Saved items", "पसंदीदा सामान")}</a>
        <button type="button" onClick={() => onAccount("wallet")}>{translate("Wallet", "वॉलेट")}</button>
        <button type="button" onClick={() => onAccount("account")}>{translate(signedIn ? "Your details" : "Login / sign up", signedIn ? "आपकी जानकारी" : "लॉगिन / साइन अप")}</button>
        <a href="/refer-and-earn">{translate("Refer & earn", "रेफ़र करें और कमाएँ")}</a>
      </nav>

      <div className="footerHelp">
        <h2>{translate("Let’s stay connected", "हमसे जुड़े रहें")}</h2>
        <div className="footerContacts">
          {emailValid && <a href={`mailto:${email}`}><Icon n="mail" /><span>{email}</span></a>}
          {phoneValid && <a href={`tel:${phone.replace(/[^+\d]/g, "")}`}><Icon n="phone" /><span>{phone}</span></a>}
          {failed && <div className="footerContactError"><p role="status">{translate("Contact details are unavailable.", "संपर्क विवरण उपलब्ध नहीं हैं।")}</p><button type="button" onClick={() => setRetry(value => value + 1)}>{translate("Try again", "फिर कोशिश करें")}</button></div>}
        </div>
        <a className="footerSeller" href={VENDOR_PANEL_URL ? VENDOR_PANEL_URL + "/vendor/register" : "/story#sellers"}><span className="footerSellerIcon"><Icon n="shop" /></span><span><small>{translate("Have a shop?", "आपकी अपनी दुकान है?")}</small><b>{translate("Sell with OHO", "ओहो पर बेचें")}</b></span><Icon n="arrow" /></a>
      </div>
    </div>

    <div className="footerUtility"><div className="wrap">
      {methods.length > 0 && <div className="footerPayments"><div className="footerPaymentIntro"><span className="footerPaymentSeal"><Icon n="shield" /></span><div><h2>{translate("Ways to pay", "भुगतान के तरीके")}</h2><p>{translate("Available options at checkout", "चेकआउट पर उपलब्ध विकल्प")}</p></div></div><ul aria-label={translate("Ways to pay", "भुगतान के तरीके")}>{methods.map(method => <li className="footerPaymentCard" key={method.type} data-method={method.type}><span className="footerPaymentIcon"><Icon n={method.icon} /></span><span><b>{method.label}</b><small>{method.detail}</small></span></li>)}</ul></div>}
      <div className="footerBottom"><p>© {year} OHO E-Bazar.</p><nav aria-label={translate("Policies", "नीतियाँ")}><a href={API_BASE + "/public/privacy-policy"}>{translate("Privacy policy", "गोपनीयता नीति")}</a><a href={API_BASE + "/public/delete-account"}>{translate("Account deletion", "खाता हटाना")}</a></nav></div>
    </div></div>
    <button className="footerTop" type="button" data-visible={showTop} tabIndex={showTop ? 0 : -1} aria-hidden={!showTop} aria-label={translate("Back to top", "ऊपर जाएँ")} title={translate("Back to top", "ऊपर जाएँ")} onClick={() => {
      window.scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      document.querySelector<HTMLAnchorElement>(".ohoHeader .logo")?.focus({ preventScroll: true });
    }}><Icon n="up" /></button>
  </footer>;
}

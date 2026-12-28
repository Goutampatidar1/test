import { ArrowRight, ArrowUp, Gift, Smartphone } from "lucide-react";
import { useEffect, useState } from "react";
import { useStoreI18n } from "../i18n/LanguageProvider";
import type { Option } from "./api";
import { FooterSupport } from "./FooterSupport";
import "./marketFooter.css";

type Props = {
  categories: Option[];
  signedIn: boolean;
  onAccount: (panel: "bag" | "account" | "history" | "wallet") => void;
};

export default function MarketFooter({
  categories,
  signedIn,
  onAccount,
}: Props) {
  const { translate, categoryName } = useStoreI18n();
  const [showBackToTop, setShowBackToTop] = useState(false);
  useEffect(() => {
    const updateVisibility = () => setShowBackToTop(window.scrollY > Math.max(320, window.innerHeight * 0.65));
    updateVisibility();
    window.addEventListener("scroll", updateVisibility, { passive: true });
    window.addEventListener("resize", updateVisibility);
    return () => {
      window.removeEventListener("scroll", updateVisibility);
      window.removeEventListener("resize", updateVisibility);
    };
  }, []);
  return (
    <>
    <footer className="marketFooter modernFooter">
      <div className="footerApp">
        <div>
          <p className="footerAppKicker">{translate("OHO E-BAZAR APP", "ओहो ई-बाज़ार ऐप")}</p>
          <p className="footerAppTitle">
            {translate("Take your bazaar with you.", "आपका बाज़ार, अब आपकी जेब में।")}
          </p>
          <p>{translate("Order from local shops, pay your way and track every delivery.", "स्थानीय दुकानों से ऑर्डर करें, अपने तरीके से भुगतान करें और हर डिलीवरी ट्रैक करें।")}</p>
        </div>
        <div className="footerAppActions">
          <a href="/#download-app" className="footerAppPrimary">
            <Smartphone size={18} aria-hidden="true" />
            {translate("Get the Android app", "Android ऐप डाउनलोड करें")}
          </a>
          <a href="/refer-and-earn" className="footerAppSecondary">
            <Gift size={18} aria-hidden="true" />
            {translate("Refer & Earn", "रेफ़र करें और कमाएँ")}
            <ArrowRight size={16} aria-hidden="true" />
          </a>
        </div>
      </div>
      <div className="footerMain">
        <div className="footerIdentity">
          <a href="/" aria-label="OHO E-Bazar homepage">
            <img
              src="/oho-logo.png"
              width="160"
              height="76"
              loading="lazy"
              alt="OHO E-Bazar"
            />
          </a>
          <p>
            {translate(
              "Discover products from local sellers and shop them in one place.",
              "स्थानीय विक्रेताओं के उत्पाद खोजें और एक ही जगह खरीदारी करें।",
            )}
          </p>
          <a className="footerAllIndia" href="/all-india">
            {translate("Explore All India", "पूरे भारत की पसंद देखें")}{" "}
            <ArrowRight size={16} aria-hidden="true" />
          </a>
        </div>
        <nav aria-labelledby="footer-shop">
          <h2 id="footer-shop">
            {translate("Explore the shop", "खरीदारी करें")}
          </h2>
          <a href="/shop#catalog">{translate("All products", "सभी उत्पाद")}</a>
          {categories.slice(0, 4).map((item) => (
            <a
              key={item._id}
              href={`/shop?category=${encodeURIComponent(item._id)}#catalog`}
            >
              {categoryName(item.name)}
            </a>
          ))}
        </nav>
        <nav aria-labelledby="footer-account">
          <h2 id="footer-account">
            {translate("Your shopping", "आपकी खरीदारी")}
          </h2>
          <button onClick={() => onAccount(signedIn ? "bag" : "account")}>
            {signedIn
              ? translate("Shopping cart", "शॉपिंग कार्ट")
              : translate("Login", "लॉगिन")}
          </button>
          <button onClick={() => onAccount("history")}>
            {translate("My orders", "मेरे ऑर्डर")}
          </button>
          <button onClick={() => onAccount("account")}>
            {translate("My account", "मेरा खाता")}
          </button>
          <button onClick={() => onAccount("wallet")}>
            {translate("OHO wallet", "ओहो वॉलेट")}
          </button>
          <a href="/refer-and-earn">
            {translate("Refer & Earn", "रेफ़र करें और कमाएँ")}
          </a>
        </nav>
        <FooterSupport />
      </div>
      <ul className="footerPay" aria-label={translate("Ways to pay", "भुगतान के तरीके")}>
        <li>{translate("Cash on delivery", "डिलीवरी पर भुगतान")}</li>
        <li>UPI</li>
        <li>{translate("Cards", "कार्ड")}</li>
        <li>{translate("Net banking", "नेट बैंकिंग")}</li>
        <li>{translate("OHO wallet", "ओहो वॉलेट")}</li>
      </ul>
      <p className="footerWordmark" aria-hidden="true">ओहो ई-बाज़ार</p>
      <div className="footerBase">
        <span>© OHO E-Bazar</span>
      </div>
    </footer>
    <button
      type="button"
      className="storeBackToTop"
      hidden={!showBackToTop}
      aria-label={translate("Back to top", "ऊपर जाएँ")}
      title={translate("Back to top", "ऊपर जाएँ")}
      onClick={() => window.scrollTo({ top: 0, behavior: "instant" })}
    >
      <ArrowUp size={20} aria-hidden="true" />
    </button>
    </>
  );
}

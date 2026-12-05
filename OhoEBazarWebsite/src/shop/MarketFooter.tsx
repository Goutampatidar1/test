import { ArrowRight, ArrowUp, Gift, Smartphone } from "lucide-react";
import { useStoreI18n } from "../i18n/LanguageProvider";
import type { Option } from "./api";
import { FooterSupport } from "./FooterSupport";
import "./marketFooter.css";

type Props = {
  categories: Option[];
  signedIn: boolean;
  onAccount: (panel: "bag" | "account" | "history") => void;
};

export default function MarketFooter({
  categories,
  signedIn,
  onAccount,
}: Props) {
  const { translate, categoryName } = useStoreI18n();
  return (
    <footer className="marketFooter modernFooter">
      <div className="footerConnections">
        <a href="/refer-and-earn" className="footerConnection">
          <span className="footerConnectionIcon">
            <Gift size={23} aria-hidden="true" />
          </span>
          <span>
            <strong>
              {translate(
                "Good finds are worth sharing.",
                "अच्छी पसंद, अपनों के साथ।",
              )}
            </strong>
            <span>{translate("Discover Refer & Earn", "रेफ़र करें और कमाएँ")}</span>
          </span>
          <ArrowRight size={21} aria-hidden="true" />
        </a>
        <a href="/#download-app" className="footerConnection">
          <span className="footerConnectionIcon">
            <Smartphone size={23} aria-hidden="true" />
          </span>
          <span>
            <strong>
              {translate(
                "Take your bazaar with you.",
                "आपका बाज़ार, अब आपकी जेब में।",
              )}
            </strong>
            <span>
              {translate(
                "Get the OHO Android app",
                "ओहो Android ऐप डाउनलोड करें",
              )}
            </span>
          </span>
          <ArrowRight size={21} aria-hidden="true" />
        </a>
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
              ? translate("Shopping bag", "शॉपिंग बैग")
              : translate("Login", "लॉगिन")}
          </button>
          <button onClick={() => onAccount("history")}>
            {translate("My orders", "मेरे ऑर्डर")}
          </button>
          <button onClick={() => onAccount("account")}>
            {translate("My account", "मेरा खाता")}
          </button>
          <a href="/refer-and-earn">
            {translate("Refer & Earn", "रेफ़र करें और कमाएँ")}
          </a>
        </nav>
        <FooterSupport />
      </div>
      <div className="footerBase">
        <span>© OHO E-Bazar</span>
        <a href="#storefront-top">
          {translate("Back to top", "ऊपर जाएँ")}{" "}
          <ArrowUp size={15} aria-hidden="true" />
        </a>
      </div>
    </footer>
  );
}

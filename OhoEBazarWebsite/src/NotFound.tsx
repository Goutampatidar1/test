import SiteHeader from "./shop/SiteHeader";
import { useStoreI18n } from "./i18n/LanguageProvider";

export default function NotFound() {
  const { translate } = useStoreI18n();
  return (
    <div className="retailStore">
      <SiteHeader />
      <main className="notFound">
        <p className="notFoundCode">404</p>
        <h1>{translate("This page could not be found.", "यह पेज नहीं मिला।")}</h1>
        <p>{translate("The link may be old, or the page may have moved.", "लिंक पुराना हो सकता है या पेज हट गया हो।")}</p>
        <div>
          <a className="notFoundPrimary" href="/">{translate("Continue shopping", "खरीदारी जारी रखें")}</a>
          <a href="/#catalog">{translate("Search the bazaar", "बाज़ार में खोजें")}</a>
        </div>
      </main>
    </div>
  );
}

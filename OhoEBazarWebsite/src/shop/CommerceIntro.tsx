import { ArrowDown, ArrowUpRight, Search } from "lucide-react";
import "./CommerceIntro.css";
import { Cutout } from "../components/media/Photo";
import { useMediaQuery } from "../hooks/useMediaQuery";
import { useStoreI18n } from "../i18n/LanguageProvider";

type CommerceIntroProps = {
  productCount?: number;
  onBrowse: () => void;
  onSearch: (query: string) => void;
};

export function CommerceIntro({
  productCount,
  onBrowse,
  onSearch,
}: CommerceIntroProps) {
  const showArt = useMediaQuery("(min-width: 601px)");
  const { translate } = useStoreI18n();
  return (
    <section className="commerceIntro" aria-labelledby="commerceIntroTitle">
      <div className="commerceIntroCopy">
        <span className="commerceIntroEyebrow">{translate("THE OHO EDIT", "आपका अपना ओहो बाज़ार")}</span>
        <h1 id="commerceIntroTitle">
          {translate("Everyday finds.", "रोज़ की ज़रूरतें।")}
          <br />
          <em>{translate("A little extraordinary.", "कुछ ख़ास आपके लिए।")}</em>
        </h1>
        <p>
          {translate("Explore products from local sellers. Find your next favourite, from everyday essentials to something just for you.", "अपने शहर की दुकानों से मनपसंद उत्पाद चुनें। रोज़मर्रा की ज़रूरतों से लेकर आपके लिए कुछ ख़ास तक।")}
        </p>
        <form
          className="commerceIntroSearch"
          role="search"
          aria-label="Find your next favourite"
          onSubmit={(event) => {
            event.preventDefault();
            const query = new FormData(event.currentTarget).get("query");
            onSearch(String(query || "").trim());
          }}
        >
          <Search size={19} aria-hidden="true" />
          <input
            name="query"
            aria-label={translate("Find a product", "उत्पाद खोजें")}
            placeholder={translate("Search your next find", "अपना मनपसंद उत्पाद खोजें")}
            maxLength={150}
          />
          <button type="submit" aria-label="Find products">
            <ArrowUpRight size={20} />
          </button>
        </form>
        <button className="commerceIntroBrowse" onClick={onBrowse}>
          {translate("Explore the collection", "कलेक्शन देखें")} <ArrowDown size={17} aria-hidden="true" />
        </button>
      </div>
      {showArt && <div className="commerceIntroArt" aria-hidden="true">
        <div className="commerceIntroArch" />
        <Cutout
          className="commerceIntroHeadphones"
          name="headphones"
          alt=""
          priority
          fetchPriority="high"
          sizes="(min-width: 761px) 40vw, 57vw"
        />
        <Cutout
          className="commerceIntroWatch"
          name="watch"
          alt=""
          fetchPriority="low"
          sizes="(min-width: 761px) 18vw, 27vw"
        />
        <span className="commerceIntroCaption">{translate("Discover your everyday", "हर दिन, आपके लिए")}</span>
      </div>}
      {typeof productCount === "number" && productCount > 0 && (
        <span className="commerceIntroCount">
          {productCount.toLocaleString("en-IN")} {translate("products to explore", "उत्पाद आपके लिए")}
        </span>
      )}
    </section>
  );
}

import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  Globe2,
  Search,
  Share2,
  SlidersHorizontal,
  X,
} from "lucide-react";
import ProductStudio from "../shop/ProductStudio";
import { useStoreI18n } from "../i18n/LanguageProvider";
import { photo } from "../shop/api";
import {
  allIndiaPath,
  getAllIndiaCatalogue,
  getAllIndiaProduct,
  type AllIndiaCatalogue,
  type AllIndiaProduct,
} from "./catalog";
import { AllIndiaCard, AllIndiaImage, AllIndiaPrice } from "./AllIndiaSection";
import "../shop/productStudio.css";
import "./all-india.css";
import { applyMetadata } from "../lib/client-metadata";
import {
  AllIndiaCommerceProvider,
  AllIndiaCommercePage,
  IndiaAccountLink,
  IndiaPurchaseControls,
} from "./commerce";

function IndiaNavigation() {
  const { translate } = useStoreI18n();
  return (
    <header className="indiaNavigation">
      <a href="/" className="indiaLogo" aria-label={translate("OHO E-Bazar home", "ओहो ई-बाज़ार होम")}>
        <img src="/oho-logo.png" alt="OHO E-Bazar" width="96" height="50" />
      </a>
      <nav aria-label={translate("Shopping navigation", "खरीदारी नेविगेशन")}>
        <a href="/shop">{translate("Local shop", "स्थानीय दुकान")}</a>
        <a href="/all-india" aria-current="page">
          {translate("All India", "पूरे भारत में")}
        </a>
        <a href="/#download-app">{translate("Get the app", "ऐप डाउनलोड करें")}</a>
      </nav>
      <IndiaAccountLink />
    </header>
  );
}

function ProductInformation({
  product,
  full = false,
}: {
  product: AllIndiaProduct;
  full?: boolean;
}) {
  const { translate, categoryName } = useStoreI18n();
  const [shared, setShared] = useState(false);
  const [shareError, setShareError] = useState("");
  const gallery = [
    ...new Set(
      [product.thumbnail, ...(product.images || [])].filter(
        (value): value is string => !!value,
      ),
    ),
  ];
  const [index, setIndex] = useState(0);
  return (
    <div className="indiaProductLayout">
      <div className="indiaProductImage">
        <ProductStudio
          name={product.name}
          images={gallery}
          index={index}
          onSelect={setIndex}
        >
          <img
            src={photo(gallery[index])}
            alt={product.name}
            width="640"
            height="640"
          />
        </ProductStudio>
      </div>
      <div className="indiaProductInfo">
        <span className="indiaEyebrow">
          {product.category?.name ? categoryName(product.category.name) : translate("All India collection", "देशभर का संग्रह")}
        </span>
        <h1>{product.name}</h1>
        <AllIndiaPrice product={product} />
        <p>{product.shortDescription || product.description}</p>
        <p className="indiaCoverage">
          <Globe2 size={18} aria-hidden="true" /> {translate("All India collection", "देशभर का संग्रह")}
        </p>
        <IndiaPurchaseControls key={product._id} product={product} />
        {!full && (
          <a className="indiaBrowse" href={allIndiaPath(product)}>
            {translate("View product details", "उत्पाद का विवरण देखें")} <ArrowUpRight size={17} aria-hidden="true" />
          </a>
        )}
        <button
          className="indiaShare"
          onClick={async () => {
            const url = new URL(allIndiaPath(product), location.origin).href;
            try {
              if (navigator.share)
                await navigator.share({ title: product.name, url });
              else await navigator.clipboard.writeText(url);
              setShared(true);
              setShareError("");
            } catch (error) {
              if ((error as Error).name !== "AbortError")
                setShareError(
                  "Could not share this link. Please copy the page address.",
                );
            }
          }}
        >
          {shared ? (
            <Check size={16} aria-hidden="true" />
          ) : (
            <Share2 size={16} aria-hidden="true" />
          )}
          {shared ? translate("Link shared", "लिंक साझा किया गया") : translate("Share product", "उत्पाद साझा करें")}
        </button>
        {shareError && <p role="status">{translate(shareError, "लिंक साझा नहीं हो सका। कृपया पेज का पता कॉपी करें।")}</p>}
        {full && (
          <section className="indiaSpecifications">
            <h2>{translate("Product details", "उत्पाद का विवरण")}</h2>
            {product.description && <p>{product.description}</p>}
            <dl>
              <div>
                <dt>{translate("Category", "श्रेणी")}</dt>
                <dd>{product.category?.name ? categoryName(product.category.name) : translate("All India", "पूरे भारत में")}</dd>
              </div>
              <div>
                <dt>{translate("Item code", "उत्पाद कोड")}</dt>
                <dd>{product.sku || "—"}</dd>
              </div>
              <div>
                <dt>{translate("Minimum quantity", "न्यूनतम मात्रा")}</dt>
                <dd>{product.moq || 1}</dd>
              </div>
              <div>
                <dt>{translate("Collection", "संग्रह")}</dt>
                <dd>{translate("All India", "पूरे भारत में")}</dd>
              </div>
            </dl>
          </section>
        )}
      </div>
    </div>
  );
}

const empty: AllIndiaCatalogue = {
  data: [],
  categories: [],
  pagination: { page: 1, pages: 1, total: 0, limit: 24 },
};

function AllIndiaContent() {
  const { translate, categoryName } = useStoreI18n();
  const commercePage = /^\/all-india\/(cart|checkout|orders)(?:\/|$)/.exec(
    location.pathname,
  )?.[1] as "cart" | "checkout" | "orders" | undefined;
  const match = /^\/all-india\/products\/([a-f\d]{24})\/?$/i.exec(
    location.pathname,
  );
  const id = match?.[1];
  const initial = new URLSearchParams(location.search);
  const [search, setSearch] = useState(initial.get("search") || "");
  const [category, setCategory] = useState(initial.get("category") || "");
  const [sort, setSort] = useState(initial.get("sort") || "newest");
  const [page, setPage] = useState(() =>
    Math.max(1, Math.floor(Number(initial.get("page")) || 1)),
  );
  const [result, setResult] = useState(empty);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [detail, setDetail] = useState<AllIndiaProduct | null>(null);
  const [selected, setSelected] = useState<AllIndiaProduct | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const grid = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (commercePage) return;
    const controller = new AbortController();
    setLoading(true);
    setError("");
    const timer = setTimeout(async () => {
      try {
        if (id) {
          const product = await getAllIndiaProduct(id, controller.signal);
          if (!controller.signal.aborted) {
            setDetail(product || null);
            if (!product) setError("This product is currently unavailable.");
          }
        } else {
          const parameters = new URLSearchParams({
            page: String(page),
            limit: "24",
            sort,
          });
          if (search.trim()) parameters.set("search", search.trim());
          if (category) parameters.set("category", category);
          const response = await getAllIndiaCatalogue(
            parameters,
            controller.signal,
          );
          if (!controller.signal.aborted) setResult(response);
          const url =
            "/all-india" + (parameters.toString() ? "?" + parameters : "");
          history.replaceState(null, "", url);
        }
      } catch {
        if (!controller.signal.aborted)
          setError(
            id
              ? "This product could not be loaded. Please try again."
              : "The collection could not be loaded. Please try again.",
          );
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 200);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [id, search, category, sort, page, retry, commercePage]);

  useEffect(() => {
    applyMetadata(detail ? {
      _id: detail._id,
      name: detail.name,
      description: detail.description,
      shortDescription: detail.shortDescription,
      thumbnail: detail.thumbnail ?? undefined,
      price: detail.finalPrice ?? detail.price,
      inStock: (detail.stock ?? 0) > 0,
      catalog: "all-india",
      isDemo: detail.isDemo,
    } : undefined);
    return () => applyMetadata();
  }, [detail, commercePage]);

  useEffect(() => {
    const element = dialog.current;
    if (!selected || !element) return;
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    element.showModal();
    return () => {
      element.close();
      document.body.style.overflow = overflow;
      previous?.focus({ preventScroll: true });
    };
  }, [selected]);

  const changePage = (next: number) => {
    setPage(next);
    grid.current?.scrollIntoView({ behavior: "instant", block: "start" });
  };
  return (
    <div className="indiaPage">
      <a className="indiaSkip" href="#india-main">
        {translate("Skip to content", "सीधे सामग्री पर जाएँ")}
      </a>
      <IndiaNavigation />
      <main id="india-main">
        {commercePage ? (
          <AllIndiaCommercePage page={commercePage} />
        ) : id ? (
          <section className="indiaDetailPage">
            <a href="/all-india" className="indiaBack">
              <ArrowLeft size={17} aria-hidden="true" /> {translate("All India Products", "देशभर के उत्पाद")}
            </a>
            {loading ? (
              <p role="status">{translate("Loading product…", "उत्पाद लोड हो रहा है…")}</p>
            ) : (
              detail && <ProductInformation product={detail} full />
            )}
          </section>
        ) : (
          <>
            <section className="indiaHero">
              <div className="indiaHeroCopy">
                <span className="indiaEyebrow">
                  <Globe2 size={16} aria-hidden="true" /> {translate("A collection for every city", "हर शहर के लिए एक संग्रह")}
                </span>
                <h1>
                  {translate("All India.", "पूरा भारत।")}
                  <br />
                  <em>{translate("All your favourites.", "आपकी हर पसंद।")}</em>
                </h1>
                <p>
                  {translate("Discover home, style and everyday essentials in one collection. Browse from wherever you are.", "घर, स्टाइल और रोज़मर्रा की ज़रूरतों का खास संग्रह। आप जहाँ भी हों, अपनी पसंद के उत्पाद खोजें।")}
                </p>
                <a className="indiaBrowse" href="#india-products">
                  {translate("Explore products", "उत्पाद देखें")} <ArrowRight size={18} aria-hidden="true" />
                </a>
              </div>
              <div className="indiaHeroImages" aria-hidden="true">
                {result.data.slice(0, 3).map((product, index) => (
                  <div
                    key={product._id}
                    className={"indiaHeroImage indiaHeroImage" + index}
                  >
                    <AllIndiaImage product={product} eager />
                  </div>
                ))}
              </div>
            </section>
            <section
              className="indiaCollection"
              id="india-products"
              ref={grid}
              aria-labelledby="india-collection-title"
            >
              <div className="indiaCollectionHeading">
                <div>
                  <h2 id="india-collection-title">{translate("Discover the collection", "संग्रह में अपनी पसंद खोजें")}</h2>
                  <p aria-live="polite">
                    {loading
                      ? translate("Loading products…", "उत्पाद लोड हो रहे हैं…")
                      : translate(result.pagination.total + " products", result.pagination.total + " उत्पाद")}
                  </p>
                </div>
                <form
                  className="indiaSearch"
                  role="search"
                  onSubmit={(event) => event.preventDefault()}
                >
                  <Search size={18} aria-hidden="true" />
                  <input
                    type="search"
                    aria-label={translate("Search All India products", "देशभर के उत्पाद खोजें")}
                    placeholder={translate("Search the collection", "संग्रह में खोजें")}
                    value={search}
                    onChange={(event) => {
                      setSearch(event.target.value);
                      setPage(1);
                    }}
                  />
                </form>
              </div>
              <div className="indiaFilters">
                <div
                  className="indiaCategories"
                  aria-label={translate("Filter by category", "श्रेणी के अनुसार छाँटें")}
                >
                  <button
                    className={!category ? "selected" : ""}
                    aria-pressed={!category}
                    onClick={() => {
                      setCategory("");
                      setPage(1);
                    }}
                  >
                    {translate("All products", "सभी उत्पाद")}
                  </button>
                  {result.categories.map((item) => (
                    <button
                      key={item._id}
                      className={category === item._id ? "selected" : ""}
                      aria-pressed={category === item._id}
                      onClick={() => {
                        setCategory(item._id);
                        setPage(1);
                      }}
                    >
                      {categoryName(item.name)}
                    </button>
                  ))}
                </div>
                <label className="indiaSort">
                  <SlidersHorizontal size={16} aria-hidden="true" />
                  <span className="indiaVisuallyHidden">{translate("Sort products", "उत्पादों का क्रम चुनें")}</span>
                  <select
                    value={sort}
                    onChange={(event) => {
                      setSort(event.target.value);
                      setPage(1);
                    }}
                  >
                    <option value="newest">{translate("Newest first", "सबसे नए पहले")}</option>
                    <option value="price_asc">{translate("Price low to high", "कीमत कम से ज़्यादा")}</option>
                    <option value="price_desc">{translate("Price high to low", "कीमत ज़्यादा से कम")}</option>
                    <option value="name_asc">{translate("Name A–Z", "नाम A–Z")}</option>
                  </select>
                </label>
              </div>
              {!error && !loading && result.data.length === 0 && (
                <div className="indiaEmpty">
                  <h3>{translate("No matching products", "इस खोज से कोई उत्पाद नहीं मिला")}</h3>
                  <p>{translate("Try another search or browse every category.", "कुछ और खोजें या सभी श्रेणियों के उत्पाद देखें।")}</p>
                  <button
                    className="indiaBrowse"
                    onClick={() => {
                      setSearch("");
                      setCategory("");
                    }}
                  >
                    {translate("Clear filters", "फ़िल्टर हटाएँ")}
                  </button>
                </div>
              )}
              {!error && (
                <div className="indiaProductGrid" aria-busy={loading}>
                  {loading && !result.data.length
                    ? Array.from({ length: 8 }, (_, index) => (
                        <div
                          key={index}
                          className="indiaSkeleton"
                          aria-hidden="true"
                        />
                      ))
                    : result.data.map((product, index) => (
                        <AllIndiaCard
                          key={product._id}
                          product={product}
                          onOpen={setSelected}
                          eager={index < 4}
                        />
                      ))}
                </div>
              )}
              {result.pagination.pages > 1 && !error && (
                <nav className="indiaPagination" aria-label={translate("Product pages", "उत्पादों के पेज")}>
                  <button
                    disabled={loading || page <= 1}
                    onClick={() => changePage(page - 1)}
                  >
                    <ArrowLeft size={16} aria-hidden="true" /> {translate("Previous", "पिछला")}
                  </button>
                  <span>
                    {translate(`Page ${page} of ${result.pagination.pages}`, `${result.pagination.pages} में से पेज ${page}`)}
                  </span>
                  <button
                    disabled={loading || page >= result.pagination.pages}
                    onClick={() => changePage(page + 1)}
                  >
                    {translate("Next", "अगला")} <ArrowRight size={16} aria-hidden="true" />
                  </button>
                </nav>
              )}
            </section>
          </>
        )}
        {error && (
          <div className="indiaError" role="alert">
            <p>{translate(error, ({
              "This product is currently unavailable.": "यह उत्पाद अभी उपलब्ध नहीं है।",
              "This product could not be loaded. Please try again.": "उत्पाद लोड नहीं हो सका। कृपया फिर कोशिश करें।",
              "The collection could not be loaded. Please try again.": "संग्रह लोड नहीं हो सका। कृपया फिर कोशिश करें।",
            } as Record<string, string>)[error] || error)}</p>
            <button
              className="indiaBrowse"
              onClick={() => setRetry((value) => value + 1)}
            >
              {translate("Try again", "फिर कोशिश करें")}
            </button>
          </div>
        )}
      </main>
      <footer className="indiaFooter">
        <div>
          <a href="/" className="indiaLogo">
            <img src="/oho-logo.png" alt="OHO E-Bazar" width="96" height="50" />
          </a>
          <p>{translate("Your everyday finds, across India.", "आपकी रोज़मर्रा की पसंद, पूरे भारत में।")}</p>
        </div>
        <nav aria-label={translate("Footer navigation", "फ़ुटर नेविगेशन")}>
          <a href="/shop">{translate("Local shop", "स्थानीय दुकान")}</a>
          <a href="/all-india">{translate("All India Products", "देशभर के उत्पाद")}</a>
          <a href="/refer-and-earn">{translate("Refer & Earn", "रेफ़र करें और कमाएँ")}</a>
          <a href="/account">{translate("My account", "मेरा खाता")}</a>
          <a href="/refer-and-earn">{translate("Refer & Earn", "साझा करें और कमाएँ")}</a>
        </nav>
        <p>© {new Date().getFullYear()} OHO E-Bazar</p>
      </footer>
      <dialog
        ref={dialog}
        className="indiaQuickView"
        aria-labelledby="india-modal-title"
        onCancel={() => setSelected(null)}
        onClick={(event) => {
          if (event.target === event.currentTarget) setSelected(null);
        }}
      >
        <div className="indiaQuickBody">
          <div className="indiaQuickHeader">
            <span id="india-modal-title">{translate("All India · Product preview", "देशभर के उत्पाद · उत्पाद की झलक")}</span>
            <button
              aria-label={translate("Close product preview", "उत्पाद की झलक बंद करें")}
              onClick={() => setSelected(null)}
            >
              <X size={21} />
            </button>
          </div>
          {selected && (
            <ProductInformation key={selected._id} product={selected} />
          )}
        </div>
      </dialog>
    </div>
  );
}

export default function AllIndiaPage() {
  return (
    <AllIndiaCommerceProvider>
      <AllIndiaContent />
    </AllIndiaCommerceProvider>
  );
}

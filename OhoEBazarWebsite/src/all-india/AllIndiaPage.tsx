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
  return (
    <header className="indiaNavigation">
      <a href="/" className="indiaLogo" aria-label="OHO E-Bazar home">
        <img src="/oho-logo.png" alt="OHO E-Bazar" width="96" height="50" />
      </a>
      <nav aria-label="Shopping navigation">
        <a href="/shop">Local shop</a>
        <a href="/all-india" aria-current="page">
          All India
        </a>
        <a href="/story">Our story</a>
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
          {product.category?.name || "All India collection"}
        </span>
        <h1>{product.name}</h1>
        <AllIndiaPrice product={product} />
        <p>{product.shortDescription || product.description}</p>
        <p className="indiaCoverage">
          <Globe2 size={18} aria-hidden="true" /> All India collection
        </p>
        <IndiaPurchaseControls key={product._id} product={product} />
        {!full && (
          <a className="indiaBrowse" href={allIndiaPath(product)}>
            View product details <ArrowUpRight size={17} aria-hidden="true" />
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
          {shared ? "Link shared" : "Share product"}
        </button>
        {shareError && <p role="status">{shareError}</p>}
        {full && (
          <section className="indiaSpecifications">
            <h2>Product details</h2>
            {product.description && <p>{product.description}</p>}
            <dl>
              <div>
                <dt>Category</dt>
                <dd>{product.category?.name || "All India"}</dd>
              </div>
              <div>
                <dt>Item code</dt>
                <dd>{product.sku || "—"}</dd>
              </div>
              <div>
                <dt>Minimum quantity</dt>
                <dd>{product.moq || 1}</dd>
              </div>
              <div>
                <dt>Collection</dt>
                <dd>All India</dd>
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
        Skip to content
      </a>
      <IndiaNavigation />
      <main id="india-main">
        {commercePage ? (
          <AllIndiaCommercePage page={commercePage} />
        ) : id ? (
          <section className="indiaDetailPage">
            <a href="/all-india" className="indiaBack">
              <ArrowLeft size={17} aria-hidden="true" /> All India Products
            </a>
            {loading ? (
              <p role="status">Loading product…</p>
            ) : (
              detail && <ProductInformation product={detail} full />
            )}
          </section>
        ) : (
          <>
            <section className="indiaHero">
              <div className="indiaHeroCopy">
                <span className="indiaEyebrow">
                  <Globe2 size={16} aria-hidden="true" /> A collection for every
                  city
                </span>
                <h1>
                  All India.
                  <br />
                  <em>All your favourites.</em>
                </h1>
                <p>
                  Discover home, style and everyday essentials in one
                  collection. Browse from wherever you are.
                </p>
                <a className="indiaBrowse" href="#india-products">
                  Explore products <ArrowRight size={18} aria-hidden="true" />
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
                  <h2 id="india-collection-title">Discover the collection</h2>
                  <p aria-live="polite">
                    {loading
                      ? "Loading products…"
                      : result.pagination.total + " products"}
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
                    aria-label="Search All India products"
                    placeholder="Search the collection"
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
                  aria-label="Filter by category"
                >
                  <button
                    className={!category ? "selected" : ""}
                    aria-pressed={!category}
                    onClick={() => {
                      setCategory("");
                      setPage(1);
                    }}
                  >
                    All products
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
                      {item.name}
                    </button>
                  ))}
                </div>
                <label className="indiaSort">
                  <SlidersHorizontal size={16} aria-hidden="true" />
                  <span className="indiaVisuallyHidden">Sort products</span>
                  <select
                    value={sort}
                    onChange={(event) => {
                      setSort(event.target.value);
                      setPage(1);
                    }}
                  >
                    <option value="newest">Newest first</option>
                    <option value="price_asc">Price low to high</option>
                    <option value="price_desc">Price high to low</option>
                    <option value="name_asc">Name A–Z</option>
                  </select>
                </label>
              </div>
              {!error && !loading && result.data.length === 0 && (
                <div className="indiaEmpty">
                  <h3>No matching products</h3>
                  <p>Try another search or browse every category.</p>
                  <button
                    className="indiaBrowse"
                    onClick={() => {
                      setSearch("");
                      setCategory("");
                    }}
                  >
                    Clear filters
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
                <nav className="indiaPagination" aria-label="Product pages">
                  <button
                    disabled={loading || page <= 1}
                    onClick={() => changePage(page - 1)}
                  >
                    <ArrowLeft size={16} aria-hidden="true" /> Previous
                  </button>
                  <span>
                    Page {page} of {result.pagination.pages}
                  </span>
                  <button
                    disabled={loading || page >= result.pagination.pages}
                    onClick={() => changePage(page + 1)}
                  >
                    Next <ArrowRight size={16} aria-hidden="true" />
                  </button>
                </nav>
              )}
            </section>
          </>
        )}
        {error && (
          <div className="indiaError" role="alert">
            <p>{error}</p>
            <button
              className="indiaBrowse"
              onClick={() => setRetry((value) => value + 1)}
            >
              Try again
            </button>
          </div>
        )}
      </main>
      <footer className="indiaFooter">
        <div>
          <a href="/" className="indiaLogo">
            <img src="/oho-logo.png" alt="OHO E-Bazar" width="96" height="50" />
          </a>
          <p>Your everyday finds, across India.</p>
        </div>
        <nav aria-label="Footer navigation">
          <a href="/shop">Local shop</a>
          <a href="/all-india">All India Products</a>
          <a href="/story">Our story</a>
          <a href="/account">My account</a>
          <a href="/refer-and-earn">Refer &amp; Earn</a>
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
            <span id="india-modal-title">All India · Product preview</span>
            <button
              aria-label="Close product preview"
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

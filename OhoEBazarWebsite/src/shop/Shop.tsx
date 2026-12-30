import { useStoreI18n } from "../i18n/LanguageProvider";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import {
  ArrowUpRight,
  ArrowLeft,
  Banknote,
  Check,
  ShieldCheck,
  Store,
  Truck,
  ChevronRight,
  Heart,
  Headphones,
  Shirt,
  ShoppingBasket,
  Lamp,
  Flower2,
  Dumbbell,
  Minus,
  Package,
  Plus,
  Search,
  ShoppingBag,
  Trash2,
  UserRound,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { MotionConfig } from "motion/react";
import Checkout, { readPendingPayment } from "./Checkout";
import OrderConfirmation from "./OrderConfirmation";
import OrderHistory, { type HistoryRow } from "./OrderHistory";
import ShopNavigation from "./ShopNavigation";
import { CommerceIntro } from "./CommerceIntro";
import ShopBanners from "./ShopBanners";
import MarketFooter from "./MarketFooter";
import AccountProfile from "./AccountProfile";
import WalletPanel from "./WalletPanel";
import ShoppingArea, { hasDeliveryArea, type DeliveryArea } from "./ShoppingArea";
import ShopReels from "./ShopReels";
import { useWishlist } from "./useWishlist";
import { productPath, productIdFromPath, productSharePath } from "../lib/store-routes";
import "./commerce.css";
import Hero from "./Hero";
import ProductStudio from "./ProductStudio";
import SignIn from "./SignIn";
import Tracking from "./Tracking";
import ProductReviews from "./ProductReviews";
import AllIndiaSection from "../all-india/AllIndiaSection";
import {
  currency,
  photo,
  request,
  studio,
  type Line,
  type Option,
  type Product,
  type Totals,
} from "./api";
import "./shop.css";
import "./retail.css";
import "./storefront.css";
import "./action-controls.css";

type Panel =
  | ""
  | "product"
  | "bag"
  | "account"
  | "wallet"
  | "area"
  | "checkout"
  | "receipt"
  | "film"
  | "history"
  | "tracking";
const panelRoutes = { bag: "/cart", checkout: "/checkout", history: "/orders", account: "/account", wallet: "/wallet" } as const;
const pageLabels: Partial<Record<Panel, [string, string]>> = {
  product: ["Product details", "उत्पाद की जानकारी"], bag: ["Cart", "कार्ट"], checkout: ["Checkout", "चेकआउट"],
  history: ["Orders", "ऑर्डर"], receipt: ["Order confirmation", "ऑर्डर की पुष्टि"],
  account: ["Account", "खाता"], wallet: ["OHO Wallet", "ओहो वॉलेट"], tracking: ["Track order", "ऑर्डर ट्रैक करें"], area: ["Delivery area", "डिलीवरी क्षेत्र"],
};
const empty: Totals = {
  subTotal: 0,
  shippingCharge: 0,
  taxTotal: 0,
  grandTotal: 0,
};

// Editorial picks reference live records so pricing and purchase options stay authoritative.
const featuredIds = [
  "6a4e05b6901950a9855f9124", "6a4e274d901950a9855f9be6",
  "6a4e0713901950a9855f9222", "6a4e0ab1901950a9855f9750",
  "6a4e2ef0901950a9855f9f07", "6a4e50f1529a137a76680f49",
];
function featuredSelection(products: Product[]) {
  const available = products.filter(p => p.inStock !== false && (p.thumbnail || p.image));
  const picks = featuredIds.flatMap(id => available.filter(p => p._id === id));
  return [...picks, ...available.filter(p => !picks.some(pick => pick._id === p._id))].slice(0, 6);
}
function departmentIcon(name: string) {
  const groups = [
    [/grocery|groceries|food/i, ShoppingBasket],
    [/fashion|apparel/i, Shirt],
    [/electronic|audio/i, Headphones],
    [/home|kitchen/i, Lamp],
    [/beauty|care/i, Flower2],
    [/sport|fitness/i, Dumbbell],
  ] as const;
  const Icon =
    groups.find(([pattern]) => pattern.test(name))?.[1] ?? ShoppingBag;
  return <Icon aria-hidden="true" strokeWidth={1.4} />;
}
function DepartmentArt({ name, image }: { name: string; image?: string }) {
  const [failed, setFailed] = useState(false);
  return <span className="departmentArt">
    {image && !failed ? <img src={photo(image)} alt="" width="56" height="56" loading="lazy" onError={() => setFailed(true)} /> : departmentIcon(name)}
  </span>;
}
function CatalogFilters({ children }: { children: ReactNode }) {
  const { translate } = useStoreI18n();
  const [compact,setCompact]=useState(()=>matchMedia("(max-width: 700px)").matches);
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const media=matchMedia("(max-width: 700px)");
    const resize=()=>setCompact(media.matches);
    media.addEventListener("change",resize);
    return ()=>media.removeEventListener("change",resize);
  },[]);
  if(!compact)return <aside aria-label={translate("Product filters", "उत्पाद फ़िल्टर")} className="catalogRefine">{children}</aside>;
  return <><button className="mobileFilter" onClick={()=>ref.current?.showModal()}><SlidersHorizontal size={16}/>{translate(" Filters", " फ़िल्टर")}</button>
    <dialog ref={ref} className="filterSheet" aria-label={translate("Product filters", "उत्पाद फ़िल्टर")}><h2>{translate("Filters", "फ़िल्टर")}</h2><div className="catalogRefine">{children}</div>
    <button className="primary" onClick={()=>ref.current?.close()}>{translate("Show results", "नतीजे देखें")}</button></dialog></>;
}
function Pic({ src, alt }: { src?: string | null; alt: string }) {
  const { translate } = useStoreI18n();
  const [failed, setFailed] = useState("");
  const url = photo(src);
  return url && url !== failed ? (
    <img src={url} alt={alt} loading="lazy" onError={() => setFailed(url)} />
  ) : (
    <span className="noPhoto">
      <Package size={42} />{translate("Photo unavailable", "तस्वीर उपलब्ध नहीं है")}</span>
  );
}
function ProductImage({ src, name }: { src?: string; name: string }) {
  const { translate } = useStoreI18n();
  const [zoom, setZoom] = useState(false);
  return (
    <button
      className={"detailPic" + (zoom ? " zoomed" : "")}
      aria-label={zoom ? translate("Zoom out", "तस्वीर छोटी करें") : translate("Zoom product image", "उत्पाद की तस्वीर बड़ी करें")}
      aria-pressed={zoom}
      onClick={() => setZoom((v) => !v)}
      onPointerMove={(e) => {
        if (!zoom) return;
        const b = e.currentTarget.getBoundingClientRect();
        e.currentTarget.style.setProperty(
          "--focus",
          ((e.clientX - b.left) / b.width) * 100 +
            "% " +
            ((e.clientY - b.top) / b.height) * 100 +
            "%",
        );
      }}
    >
      <Pic src={src} alt={name} />
      <span className="zoomTool" aria-hidden="true">
        {zoom ? <Minus size={18} /> : <Plus size={18} />}
      </span>
    </button>
  );
}
function RetailPage({ title, children, onClose }: {
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  const { translate } = useStoreI18n();
  return (
    <main id="shopping-main" className="retailPage" tabIndex={-1} aria-label={title}>
      <button className="retailBack textBtn" onClick={onClose}><ArrowLeft size={16} aria-hidden="true" />{translate(" Continue shopping", " खरीदारी जारी रखें")}</button>
      {children}
    </main>
  );
}

function Modal({
  title,
  children,
  onClose,
  wide,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
}) {
  const { translate } = useStoreI18n();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    const prev = document.activeElement as HTMLElement;
    el.showModal();
    document.body.style.overflow = "hidden";
    return () => {
      el.close();
      document.body.style.overflow = "";
      prev?.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title === "product" ? translate("product", "उत्पाद") : title}
      className={(wide ? "sheet large" : "sheet") + (title === "product" ? " productPreview" : "")}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) {
          const r = ref.current.getBoundingClientRect();
          if (
            e.clientX < r.left ||
            e.clientX > r.right ||
            e.clientY < r.top ||
            e.clientY > r.bottom
          )
            onClose();
        }
      }}
    >
      {wide ? (
        <div className="sheetTop">
          <span className="mono">OHO / {title === "product" ? translate("PRODUCT", "उत्पाद") : title.toUpperCase()}</span>
          <button aria-label={translate("Close panel", "पैनल बंद करें")} onClick={onClose}>
            <X />
          </button>
        </div>
      ) : (
        // Bag, checkout, account, orders, tracking open as full pages with a page bar.
        <div className="sheetTop pageBar">
          <img src="/oho-logo.png" alt="OHO E-Bazar" width="96" height="46" />
          <button className="pageBack" onClick={onClose}>
            <ArrowLeft size={18} aria-hidden="true" /> {translate("Back to shop", "दुकान पर लौटें")}
          </button>
        </div>
      )}
      {children}
    </dialog>
  );
}
const HeadphoneModel = lazy(() => import("./HeadphoneModel"));
function Player() {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = host.current!;
    const video = document.createElement("video");
    Object.assign(video, {
      className: "studioFilm",
      src: "/media/shop/studio-loop.webm",
      poster: "/media/shop/studio-poster.webp",
      playsInline: true,
      controls: true,
      muted: true,
      loop: true,
    });
    root.append(video);
    let active = true;
    let player: { destroy: () => void } | undefined;
    void import("plyr")
      .then(({ default: Plyr }) => {
        if (active)
          player = new Plyr(video, {
            iconUrl: "/media/player/plyr.svg",
            blankVideo: "",
            controls: ["play", "progress", "current-time", "fullscreen"],
          });
      })
      .catch(() => {});
    return () => {
      active = false;
      video.pause();
      player?.destroy();
      root.replaceChildren();
    };
  }, []);
  return <div ref={host} />;
}
function Film() {
  const { translate } = useStoreI18n();
  const [mode, setMode] = useState("model");
  return (
    <>
      <h2>{translate("Sound studio", "साउंड स्टूडियो")}</h2>
      <div className="pills studioModes">
        <button
          className={mode === "film" ? "selected" : ""}
          onClick={() => setMode("film")}
        >{translate("Product film", "उत्पाद वीडियो")}</button>
        <button
          className={mode === "model" ? "selected" : ""}
          onClick={() => setMode("model")}
        >{translate("Explore in 3D", "3D में देखें")}</button>
      </div>
      {mode === "film" ? (
        <Player />
      ) : (
        <Suspense fallback={<p>{translate("Loading the 3D studio…", "3D स्टूडियो खुल रहा है…")}</p>}>
          <HeadphoneModel />
        </Suspense>
      )}
    </>
  );
}
// The 3D viewer (three.js) downloads only for products that have a .glb model.
const ProductModel = lazy(() => import("./ProductModel"));
const HomeCommunity = lazy(() => import("./HomeCommunity"));
const entry = new URLSearchParams(window.location.search);
const initialProductId =
  productIdFromPath(location.pathname) || entry.get("product");
const initialSample = studio.find(item => item._id === initialProductId);
const snapshot = document.querySelector("#initial-catalog")?.textContent;
const firstProducts: Product[] = snapshot ? JSON.parse(snapshot) : [];

/** The storefront. On the home page `intro` / `outro` carry the brand-story chapters around the catalog. */
export default function Shop({ intro, outro }: { intro?: ReactNode; outro?: ReactNode } = {}) {
  const { translate, lang, categoryName } = useStoreI18n();
  const [token, setToken] = useState(
    () => sessionStorage.getItem("oho.shop.session") || "",
  );
  // ?panel= opens a panel on arrival (/cart, /checkout, /account, /wallet, /orders map here); signed-out visitors sign in first.
  const entryPanel = (["bag", "checkout", "account", "wallet", "history"] as const).find((p) => p === entry.get("panel"));
  const [deliveryArea, setDeliveryArea] = useState<DeliveryArea | null>(null);
  const [showCartLogin, setShowCartLogin] = useState(false);
  const area = token && hasDeliveryArea(deliveryArea) ? deliveryArea : null;
  const areaParams = new URLSearchParams();
  if (area) {
    areaParams.set("catalogScope", "local");
    if (area.cityId) areaParams.set("cityId", area.cityId);
    else if (area.city) areaParams.set("city", area.city);
    if (area.subDistrictId) areaParams.set("subDistrictId", area.subDistrictId);
    else if (area.subDistrict) areaParams.set("subDistrict", area.subDistrict);
  }
  const catalogArea = areaParams.toString();
  useEffect(() => {
    if (!token) return;
    const ac = new AbortController();
    request<{ user: DeliveryArea }>("/user/auth/me", token, undefined, ac.signal)
      .then(r => {
        if (!ac.signal.aborted) {
          setDeliveryArea(r.data[0]?.user ?? null);
          if (hasDeliveryArea(r.data[0]?.user)) setPage(1);
        }
      })
      .catch(() => {});
    return () => ac.abort();
  }, [token]);
  const [panel, setPanel] = useState<Panel>(
      initialProductId
        ? "product"
        : entryPanel && !sessionStorage.getItem("oho.shop.session")
          ? "account"
          : (entryPanel ?? ""),
    ),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [cards, setCards] = useState<Product[]>([]),
    [cats, setCats] = useState<(Option & { image?: string })[]>(() =>
      JSON.parse(
        document.getElementById("initial-categories")?.textContent || "[]",
      ),
    ),
    [catalogState, setCatalogState] = useState<"loading" | "ready" | "offline">(
      "loading",
    );
  const [initialCatalogSettled, setInitialCatalogSettled] = useState(false);
  const [featured, setFeatured] = useState<Product[]>(
    () => featuredSelection(firstProducts),
  );
  useEffect(() => {
    const ac = new AbortController();
    request<Product>(
      "/public/products?limit=100&page=1&" + catalogArea,
      "",
      undefined,
      ac.signal,
    )
      .then((r) => {
        if (!ac.signal.aborted)
          setFeatured(featuredSelection(r.data));
      })
      .catch(() => {});
    return () => ac.abort();
  }, [catalogArea]);
  const [query, setQuery] = useState(entry.get("search") || ""),
    [category, setCategoryId] = useState(entry.get("category") || ""),
    [sort, setSort] = useState(entry.get("sort") || ""),
    [page, setPage] = useState(
      Math.max(1, parseInt(entry.get("page") || "1", 10) || 1),
    ),
    [pages, setPages] = useState(1),
    [again, setAgain] = useState(0);
  const {
    favorites,
    toggleSaved,
    wishlistError,
    retryWishlist,
    wishlistLoading,
  } = useWishlist(token);
  const [onlySaved, setOnlySaved] = useState(entry.get("saved") === "1");
  const [maxPrice, setMaxPrice] = useState(entry.get("maxPrice") || "");
  const [minRating, setMinRating] = useState(entry.get("minRating") || "");
  const [subCategory, setSubCategory] = useState(
    entry.get("subCategory") || "",
  );
  const [seller, setSeller] = useState(entry.get("vendor") || "");
  const [children, setChildren] = useState<Option[]>([]);
  const [totalProducts, setTotalProducts] = useState<number>();
  const [showAllStudio, setShowAllStudio] = useState(false);
  function setCategory(id: string) {
    setCategoryId(id);
    setSubCategory("");
  }
  useEffect(() => {
    setChildren([]);
    if (!category) return;
    const ac = new AbortController();
    request<Option>(
      "/public/sub-categories?category=" +
        encodeURIComponent(category) +
        "&mode=ecom&limit=100",
      "",
      undefined,
      ac.signal,
    )
      .then((r) => {
        if (!ac.signal.aborted) setChildren(r.data);
      })
      .catch(() => {});
    return () => ac.abort();
  }, [category]);
  const purchaseNow = useRef(false);
  const [viewed, setViewed] = useState<Product[]>(() => {
    try {
      const rows = JSON.parse(
        sessionStorage.getItem("oho.shop.viewed") || "[]",
      );
      return Array.isArray(rows)
        ? rows
            .filter(
              (p) => typeof p?._id === "string" && typeof p.name === "string",
            )
            .slice(0, 6)
        : [];
    } catch {
      return [];
    }
  });
  useEffect(() => {
    if (panel) return;
    const url = new URL(location.href);
    for (const [key, value] of Object.entries({
      search: query,
      category,
      subCategory,
      vendor: seller,
      sort,
      maxPrice,
      minRating,
      page: page > 1 ? String(page) : "",
    })) {
      if (value) url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    }
    history.replaceState(null, "", url);
  }, [
    query,
    category,
    subCategory,
    seller,
    sort,
    maxPrice,
    minRating,
    page,
    panel,
  ]);
  const [bagNotice, setBagNotice] = useState("");
  const [shareMessage, setShareMessage] = useState("");
  const [deliveryNote, setDeliveryNote] = useState("");
  const deliveryCheck = useRef<AbortController | null>(null);
  useEffect(() => () => deliveryCheck.current?.abort(), []);
  const catalogReturn = useRef(
    initialProductId || entryPanel
      ? "/shop#catalog"
      : location.pathname + location.search + location.hash,
  );
  const [product, setProduct] = useState<Product | null>(
      initialSample ?? (initialProductId ? { _id: initialProductId, name: "" } : null),
    ),
    [sku, setSku] = useState(""),
    [imageIndex, setImageIndex] = useState(0),
    [units, setUnits] = useState(1),
    [detailState, setDetailState] = useState(initialSample ? "preview" : ""),
    [detailRetry, setDetailRetry] = useState(0);
  const [fullProductPage, setFullProductPage] = useState(!!initialProductId);
  const [lines, setLines] = useState<Line[]>([]),
    [totals, setTotals] = useState(empty),
    [cartReady, setCartReady] = useState(false),
    [cartRetry, refresh] = useState(0);
  const [trackingId, setTrackingId] = useState(""),
    [receipt, setReceipt] = useState(""),
    [orders, setOrders] = useState<HistoryRow[] | null>(null),
    [afterSignIn, setAfterSignIn] = useState<"account" | "history" | "bag" | "wallet" | "product">(
      entryPanel === "history" ? "history" : entryPanel === "wallet" ? "wallet" : entryPanel === "checkout" || entryPanel === "bag" ? "bag" : "account",
    ),
    [replace, setReplace] = useState(false);
  const [orderRetry, retryOrders] = useState(0);
  const checkoutInFlight = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (
      !initialProductId &&
      (entry.has("category") || location.hash === "#catalog")
    )
      document
        .getElementById("catalog")
        ?.scrollIntoView({ behavior: "instant" });
  }, []);
  function open(p: Panel) {
    if (p !== "product") pendingQuickAdd.current = "";
    setError("");
    setShowCartLogin(false);
    setReplace(false);
    if (
      p !== "product" &&
      (productIdFromPath(location.pathname) ||
        new URLSearchParams(location.search).has("product"))
    ) {
      history.replaceState(null, "", catalogReturn.current);
    }
    if (p !== "bag") setBagNotice("");
    const path = panelRoutes[p as keyof typeof panelRoutes];
    if (path && location.pathname !== path) history.pushState(null, "", path);
    if (!p && pageLabels[panel]) history.replaceState(null, "", catalogReturn.current);
    setPanel(p);
  }
  function close() {
    if (!lock.current && !checkoutInFlight.current) {
      const url = new URL(location.href);
      url.searchParams.delete("product");
      url.searchParams.delete("panel");
      history.replaceState(null, "", url);
      open("");
    }
  }
  function openAccount(destination: typeof afterSignIn) {
    setAfterSignIn(destination);
    open(token ? destination : "account");
  }
  function browse() {
    document.querySelector("#catalog")?.scrollIntoView({
      behavior: window.matchMedia("(prefers-reduced-motion:reduce)").matches
        ? "instant"
        : "smooth",
    });
  }
  useEffect(() => {
    const ac = new AbortController();
    const load = () => request<Option & { image?: string }>(
      "/public/categories?mode=ecom&limit=100&includeEmpty=false&" + catalogArea,
      "",
      undefined,
      ac.signal,
    )
      .then((r) => {
        if (ac.signal.aborted) return;
        setCats(r.data);
        setCategoryId(value => r.data.some(item => item._id === value) ? value : "");
      })
      .catch(() => {});
    void load();
    window.addEventListener("focus", load);
    return () => { ac.abort(); window.removeEventListener("focus", load); };
  }, [again, catalogArea]);
  useEffect(() => {
    const ac = new AbortController();
    let active = true;
    const timer = setTimeout(
      () => {
        setCatalogState("loading");
        const q = new URLSearchParams({
          page: String(page),
          limit: "12",
          search: query.trim(),
          category,
          subCategory,
          vendor: seller,
          sort,
          maxPrice,
          minRating,
        });
        for (const [key, value] of new URLSearchParams(catalogArea)) q.set(key, value);
        request<Product>(
          "/public/products?" + q,
          "",
          undefined,
          AbortSignal.any([ac.signal, AbortSignal.timeout(6500)]),
        )
          .then((r) => {
            if (active) {
              setCards(r.data);
              setPages(r.pagination?.pages ?? 1);
              setTotalProducts(r.pagination?.total);
              setCatalogState("ready");
              setInitialCatalogSettled(true);
            }
          })
          .catch(() => {
            if (active) {
              setCatalogState("offline");
              setInitialCatalogSettled(true);
              setCards([]);
              setPages(1);
            }
          });
      },
      query ? 220 : 0,
    );
    return () => {
      active = false;
      clearTimeout(timer);
      ac.abort();
    };
  }, [
    query,
    category,
    subCategory,
    seller,
    page,
    sort,
    again,
    maxPrice,
    minRating,
    catalogArea,
  ]);
  useEffect(() => {
    function expired() {
      sessionStorage.removeItem("oho.shop.session");
      setToken("");
      setDeliveryArea(null);
      setLines([]);
      setTotals(empty);
      setAfterSignIn("account");
      setPanel("account");
      setError("Your session ended. Please sign in again.");
    }
    window.addEventListener("shop-session-expired", expired);
    return () => window.removeEventListener("shop-session-expired", expired);
  }, []);
  useEffect(() => {
    let active = true;
    setCartReady(false);
    if (!token) {
      setLines([]);
      setTotals(empty);
      return;
    }
    request<Line>("/user/cart", token)
      .then((r) => {
        if (active) {
          setLines(r.data);
          setTotals(r.summary ?? empty);
          setCartReady(true);
        }
      })
      .catch((e) => active && setError(e.message));
    return () => {
      active = false;
    };
  }, [token, cartRetry]);
  const pid = product?._id;
  useEffect(() => {
    if (!pid || studio.some(item => item._id === pid)) return;
    let active = true;
    setDetailState("loading");
    request<Product>("/public/product-detail/" + pid)
      .then((r) => {
        if (!active) return;
        const p = r.data[0];
        if (!p) throw Error("This product is unavailable.");
        setProduct(p);
        setViewed((previous) => {
          const snapshot = {
            _id: p._id,
            name: p.name,
            thumbnail: p.thumbnail,
            price: p.price,
          };
          const list = [
            snapshot,
            ...previous.filter((item) => item._id !== p._id),
          ].slice(0, 6);
          try {
            sessionStorage.setItem("oho.shop.viewed", JSON.stringify(list));
          } catch {
            /* In-memory history */
          }
          return list;
        });
        setUnits(Math.max(1, p.moq ?? 1));
        setSku(p.combinations?.find((c) => c.stock > 0)?.sku ?? "");
        setDetailState("ready");
      })
      .catch((e) => active && setDetailState(e.message));
    return () => {
      active = false;
    };
  }, [pid, detailRetry]);
  useEffect(() => {
    if (panel !== "history" || !token) return;
    let active = true;
    setOrders(null);
    request<HistoryRow>("/user/order-history", token)
      .then((r) => active && setOrders(r.data))
      .catch((e) => active && setError(e.message));
    return () => {
      active = false;
    };
  }, [panel, token, orderRetry]);
  function inspect(p: Product) {
    pendingQuickAdd.current = "";
    deliveryCheck.current?.abort();
    setDeliveryNote("");
    setShareMessage("");
    if (
      !productIdFromPath(location.pathname) &&
      !new URLSearchParams(location.search).has("product")
    )
      catalogReturn.current =
        location.pathname + location.search + location.hash;
    setFullProductPage(false);
    setProduct(p);
    setDetailState(p._id.startsWith("studio-") ? "preview" : "loading");
    setDetailRetry((v) => v + 1);
    setImageIndex(0);
    setUnits(1);
    setSku("");
    open("product");
  }
  useEffect(() => {
    const current =
      panel === "product" && detailState === "ready" ? product : null;
    window.dispatchEvent(new CustomEvent("oho-product", { detail: current }));
  }, [panel, product, detailState]);
  function inspectLink(event: React.MouseEvent<HTMLAnchorElement>, p: Product) {
    if (
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      event.button !== 0
    )
      return;
    event.preventDefault();
    inspect(p);
  }
  async function task(fn: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setError("");
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  async function reloadCart(session = token) {
    setCartReady(false);
    const r = await request<Line>("/user/cart", session);
    setLines(r.data);
    setTotals(r.summary ?? empty);
    setCartReady(true);
  }
  const [cardNotice, setCardNotice] = useState("");
  const [cardError, setCardError] = useState("");
  const pendingQuickAdd = useRef("");
  useEffect(() => {
    if (panel !== "product" || detailState !== "ready" || !pendingQuickAdd.current || product?._id !== pendingQuickAdd.current) return;
    pendingQuickAdd.current = "";
    if (!token && product.variantType !== "multi") setShowCartLogin(true);
  }, [panel, detailState, product, token]);
  function quickAdd(p: Product, direction = 1) {
    if (!token) { inspect(p); pendingQuickAdd.current = p._id; return; }
    if (!area) { open("area"); return; }
    if (p.variantType === "multi") { inspect(p); return; }
    void task(async () => {
      setCardNotice(""); setCardError("");
      try {
        const response = await request<Product>("/public/product-detail/" + p._id);
        const fresh = response.data[0];
        if (!fresh) throw Error(translate("This product is unavailable.", "यह उत्पाद उपलब्ध नहीं है।"));
        if (fresh.variantType === "multi") { inspect(fresh); return; }
        const current = await request<Line>("/user/cart", token);
        const line = current.data.find((item) => item.productId === fresh._id && !item.variantSku);
        if (direction > 0 && current.data.some((item) => (item.vendor?._id || "") !== (fresh.vendor?._id || ""))) {
          inspect(fresh); setReplace(true); return;
        }
        const minimum = Math.max(1, fresh.moq || 1);
        const next = direction > 0 ? (line?.quantity || 0) + (line ? 1 : minimum)
          : Math.max(0, (line?.quantity || 0) - 1);
        const quantity = direction < 0 && next < minimum ? 0 : next;
        if (direction > 0 && (fresh.inStock === false || (fresh.stock !== undefined && quantity > fresh.stock))) {
          throw Error(translate("The requested quantity is out of stock.", "माँगी गई मात्रा स्टॉक में नहीं है।"));
        }
        await request("/user/cart-add/" + fresh._id, token, { quantity, variantSku: "" });
        try { await reloadCart(); }
        catch { setCardError(translate("Cart updated. Open your cart to reload its latest quantities.", "कार्ट अपडेट हो गया। नई मात्रा देखने के लिए बैग खोलें।")); return; }
        setCardNotice(quantity ? translate(`${fresh.name}: ${quantity} in your cart`, `${fresh.name}: आपके बैग में ${quantity}`)
          : translate("Item removed from your cart.", "उत्पाद आपके बैग से हटा दिया गया।"));
      } catch (e) { setCardError((e as Error).message); }
    });
  }
  function add(now = false) {
    if (!product) return;
    purchaseNow.current = now;
    if (!token) {
      if (now) openAccount("product");
      else setShowCartLogin(true);
      return;
    }
    if (!area) { open("area"); return; }
    void task(() => addSignedIn(token));
  }
  async function addSignedIn(session: string) {
    if (!product) return;
    const current = await request<Line>("/user/cart", session);
    if (
      !replace &&
      current.data.some(
        (l) => (l.vendor?._id ?? "") !== (product.vendor?._id ?? ""),
      )
    ) {
      setReplace(true);
      return;
    }
    const line = current.data.find(
      (l) => l.productId === product._id && l.variantSku === sku,
    );
    const origin = document.querySelector<HTMLImageElement>(
      ".retailPage .detailPic img",
    );
    const from = origin?.getBoundingClientRect();
    const thumbnail = origin?.currentSrc;
    await request("/user/cart-add/" + product._id, session, {
      quantity: (line?.quantity ?? 0) + units,
      variantSku: sku,
    });
    try {
      await reloadCart(session);
    } catch {
      open("bag");
      setError(
        "Your item was added. Reload your cart to see the current total.",
      );
      return;
    }
    if (!purchaseNow.current && from && thumbnail) {
      const target = document
        .querySelector(".bagButton")
        ?.getBoundingClientRect();
      if (target && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
        const img = document.createElement("img");
        img.alt = "";
        img.className = "cartFlight";
        img.src = thumbnail;
        img.setAttribute("popover", "manual");
        if (typeof img.showPopover === "function") {
          document.body.append(img);
          img.showPopover();
          const x = from.x + from.width / 2 - 27,
            y = from.y + from.height / 2 - 27,
            tx = target.x + target.width / 2 - 27,
            ty = target.y + target.height / 2 - 27;
          const flight = img.animate(
            [
              { transform: `translate(${x}px,${y}px)` },
              {
                transform: `translate(${(x + tx) / 2}px,${Math.min(y, ty) - 22}px) scale(.75) rotate(-10deg)`,
                offset: 0.65,
              },
              {
                transform: `translate(${tx}px,${ty}px) scale(.16)`,
                opacity: 0.2,
              },
            ],
            { duration: 440, easing: "ease-out" },
          );
          flight.finished.finally(() => img.remove());
        }
      }
    }
    setBagNotice(units + " × " + product.name + " added to your cart");
    open(purchaseNow.current ? "checkout" : "bag");
  }
  function change(l: Line, q: number) {
    void task(async () => {
      await request("/user/cart-add/" + l.productId, token, {
        variantSku: l.variantSku,
        quantity: q,
      });
      await reloadCart();
    });
  }
  const variant = product?.combinations?.find((v) => v.sku === sku);
  const stock = variant?.stock ?? product?.stock;
  const available =
    detailState === "ready" &&
    product?.inStock !== false &&
    (product?.variantType !== "multi" || !!variant) &&
    (stock === undefined || stock >= units);
  const images = [
    ...new Set(
      [
        ...(variant?.images ?? []),
        ...(product?.gallery ?? []),
        product?.thumbnail || product?.image,
      ].filter((v): v is string => !!v),
    ),
  ];
  const offline = catalogState === "offline";
  const collection = onlySaved
    ? favorites.filter((p) =>
        p.name.toLowerCase().includes(query.toLowerCase()),
      )
    : cards;
  const totalQty = lines.reduce((n, l) => n + l.quantity, 0);
  const savedNavigationPending = useRef(false);
  function showSaved() {
    const nextSaved = panel ? true : !onlySaved;
    savedNavigationPending.current = true;
    open("");
    setOnlySaved(nextSaved);
    setQuery("");
    setCategory("");
    setPage(1);
    history.replaceState(null, "", nextSaved ? "/shop?saved=1#catalog" : "/shop#catalog");
  }
  useEffect(() => {
    if (panel || !savedNavigationPending.current) return;
    savedNavigationPending.current = false;
    document.getElementById("catalog")?.scrollIntoView({ behavior: "instant" });
  }, [panel, onlySaved]);
  const pageTitle = pageLabels[panel];
  const pageLabel = panel === "product" && !fullProductPage ? undefined : pageTitle ? translate(...pageTitle) : undefined;
  const isFullPage = Boolean(pageLabel);
  useEffect(() => {
    if (!isFullPage) return;
    window.scrollTo({ top: 0, behavior: "instant" });
    document.querySelector<HTMLElement>(".retailPage")?.focus({ preventScroll: true });
  }, [isFullPage, panel, pid]);

  useEffect(() => {
    const restoreRoute = () => location.reload();
    window.addEventListener("popstate", restoreRoute);
    return () => window.removeEventListener("popstate", restoreRoute);
  }, []);

  const PanelFrame = pageLabel ? RetailPage : Modal;
  return (
    <MotionConfig reducedMotion="user">
      <div className={"store" + (intro && !pageLabel ? "" : " retailStore")} id="storefront-top" lang={lang}>
        <ShopNavigation
          categories={cats}
          quantity={totalQty}
          catalogArea={catalogArea}
          signedIn={!!token}
          catalogHref={pageLabel || location.pathname === "/reels" ? "/shop#catalog" : "#catalog"}
          savedCount={favorites.length}
          savedActive={onlySaved}
          onCatalog={(categoryId, search) => {
            if (pageLabel || location.pathname === "/reels") {
              const filters = new URLSearchParams();
              if (categoryId) filters.set("category", categoryId);
              if (search) filters.set("search", search);
              location.assign("/shop" + (filters.size ? "?" + filters : "") + "#catalog");
              return;
            }
            setCategory(categoryId);
            setSeller("");
            setQuery(search);
            setMaxPrice("");
            setMinRating("");
            setOnlySaved(false);
            setPage(1);
            browse();
          }}
          onProduct={inspect}
          onSaved={showSaved}
          onAccount={() => openAccount("account")}
          onWallet={() => openAccount("wallet")}
          onOrders={() => openAccount("history")}
          onBag={() => open("bag")}
        />
        {location.pathname === "/reels" ? <ShopReels /> : !pageLabel && <main id="shopping-main">
          {!intro && <CommerceIntro onBrowse={browse} onSearch={(value) => { setQuery(value); setPage(1); browse(); }} />}
          {intro}
          <ShopBanners token={token} areaParams={catalogArea} city={area?.city} />
          {intro && <Hero
            deferPhotos
            products={featured}
            onProduct={inspect}
            onStudio={() => open("film")}
          />}
          {cats.length > 0 && (
            <section
              id="departments"
              className="departmentWalk"
              aria-label="Shop by category"
            >
              <div className="departmentHead">
                <h2>{translate("Shop by category", "श्रेणी के अनुसार खरीदें")}</h2>
                <a
                  href="#catalog"
                  onClick={() => {
                    setCategory("");
                    setQuery("");
                    setOnlySaved(false);
                    setPage(1);
                  }}
                >{translate("All products", "सभी उत्पाद")}<ArrowUpRight size={16} />
                </a>
              </div>
              <div className="departmentRail categoryGrid">
                {cats.map((c) => (
                  <button
                    key={c._id}
                    onClick={() => {
                      setCategory(c._id);
                      setOnlySaved(false);
                      setQuery("");
                      setPage(1);
                      browse();
                    }}
                  >
                    <DepartmentArt key={c.image || c._id} name={c.name} image={c.image} />
                    <span>{categoryName(c.name)}</span>
                  </button>
                ))}
              </div>
            </section>
          )}
          <AllIndiaSection />
          <ul className="trustStrip" aria-label="Why shop with OHO E-Bazar">
            <li><Banknote aria-hidden="true" /><span><b>{translate("Cash on delivery", "कैश ऑन डिलीवरी")}</b>{translate("Pay when it arrives", "डिलीवरी पर भुगतान करें")}</span></li>
            <li><ShieldCheck aria-hidden="true" /><span><b>{translate("Secure payments", "सुरक्षित भुगतान")}</b>{translate("UPI, cards and net banking", "UPI, कार्ड और नेट बैंकिंग")}</span></li>
            <li><Store aria-hidden="true" /><span><b>{translate("Local sellers", "स्थानीय विक्रेता")}</b>{translate("Shops from your own city", "आपके अपने शहर की दुकानें")}</span></li>
            <li><Truck aria-hidden="true" /><span><b>{translate("Track every order", "हर ऑर्डर की जानकारी")}</b>{translate("From shop to doorstep", "दुकान से आपके दरवाज़े तक")}</span></li>
          </ul>
          <section className="catalog" id="catalog">
            {token && (
              <p className="catalogArea">
                {area ? `${translate("Shopping in", "खरीदारी का क्षेत्र")} ${[area.subDistrict, area.city].filter(Boolean).join(", ") || translate("your delivery area", "आपका डिलीवरी क्षेत्र")}` : translate("Choose a delivery area to see local products.", "स्थानीय उत्पाद देखने के लिए डिलीवरी क्षेत्र चुनें।")}
                {" "}<button className="textBtn" onClick={() => open("area")}>{area ? translate("Change area", "क्षेत्र बदलें") : translate("Choose area", "क्षेत्र चुनें")}</button>
              </p>
            )}
            <div className="catalogTitle">
              <div>
                <h2>
                  {onlySaved
                    ? translate("Saved products", "सहेजे उत्पाद")
                    : query.trim()
                      ? translate("Search results", "खोज के नतीजे")
                      : category ? categoryName(cats.find((c) => c._id === category)?.name || "") : translate("All products", "सभी उत्पाद")}
                </h2>
              </div>
              <label className="searchBox">
                <Search size={18} aria-hidden="true" />
                <input
                  ref={input}
                  placeholder={translate("Search products", "उत्पाद खोजें")}
                  aria-label={translate("Search products", "उत्पाद खोजें")}
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setPage(1);
                  }}
                />
                {query && (
                  <button
                    type="button"
                    className="searchBoxClear"
                    aria-label={translate("Clear search", "खोज साफ़ करें")}
                    onClick={() => {
                      setQuery("");
                      setPage(1);
                      input.current?.focus();
                    }}
                  >
                    <X size={16} aria-hidden="true" />
                  </button>
                )}
              </label>
            </div>
            <div className="filters">
              <div className="pills">
                <button
                  className={!category && !onlySaved ? "selected" : ""}
                  onClick={() => {
                    setOnlySaved(false);
                    setCategory("");
                    setPage(1);
                  }}
                >{translate("All products", "सभी उत्पाद")}</button>
                {cats.map((c) => (
                  <button
                    key={c._id}
                    className={category === c._id ? "selected" : ""}
                    onClick={() => {
                      setCategory(c._id);
                      setOnlySaved(false);
                      setPage(1);
                    }}
                  >
                    {categoryName(c.name)}
                  </button>
                ))}
              </div>
              {!onlySaved && !offline && (
                <label className="sort">
                  <SlidersHorizontal size={15} />
                  <select
                    aria-label={translate("Sort products", "उत्पादों का क्रम चुनें")}
                    value={sort}
                    onChange={(e) => {
                      setSort(e.target.value);
                      setPage(1);
                    }}
                  >
                    <option value="">{translate("Newest", "सबसे नए")}</option>
                    <option value="price_asc">{translate("Price: low to high", "कीमत: कम से ज़्यादा")}</option>
                    <option value="price_desc">{translate("Price: high to low", "कीमत: ज़्यादा से कम")}</option>
                    <option value="name_asc">{translate("Name: A to Z", "नाम: A से Z")}</option>
                  </select>
                </label>
              )}
            </div>
            {!onlySaved && (
              <CatalogFilters>
                {children.length > 0 && (
                  <label>{translate("Subcategory", "उपश्रेणी")}{" "}
                    <select
                      value={subCategory}
                      onChange={(e) => {
                        setSubCategory(e.target.value);
                        setPage(1);
                      }}
                    >
                      <option value="">{translate("All subcategories", "सभी उपश्रेणियाँ")}</option>
                      {children.map((c) => (
                        <option key={c._id} value={c._id}>
                          {categoryName(c.name)}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <label>{translate("Price range", "कीमत की सीमा")}{" "}
                  <select
                    aria-label={translate("Maximum price", "अधिकतम कीमत")}
                    value={maxPrice}
                    onChange={(e) => {
                      setMaxPrice(e.target.value);
                      setPage(1);
                    }}
                  >
                    <option value="">{translate("Any price", "कोई भी कीमत")}</option>
                    {[500, 1000, 2000, 5000].map((n) => (
                      <option key={n} value={n}>{translate("Up to ", "")}{currency(n)}{translate("", " तक")}
                      </option>
                    ))}
                  </select>
                </label>
                <label>{translate("Rating", "रेटिंग")}{" "}
                  <select
                    aria-label={translate("Minimum rating", "न्यूनतम रेटिंग")}
                    value={minRating}
                    onChange={(e) => {
                      setMinRating(e.target.value);
                      setPage(1);
                    }}
                  >
                    <option value="">{translate("All ratings", "सभी रेटिंग")}</option>
                    <option value="4">{translate("4 stars & up", "4 स्टार और अधिक")}</option>
                    <option value="3">{translate("3 stars & up", "3 स्टार और अधिक")}</option>
                  </select>
                </label>
                {seller && (
                  <button
                    onClick={() => {
                      setSeller("");
                      setPage(1);
                    }}
                  >{translate("Remove seller filter ×", "विक्रेता का फ़िल्टर हटाएँ ×")}</button>
                )}
                {(minRating ||
                  maxPrice ||
                  subCategory ||
                  category ||
                  query ||
                  sort ||
                  seller) && (
                  <button
                    onClick={() => {
                      setCategory("");
                      setSeller("");
                      setQuery("");
                      setSort("");
                      setMinRating("");
                      setMaxPrice("");
                      setPage(1);
                    }}
                  >{translate("Clear filters", "फ़िल्टर हटाएँ")}</button>
                )}
                {catalogState === "ready" && totalProducts !== undefined && (
                  <small aria-live="polite">
                    {totalProducts}{" "}
                    {totalProducts === 1 ? translate("product", "उत्पाद") : translate("products", "उत्पाद")}
                  </small>
                )}
              </CatalogFilters>
            )}
            {wishlistError && (
              <p role="alert">
                {wishlistError}{" "}
                <button onClick={retryWishlist}>{translate("Reload saved products", "सहेजे उत्पाद फिर लाएँ")}</button>
              </p>
            )}
            {onlySaved && wishlistLoading && (
              <p role="status">{translate("Loading saved products…", "सहेजे उत्पाद लोड हो रहे हैं…")}</p>
            )}
            {offline && !onlySaved && (
              <div className="notice">{translate("The live catalog could not load.", "उत्पाद सूची लोड नहीं हो सकी।")}{" "}
                <button onClick={() => setAgain((v) => v + 1)}>{translate("Retry", "फिर कोशिश करें")}</button>
              </div>
            )}
            {cardNotice ? <p className="catalogCartNotice" role="status">{cardNotice}</p> : null}
            {cardError ? <p className="catalogCartNotice catalogCartNotice--error" role="alert">{cardError}</p> : null}
            {catalogState === "loading" && !onlySaved ? (
              <div className="grid" aria-label="Loading products">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="skeleton" />
                ))}
              </div>
            ) : (
              <div className="grid">
                {collection.map((p, i) => {
                  const off = p.price != null && p.mrp != null && p.mrp > p.price ? Math.round((1 - p.price / p.mrp) * 100) : 0;
                  const options = p.variantType === "multi";
                  const cardQuantity = lines.filter((line) => line.productId === p._id).reduce((sum, line) => sum + line.quantity, 0);
                  return (
                  <article key={p._id} className={"card tone" + (i % 4)} style={{ "--product-delay": `${Math.min(i, 5) * 35}ms` } as CSSProperties}>
                    <div className="cardArt">
                      {off >= 5 && <span className="cardBadge">{off}{translate("% off", "% छूट")}</span>}
                      <button
                        onClick={() => inspect(p)}
                        aria-label={translate("View ", "देखें ") + p.name}
                      >
                        <Pic src={p.thumbnail || p.image} alt={p.name} />
                      </button>
                      <button
                        className="save"
                        aria-label={translate("Save ", "सहेजें ") + p.name}
                        aria-pressed={favorites.some((x) => x._id === p._id)}
                        onClick={() => toggleSaved(p)}
                      >
                        <Heart
                          size={16}
                          fill={
                            favorites.some((x) => x._id === p._id)
                              ? "currentColor"
                              : "none"
                          }
                        />
                      </button>
                    </div>
                    <small className="cardCategory">{p.category?.name ? categoryName(p.category.name) : translate("Shop", "खरीदारी")}</small>
                    <a
                      className="cardName"
                      href={productPath(p)}
                      onClick={(event) => inspectLink(event, p)}
                    >
                      {p.name}
                    </a>
                    {p.rating != null && !!p.ratingCount && (
                      <small className="cardRating">
                        <span aria-hidden="true">★</span> {p.rating.toFixed(1)}{" "}
                        <span className="cardRatingCount">({p.ratingCount})</span>
                        <span className="sr-only">{translate(" out of 5", " 5 में से")}</span>
                      </small>
                    )}
                    <div className="cardBottom">
                      <span className="cardPrice">
                        {currency(p.price)}
                        {off > 0 && <del>{currency(p.mrp)}</del>}
                        {off > 0 && <span className="cardOff">{off}{translate("% off", "% छूट")}</span>}
                      </span>
                    </div>
                    {cardQuantity > 0 && !options ? <div className="cardCartQuantity" aria-label={translate("Cart quantity for ", "कार्ट में मात्रा: ") + p.name}>
                      <button type="button" disabled={busy || !cartReady} aria-label={translate("Decrease quantity: ", "मात्रा घटाएँ: ") + p.name} onClick={() => quickAdd(p, -1)}><Minus size={17} aria-hidden="true" /></button>
                      <span className="cardCartQuantity__value" role="status" aria-live="polite"><ShoppingBag size={15} aria-hidden="true" /><strong>{cardQuantity}</strong><span>{translate("added", "जोड़े गए")}</span></span>
                      <button type="button" disabled={busy || !cartReady || p.inStock === false || (p.stock !== undefined && cardQuantity >= p.stock)} aria-label={translate("Increase quantity: ", "मात्रा बढ़ाएँ: ") + p.name} onClick={() => quickAdd(p)}><Plus size={17} aria-hidden="true" /></button>
                    </div> : <button
                      className="cardAdd"
                      disabled={p.inStock === false || busy || (!!token && !cartReady)}
                      aria-label={(p.inStock === false ? translate("Out of stock: ", "स्टॉक में नहीं है: ") : options ? translate("Choose options for ", "विकल्प चुनें ") : translate("Add to cart: ", "कार्ट में जोड़ें: ")) + p.name}
                      onClick={() => quickAdd(p)}
                    >
                      {p.inStock !== false && (options ? <SlidersHorizontal size={17} aria-hidden="true" /> : <ShoppingBag size={17} aria-hidden="true" />)}
                      {p.inStock === false ? translate("Out of stock", "स्टॉक में नहीं है") : options ? translate("Choose options", "विकल्प चुनें") : translate("Add to cart", "कार्ट में जोड़ें")}
                    </button>}
                    {options && cardQuantity > 0 ? <small className="cardCartVariantCount">{translate(`${cardQuantity} in your cart`, `आपके बैग में ${cardQuantity}`)}</small> : null}
                  </article>
                  );
                })}
              </div>
            )}
            {catalogState !== "loading" &&
              (!offline || onlySaved) &&
              !collection.length &&
              !(onlySaved && (wishlistLoading || wishlistError)) && (
                <p className="empty">
                  {onlySaved
                    ? translate("Save a product with the heart to find it here.", "पसंदीदा उत्पाद यहाँ देखने के लिए दिल वाले बटन से सहेजें।")
                    : translate("No products match this selection.", "इस चयन के लिए कोई उत्पाद नहीं मिला।")}
                </p>
              )}
            {!onlySaved && pages > 1 && (
              <div className="pager">
                <button disabled={page === 1} onClick={() => setPage(page - 1)}>{translate("Previous", "पिछला")}</button>
                {page} / {pages}
                <button
                  disabled={page >= pages}
                  onClick={() => setPage(page + 1)}
                >{translate("Next", "अगला")}</button>
              </div>
            )}
          </section>
          {!token && studio.length > 0 && <section id="studio-collection" className="sampleShelf" aria-labelledby="sample-heading">
            <h2 id="sample-heading">{translate("Studio previews", "स्टूडियो प्रीव्यू")}</h2>
            <p>{translate("Browse ", "देखें ")}{studio.length}{translate(" sample products. Available for preview only.", " नमूना उत्पाद। प्रीव्यू के लिए उपलब्ध।")}</p>
            <div className="sampleGrid" id="studio-preview-products">
              {(showAllStudio ? studio : studio.slice(0, 6)).map(item => (
                <a key={item._id} href={productPath(item)} onClick={event => inspectLink(event, item)}>
                  <Pic src={item.thumbnail} alt="" />
                  <strong>{item.name}</strong>
                </a>
              ))}
            </div>
            {studio.length > 6 && <button className="textBtn" aria-expanded={showAllStudio} aria-controls="studio-preview-products" onClick={() => setShowAllStudio(value => !value)}>{showAllStudio ? "Show fewer previews" : "Explore all " + studio.length + " previews"} <ChevronRight size={16} aria-hidden="true" /></button>}
          </section>}
          {featured.some((p) => p.vendor?._id) && (
            <section className="sellerShelf">
              <h2>{translate("Shop by seller", "विक्रेता के अनुसार खरीदें")}</h2>
              <div>
                {Array.from(
                  new Map(
                    featured
                      .filter((p) => p.vendor?._id)
                      .map((p) => [p.vendor!._id, p.vendor!]),
                  ).values(),
                ).map((v) => (
                  <a
                    key={v._id}
                    href={
                      "/shop?vendor=" + encodeURIComponent(v._id) + "#catalog"
                    }
                  >
                    {v.name}
                    <ArrowUpRight size={16} />
                  </a>
                ))}
              </div>
            </section>
          )}
          {!!viewed.length && (
            <section className="recentShelf" aria-label="Recently viewed">
              <h2>{translate("Recently viewed", "हाल ही में देखे गए")}</h2>
              <div className="recentShelfGrid">
                {viewed.map((item) => (
                  <a
                    key={item._id}
                    title={item.name}
                    href={productPath(item)}
                    onClick={(e) => inspectLink(e, item)}
                  >
                    <Pic src={item.thumbnail} alt="" />
                    <span>{item.name}</span>
                    <ArrowUpRight className="recentShelfArrow" size={18} aria-hidden="true" />
                  </a>
                ))}
              </div>
            </section>
          )}
          {outro}
          {!intro && location.pathname === "/" && initialCatalogSettled && (
            <Suspense fallback={null}><HomeCommunity /></Suspense>
          )}
        </main>}
        {panel && (
          <PanelFrame
            key={panel}
            title={pageLabel || panel}
            wide={panel === "product" || panel === "film"}
            onClose={close}
          >
            {error && panel !== "history" && (
              <p className="notice" role="alert">
                {error}
              </p>
            )}
            {panel === "film" && <Film />}
            {panel === "product" && product && (
              <div className="detail">
                <div className="productVisual">
                  {fullProductPage && product.model3d && (
                    <Suspense fallback={<p className="reviewsNote">{translate("Loading 3D view…", "3D व्यू लोड हो रहा है…")}</p>}>
                      <ProductModel src={photo(product.model3d) || product.model3d} name={product.name} poster={images[0]} />
                    </Suspense>
                  )}
                  <ProductStudio
                    key={pid}
                    name={product.name}
                    images={images}
                    index={imageIndex}
                    onSelect={setImageIndex}
                  >
                    <ProductImage
                      key={images[imageIndex] || pid}
                      src={images[imageIndex] || images[0]}
                      name={product.name}
                    />
                  </ProductStudio>
                  {fullProductPage && <div className="thumbs">
                    {images.length > 1 &&
                      images.map((img, i) => (
                        <button
                          key={img}
                          aria-label={"Product image " + (i + 1)}
                          aria-pressed={i === imageIndex}
                          onClick={() => setImageIndex(i)}
                        >
                          <Pic src={img} alt="" />
                        </button>
                      ))}
                  </div>}
                  {fullProductPage && product.videos?.map((v) => (
                    <video
                      key={v}
                      controls
                      playsInline
                      preload="none"
                      src={photo(v)}
                      className="studioFilm"
                    />
                  ))}
                </div>
                <div className="productInformation">
                  <span className="kicker">
                    {product.category?.name ? categoryName(product.category.name) : translate("Product", "उत्पाद")}
                  </span>
                  {fullProductPage ? <h1>{product.name}</h1> : <h2>{product.name}</h2>}
                  {!fullProductPage && detailState !== "preview" && (
                    <a className="viewProductLink" href={productPath(product)}>{translate("View product ", "उत्पाद देखें ")}<ArrowUpRight size={16} /></a>
                  )}
                  {product.shortDescription && <p className="productSummary">{product.shortDescription}</p>}
                  {product.rating != null && !!product.ratingCount && (
                    <p>
                      {product.rating.toFixed(1)} / 5 · {product.ratingCount}{" "}{translate("ratings", "रेटिंग")}</p>
                  )}
                  {detailState === "preview" ? (
                    <p className="notice">{translate("Studio preview · Unavailable to order", "स्टूडियो प्रीव्यू · ऑर्डर के लिए उपलब्ध नहीं")}</p>
                  ) : (
                    <>
                      <p className="detailPrice">
                        <strong>{currency(variant?.price ?? product.price)}</strong>
                        {!variant && product.price != null && product.mrp != null && product.mrp > product.price && <del>{currency(product.mrp)}</del>}
                        {detailState === "ready" && stock != null && stock > 0 && <span className="productStock"><span aria-hidden="true" />{translate("In stock", "स्टॉक में उपलब्ध")}</span>}
                      </p>
                      {product.vendor?.name && (
                        <p>{translate("Sold by ", "विक्रेता ")}{product.vendor.name}</p>
                      )}
                      {product.variantType === "multi" && (
                        <label>{translate("Variant", "विकल्प")}<select
                            value={sku}
                            onChange={(e) => {
                              setSku(e.target.value);
                              setImageIndex(0);
                              setUnits(product.moq || 1);
                            }}
                          >
                            <option value="">{translate("Select variant", "विकल्प चुनें")}</option>
                            {product.combinations?.map((v) => (
                              <option
                                key={v.sku}
                                value={v.sku}
                                disabled={v.stock < 1}
                              >
                                {[v.color, v.size]
                                  .filter(Boolean)
                                  .join(" / ") || v.sku}
                              </option>
                            ))}
                          </select>
                        </label>
                      )}
                      <div className="quantity">
                        <button
                          disabled={units <= (product.moq || 1)}
                          aria-label={translate("Reduce quantity", "मात्रा घटाएँ")}
                          onClick={() => setUnits(units - 1)}
                        >
                          <Minus />
                        </button>
                        {units}
                        <button
                          disabled={stock !== undefined && units >= stock}
                          aria-label={translate("Increase quantity", "मात्रा बढ़ाएँ")}
                          onClick={() => setUnits(units + 1)}
                        >
                          <Plus />
                        </button>
                      </div>
                      {replace && (
                        <p className="notice">{translate("Your cart contains another seller’s items. Switching sellers will replace those items.", "आपकी कार्ट में दूसरे विक्रेता के उत्पाद हैं। विक्रेता बदलने पर वे उत्पाद हटा दिए जाएँगे।")}</p>
                      )}
                      {detailState === "ready" && (product.inStock === false || stock === 0) && (
                        <p role="status">{translate("Out of stock", "स्टॉक में नहीं है")}</p>
                      )}
                      <button
                        className="primary wide"
                        disabled={busy || !available}
                        onClick={() => add()}
                      >
                        <ShoppingBag size={17} />
                        {detailState === "loading"
                          ? translate("Checking stock…", "स्टॉक जाँचा जा रहा है…")
                          : replace
                            ? translate("Replace cart and add item", "कार्ट बदलें और उत्पाद जोड़ें")
                            : busy
                              ? translate("Adding…", "जोड़ा जा रहा है…")
                              : translate("Add to cart", "कार्ट में जोड़ें")}
                      </button>
                      <div role="status" className="cartLoginStatus">
                        {showCartLogin && !token && (
                          <div className="cartLoginPrompt">
                            <UserRound size={20} aria-hidden="true" />
                            <div><strong>{translate("Please log in first.", "कृपया पहले लॉगिन करें।")}</strong><span>{translate("Sign in to add this item to your cart.", "यह उत्पाद कार्ट में जोड़ने के लिए लॉगिन करें।")}</span></div>
                            <button onClick={() => openAccount("product")}>{translate("Login ", "लॉगिन ")}<ChevronRight size={16} aria-hidden="true" /></button>
                          </div>
                        )}
                      </div>
                      {fullProductPage && !replace && (
                        <button
                          className="textBtn"
                          disabled={!available || busy}
                          onClick={() => add(true)}
                        >{translate("Buy now", "अभी खरीदें")}</button>
                      )}
                      {detailState !== "loading" && detailState !== "ready" && (
                        <p role="alert">
                          {detailState}{" "}
                          <button onClick={() => setDetailRetry((v) => v + 1)}>{translate("Retry", "फिर कोशिश करें")}</button>
                        </p>
                      )}
                    </>
                  )}
                  {wishlistError && (
                    <p role="alert">
                      {wishlistError}{" "}
                      <button onClick={retryWishlist}>{translate("Retry", "फिर कोशिश करें")}</button>
                    </p>
                  )}
                  {fullProductPage && detailState !== "preview" && <button
                    disabled={wishlistLoading}
                    className="textBtn"
                    onClick={() => toggleSaved(product)}
                  >
                    <Heart size={16} />
                    {favorites.some((p) => p._id === pid)
                      ? translate("Remove from saved", "सहेजे उत्पादों से हटाएँ")
                      : translate("Save for later", "बाद के लिए सहेजें")}
                  </button>}
                  {fullProductPage && detailState === "ready" && (
                    <div className="productFacts">
                      <details open className="productSpecs">
                        <summary>{translate("Product details", "उत्पाद की जानकारी")}</summary>
                        {product.description && product.description !== product.shortDescription && (
                          <p>{product.description}</p>
                        )}
                        <dl>
                          {product.subCategory?.name && (
                            <div><dt>{translate("Product type", "उत्पाद का प्रकार")}</dt><dd>{product.subCategory.name}</dd></div>
                          )}
                          {(variant?.sku || product.sku) && (
                            <div><dt>{translate("Item code", "उत्पाद कोड")}</dt><dd>{variant?.sku || product.sku}</dd></div>
                          )}
                          {product.moq != null && product.moq > 0 && (
                            <div><dt>{translate("Minimum order", "न्यूनतम ऑर्डर")}</dt><dd>{product.moq} {product.moq === 1 ? translate("item", "उत्पाद") : translate("items", "उत्पाद")}</dd></div>
                          )}
                          {(product.variantType !== "multi" || variant) && stock != null && (
                            <div><dt>{translate("Availability", "उपलब्धता")}</dt><dd>{stock > 0 ? `${stock} ${translate("in stock", "स्टॉक में उपलब्ध")}` : translate("Out of stock", "स्टॉक में नहीं है")}</dd></div>
                          )}
                        </dl>
                      </details>
                      <details>
                        <summary>{translate("Check delivery area", "डिलीवरी क्षेत्र जाँचें")}</summary>
                        <form
                          onSubmit={async (e) => {
                            e.preventDefault();
                            const pin = String(
                              new FormData(e.currentTarget).get("pin") || "",
                            ).trim();
                            deliveryCheck.current?.abort();
                            const ac = new AbortController();
                            deliveryCheck.current = ac;
                            setDeliveryNote("Checking delivery area…");
                            try {
                              const r = await request<{
                                available: boolean;
                                reason?: string;
                              }>(
                                "/public/ecom-availability?pincode=" +
                                  encodeURIComponent(pin),
                                "",
                                undefined,
                                ac.signal,
                              );
                              if (!ac.signal.aborted)
                                setDeliveryNote(
                                  r.data[0]?.available
                                    ? translate("Shopping is enabled for this area. Seller delivery is confirmed with your address at checkout.", "इस क्षेत्र में खरीदारी उपलब्ध है। चेकआउट पर आपके पते के अनुसार डिलीवरी की पुष्टि होगी।")
                                    : r.data[0]?.reason ||
                                        "Shopping is unavailable in this area.",
                                );
                            } catch {
                              if (!ac.signal.aborted)
                                setDeliveryNote(
                                  "Cannot check this PIN code right now.",
                                );
                            }
                          }}
                        >
                          <label>{translate("Delivery PIN code", "डिलीवरी पिन कोड")}<input
                              required
                              name="pin"
                              inputMode="numeric"
                              pattern="[0-9]{6}"
                              maxLength={6}
                            />
                          </label>
                          <button className="textBtn">{translate("Check PIN code", "पिन कोड जाँचें")}</button>
                        </form>
                        <p role="status">{deliveryNote}</p>
                      </details>
                      <details>
                        <summary>{translate("Ratings and reviews", "रेटिंग और समीक्षाएँ")}</summary>
                        <ProductReviews key={product._id} productId={product._id} token={token} />
                      </details>
                      <button
                        className="textBtn"
                        onClick={async () => {
                          const url = new URL(
                            productSharePath(product),
                            location.origin,
                          ).href;
                          try {
                            if (navigator.share)
                              await navigator.share({
                                title: product.name,
                                url,
                              });
                            else {
                              await navigator.clipboard.writeText(url);
                              setShareMessage("Product link copied.");
                            }
                          } catch (e) {
                            if ((e as Error).name !== "AbortError")
                              setShareMessage(url);
                          }
                        }}
                      >{translate("Share product", "उत्पाद शेयर करें")}</button>
                      {shareMessage && <p role="status">{shareMessage}</p>}
                      <details>
                        <summary>{translate("Customer reviews", "ग्राहकों की समीक्षाएँ")}{product.reviewTotal
                            ? " (" + product.reviewTotal + ")"
                            : ""}
                        </summary>
                        {product.reviews?.length ? (
                          product.reviews.map((r) => (
                            <div className="reviewRow" key={r._id}>
                              <b>
                                {r.rating} / 5 · {r.user?.name || "Customer"}
                              </b>
                              <p>{r.review}</p>
                            </div>
                          ))
                        ) : (
                          <p>{translate("No reviews yet.", "अभी कोई समीक्षा नहीं है।")}</p>
                        )}
                      </details>
                      {!!product.similarProducts?.length && (
                        <details>
                          <summary>{translate("You may also like", "आपको ये भी पसंद आ सकते हैं")}</summary>
                          <div className="relatedList">
                            {product.similarProducts.slice(0, 5).map((item) => (
                              <a
                                key={item._id}
                                href={productPath(item)}
                                onClick={(e) => inspectLink(e, item)}
                              >
                                <Pic src={item.thumbnail} alt="" />
                                <span>{item.name}</span>
                                <b>{currency(item.price)}</b>
                              </a>
                            ))}
                          </div>
                        </details>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}
            {panel === "bag" && (
              <>
                <h2>{translate("Your cart", "आपकी कार्ट")}
                </h2>
                {bagNotice && (
                  <p role="status" className="bagConfirmation">
                    <Check size={17} />
                    {bagNotice}
                  </p>
                )}
                {token && !cartReady ? (
                  <p>{translate("Checking your cart…", "आपकी कार्ट लोड हो रही है…")}{" "}
                    <button onClick={() => refresh((n) => n + 1)}>{translate("Reload", "फिर लोड करें")}</button>
                  </p>
                ) : !lines.length ? (
                  <div className="empty">
                    <ShoppingBag size={38} />
                    <h3>{translate("Your cart is empty", "आपकी कार्ट खाली है")}</h3>
                    <button
                      className="primary"
                      onClick={() => {
                        close();
                        browse();
                      }}
                    >{translate("Explore the shop", "खरीदारी करें")}</button>
                    {!token && (
                      <button
                        className="textBtn"
                        onClick={() => openAccount("bag")}
                      >{translate("Sign in to view your cart", "कार्ट देखने के लिए लॉगिन करें")}</button>
                    )}
                  </div>
                ) : (
                  <>
                    <div className="retailCartLayout">
                    <div className="retailCartItems">
                    <div className="bagSpread">
                      <div>
                        <span className="mono">{translate("SHOPPING CART", "शॉपिंग कार्ट")}</span>
                        <strong>
                          {translate(`${new Set(lines.map((line) => line.productId)).size} ${new Set(lines.map((line) => line.productId)).size === 1 ? "product" : "products"} · ${totalQty} ${totalQty === 1 ? "unit" : "units"}`,
                            `${new Set(lines.map((line) => line.productId)).size} उत्पाद · ${totalQty} इकाइयाँ`)}
                        </strong>
                      </div>
                      <div className="bagFan" aria-hidden="true">
                        {lines.slice(0, 3).map((l) => (
                          <div key={l.productId + l.variantSku}>
                            <Pic src={l.thumbnail} alt="" />
                          </div>
                        ))}
                      </div>
                    </div>
                    {lines.map((l) => (
                      <div className="line" key={l.productId + l.variantSku}>
                        <Pic src={l.thumbnail} alt={l.productName} />
                        <div>
                          <b>{l.productName}</b>
                          <small>{l.variantSku}</small>
                          <div className="quantity">
                            <button
                              disabled={busy}
                              aria-label={"Decrease " + l.productName}
                              onClick={() => change(l, l.quantity - 1)}
                            >
                              <Minus />
                            </button>
                            {l.quantity}
                            <button
                              disabled={busy}
                              aria-label={"Increase " + l.productName}
                              onClick={() => change(l, l.quantity + 1)}
                            >
                              <Plus />
                            </button>
                          </div>
                        </div>
                        <div className="cartLineActions">
                          <b>{currency(l.unitPrice * l.quantity)}</b>
                          <button
                            className="storeActionIcon"
                            aria-label={translate("Remove", "हटाएँ")}
                            title={translate("Remove item", "उत्पाद हटाएँ")}
                            disabled={busy}
                            onClick={() => change(l, 0)}
                          ><Trash2 size={18} aria-hidden="true" /></button>
                        </div>
                      </div>
                    ))}
                    </div>
                    <aside className="retailCartSummary" aria-label="Order summary">
                    <h3>{translate("Order summary", "ऑर्डर का सारांश")}</h3>
                    <div className="receiptTotals">
                      {[
                        ["Subtotal", totals.subTotal],
                        ["Tax", totals.taxTotal],
                        ["Delivery", totals.shippingCharge],
                        ["Total", totals.grandTotal],
                      ].map(([label, v]) => (
                        <div className="bill" key={label}>
                          <span>{label}</span>
                          <b>{currency(Number(v))}</b>
                        </div>
                      ))}
                    </div>
                    <button
                      className="primary wide"
                      disabled={busy}
                      onClick={() => open("checkout")}
                    >{translate("Checkout", "चेकआउट")}<ChevronRight size={18} />
                    </button>
                    </aside>
                    </div>
                  </>
                )}
              </>
            )}
            {panel === "account" &&
              (token ? (
                <>
                  <h2>{translate("Your account", "आपका खाता")}</h2>
                  <AccountProfile token={token} onOpenWallet={() => openAccount("wallet")}>
                    <div className="accountTiles">
                      <button onClick={() => open("history")}>
                        <Package aria-hidden="true" />
                        <b>{translate("My orders", "मेरे ऑर्डर")}</b>
                        <small>{translate("Track, view and reorder", "ट्रैक करें और देखें")}</small>
                      </button>
                      <button onClick={() => open("bag")}>
                        <ShoppingBag aria-hidden="true" />
                        <b>{translate("My cart", "मेरा कार्ट")}</b>
                        <small>{translate("Items ready to check out", "चेकआउट के लिए सामान")}</small>
                      </button>
                      <button onClick={showSaved}>
                        <Heart aria-hidden="true" />
                        <b>{translate("Saved items", "सहेजे गए सामान")}</b>
                        <small>{translate("Your wishlist", "आपकी विशलिस्ट")}</small>
                      </button>
                      <button onClick={() => open("area")}>
                        <Truck aria-hidden="true" />
                        <b>{translate("Delivery area", "डिलीवरी क्षेत्र")}</b>
                        <small>{area ? [area.subDistrict, area.city].filter(Boolean).join(", ") || translate("Change area", "क्षेत्र बदलें") : translate("Not set yet", "अभी तय नहीं")}</small>
                      </button>
                    </div>
                  </AccountProfile>
                  <button
                    className="accountSignOut"
                    onClick={() => {
                      sessionStorage.removeItem("oho.shop.session");
                      setToken("");
                      setDeliveryArea(null);
                      setPage(1);
                      open("");
                    }}
                  >{translate("Sign out", "लॉगआउट")}</button>
                </>
              ) : (
                <>
                  <SignIn
                    run={task}
                    busy={busy}
                    onToken={async (t) => {
                      sessionStorage.setItem("oho.shop.session", t);
                      setToken(t);
                      if (afterSignIn !== "product") {
                        open(afterSignIn);
                        return;
                      }
                      const profile = await request<{ user: DeliveryArea }>("/user/auth/me", t);
                      const savedArea = profile.data[0]?.user ?? null;
                      setDeliveryArea(savedArea);
                      if (!hasDeliveryArea(savedArea)) {
                        open("area");
                        return;
                      }
                      setPage(1);
                      open("");
                      browse();
                    }}
                  />
                </>
              ))}
            {panel === "wallet" && token && <WalletPanel token={token} />}
            {panel === "area" && token && (
              <ShoppingArea token={token} current={deliveryArea} onSaved={selected => {
                setDeliveryArea(selected);
                setCategory("");
                setSeller("");
                setPage(1);
                open("");
                browse();
              }} />
            )}
            {panel === "checkout" && (!cartReady ? (
              <p role="status">{translate("Loading your cart? ", "कार्ट लोड हो रही है? ")}<button onClick={() => refresh(n => n + 1)}>{translate("Reload", "फिर लोड करें")}</button></p>
            ) : !lines.length && !readPendingPayment(token) ? (
              <div className="empty"><h2>{translate("Your cart is empty", "आपकी कार्ट खाली है")}</h2><a href="/shop#catalog">{translate("Browse products", "उत्पाद देखें")}</a></div>
            ) : (
              <Checkout
                token={token}
                totals={totals}
                onManageWallet={() => openAccount("wallet")}
                onSubmitting={(value) => {
                  checkoutInFlight.current = value;
                }}
                onPlaced={(id) => {
                  setLines([]);
                  setTotals(empty);
                  setReceipt(id);
                  open("receipt");
                }}
              />
            ))}
            {panel === "receipt" && (
              <OrderConfirmation orderNumber={receipt} onOrders={() => open("history")} />
            )}
            {panel === "tracking" && (
              <Tracking
                id={trackingId}
                token={token}
                onBack={() => open("history")}
              />
            )}
            {panel === "history" && (
              <OrderHistory orders={orders} error={error}
                onRetry={() => { setError(""); retryOrders((value) => value + 1); }}
                onShop={() => open("")}
                onSelect={(id) => { setTrackingId(id); open("tracking"); }} />
            )}
          </PanelFrame>
        )}
        <MarketFooter categories={cats} signedIn={!!token} onAccount={openAccount} />

      </div>
    </MotionConfig>
  );
}

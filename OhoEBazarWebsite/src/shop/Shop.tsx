import { lazy, Suspense, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import {
  ArrowUpRight,
  ArrowLeft,
  Check,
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
  Pause,
  Play,
  Search,
  ShoppingBag,
  UserRound,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { motion, MotionConfig } from "motion/react";
import Checkout, { readPendingPayment } from "./Checkout";
import ShopNavigation from "./ShopNavigation";
import { CommerceIntro } from "./CommerceIntro";
import { FooterSupport } from "./FooterSupport";
import AccountProfile from "./AccountProfile";
import ShoppingArea, { hasDeliveryArea, type DeliveryArea } from "./ShoppingArea";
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

type Panel =
  | ""
  | "product"
  | "bag"
  | "account"
  | "area"
  | "checkout"
  | "receipt"
  | "film"
  | "history"
  | "tracking";
const panelRoutes = { bag: "/cart", checkout: "/checkout", history: "/orders" } as const;
const pageLabels: Partial<Record<Panel, string>> = {
  product: "Product details", bag: "Cart", checkout: "Checkout",
  history: "Orders", receipt: "Order confirmation",
};
type HistoryRow = {
  orderId: string;
  orderNumber: string;
  productName: string;
  statusLabel: string;
  totalAmount: number;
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
function CatalogFilters({ children }: { children: ReactNode }) {
  const [compact,setCompact]=useState(()=>matchMedia("(max-width: 700px)").matches);
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const media=matchMedia("(max-width: 700px)");
    const resize=()=>setCompact(media.matches);
    media.addEventListener("change",resize);
    return ()=>media.removeEventListener("change",resize);
  },[]);
  if(!compact)return <aside aria-label="Product filters" className="catalogRefine">{children}</aside>;
  return <><button className="mobileFilter" onClick={()=>ref.current?.showModal()}><SlidersHorizontal size={16}/> Filters</button>
    <dialog ref={ref} className="filterSheet" aria-label="Product filters"><h2>Filters</h2><div className="catalogRefine">{children}</div>
    <button className="primary" onClick={()=>ref.current?.close()}>Show results</button></dialog></>;
}
function Pic({ src, alt }: { src?: string | null; alt: string }) {
  const [failed, setFailed] = useState("");
  const url = photo(src);
  return url && url !== failed ? (
    <img src={url} alt={alt} loading="lazy" onError={() => setFailed(url)} />
  ) : (
    <span className="noPhoto">
      <Package size={42} />
      Photo unavailable
    </span>
  );
}
function ProductImage({ src, name }: { src?: string; name: string }) {
  const [zoom, setZoom] = useState(false);
  return (
    <button
      className={"detailPic" + (zoom ? " zoomed" : "")}
      aria-label={zoom ? "Zoom out" : "Zoom product image"}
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
  return (
    <main id="shopping-main" className="retailPage" tabIndex={-1} aria-label={title}>
      <button className="retailBack textBtn" onClick={onClose}><ArrowLeft size={16} aria-hidden="true" /> Continue shopping</button>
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
      aria-label={title}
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
      <div className="sheetTop">
        <span className="mono">OHO / {title.toUpperCase()}</span>
        <button aria-label="Close panel" onClick={onClose}>
          <X />
        </button>
      </div>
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
  const [mode, setMode] = useState("model");
  return (
    <>
      <h2>Sound studio</h2>
      <div className="pills studioModes">
        <button
          className={mode === "film" ? "selected" : ""}
          onClick={() => setMode("film")}
        >
          Product film
        </button>
        <button
          className={mode === "model" ? "selected" : ""}
          onClick={() => setMode("model")}
        >
          Explore in 3D
        </button>
      </div>
      {mode === "film" ? (
        <Player />
      ) : (
        <Suspense fallback={<p>Loading the 3D studio…</p>}>
          <HeadphoneModel />
        </Suspense>
      )}
    </>
  );
}
// The 3D viewer (three.js) downloads only for products that have a .glb model.
const ProductModel = lazy(() => import("./ProductModel"));
const entry = new URLSearchParams(window.location.search);
const initialProductId =
  productIdFromPath(location.pathname) || entry.get("product");
const initialSample = studio.find(item => item._id === initialProductId);
const snapshot = document.querySelector("#initial-catalog")?.textContent;
const firstProducts: Product[] = snapshot ? JSON.parse(snapshot) : [];

/** The storefront. On the home page `intro` / `outro` carry the brand-story chapters around the catalog. */
export default function Shop({ intro, outro }: { intro?: ReactNode; outro?: ReactNode } = {}) {
  const [token, setToken] = useState(
    () => sessionStorage.getItem("oho.shop.session") || "",
  );
  // ?panel= opens a panel on arrival (/cart, /checkout, /account, /orders map here); signed-out visitors sign in first.
  const entryPanel = (["bag", "checkout", "account", "history"] as const).find((p) => p === entry.get("panel"));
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
  const [featured, setFeatured] = useState<Product[]>(
    () => featuredSelection(firstProducts),
  );
  const [categoriesPaused, setCategoriesPaused] = useState(false);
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
  const [onlySaved, setOnlySaved] = useState(false);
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
    [afterSignIn, setAfterSignIn] = useState<"account" | "history" | "bag" | "product">(
      entryPanel === "history" ? "history" : entryPanel === "checkout" || entryPanel === "bag" ? "bag" : "account",
    ),
    [replace, setReplace] = useState(false);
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
    request<Option & { image?: string }>(
      "/public/categories?mode=ecom&limit=100",
      "",
      undefined,
      ac.signal,
    )
      .then((r) => setCats(r.data))
      .catch(() => {});
    return () => ac.abort();
  }, [again]);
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
            }
          })
          .catch(() => {
            if (active) {
              setCatalogState("offline");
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
  }, [panel, token]);
  function inspect(p: Product) {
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
        "Your item was added. Reload your bag to see the current total.",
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
    setBagNotice(units + " × " + product.name + " added to your bag");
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
  function showSaved() {
    setOnlySaved((v) => !v);
    setQuery("");
    setCategory("");
    setPage(1);
    browse();
  }
  const pageLabel = panel === "product" && !fullProductPage ? undefined : pageLabels[panel];
  useEffect(() => {
    if (!pageLabel) return;
    window.scrollTo({ top: 0, behavior: "instant" });
    document.querySelector<HTMLElement>(".retailPage")?.focus({ preventScroll: true });
  }, [pageLabel, pid]);

  useEffect(() => {
    const restoreRoute = () => location.reload();
    window.addEventListener("popstate", restoreRoute);
    return () => window.removeEventListener("popstate", restoreRoute);
  }, []);

  const PanelFrame = pageLabel ? RetailPage : Modal;
  return (
    <MotionConfig reducedMotion="user">
      <div className={"store" + (intro && !pageLabel ? "" : " retailStore")} id="storefront-top">
        <ShopNavigation
          categories={cats}
          quantity={totalQty}
          catalogArea={catalogArea}
          signedIn={!!token}
          catalogHref={pageLabel ? "/shop#catalog" : "#catalog"}
          savedCount={favorites.length}
          savedActive={onlySaved}
          onCatalog={(categoryId, search) => {
            if (pageLabel) {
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
          onOrders={() => openAccount("history")}
          onBag={() => open("bag")}
        />
        {!pageLabel && <main id="shopping-main">
          {!intro && <CommerceIntro onBrowse={browse} onSearch={(value) => { setQuery(value); setPage(1); browse(); }} />}
          {intro}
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
                <h2>Shop by category</h2>
                <button className="departmentMotion" aria-label={categoriesPaused ? "Play category animation" : "Pause category animation"} aria-pressed={categoriesPaused} onClick={() => setCategoriesPaused(value => !value)}>
                  {categoriesPaused ? <Play size={16} /> : <Pause size={16} />}
                </button>
                <a
                  href="#catalog"
                  onClick={() => {
                    setCategory("");
                    setQuery("");
                    setOnlySaved(false);
                    setPage(1);
                  }}
                >
                  All products <ArrowUpRight size={16} />
                </a>
              </div>
              <div
                className="departmentRail categoryMarquee"
                data-paused={categoriesPaused}
                onPointerMove={(e) => {
                  // Tilt (max 8deg) and a glow under the cursor; `rotate` composes with Motion's inline transform.
                  const tile = (e.target as HTMLElement).closest("button");
                  if (!tile || e.pointerType !== "mouse" || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
                  const r = tile.getBoundingClientRect();
                  const dx = ((e.clientX - r.left) / r.width - 0.5) * 2;
                  const dy = ((e.clientY - r.top) / r.height - 0.5) * 2;
                  tile.style.rotate = `${-dy} ${dx} 0 ${(8 * Math.min(1, Math.hypot(dx, dy))).toFixed(2)}deg`;
                  tile.style.setProperty("--mx", `${((dx + 1) * 50).toFixed(1)}%`);
                  tile.style.setProperty("--my", `${((dy + 1) * 50).toFixed(1)}%`);
                }}
                onPointerOut={(e) => {
                  const tile = (e.target as HTMLElement).closest("button");
                  if (!tile || tile.contains(e.relatedTarget as Node)) return;
                  tile.style.rotate = "";
                  tile.style.removeProperty("--mx");
                  tile.style.removeProperty("--my");
                }}
              >
                <div className="departmentTrack">
                {[0, 1].map(copy => <div className="departmentGroup" key={copy} aria-hidden={copy === 1 ? true : undefined}>
                {cats.map((c) => (
                  <button
                    key={c._id}
                    tabIndex={copy === 1 ? -1 : undefined}
                    onClick={() => {
                      setCategory(c._id);
                      setOnlySaved(false);
                      setQuery("");
                      setPage(1);
                      browse();
                    }}
                  >
                    <span className="departmentArt">
                      {departmentIcon(c.name)}
                    </span>
                    <span>{c.name}</span>
                    <ArrowUpRight size={16} />
                  </button>
                ))}
                </div>)}
                </div>
              </div>
            </section>
          )}
          <AllIndiaSection />
          <section className="catalog" id="catalog">
            {token && (
              <p className="catalogArea">
                {area ? `Shopping in ${[area.subDistrict, area.city].filter(Boolean).join(", ") || "your delivery area"}` : "Choose a delivery area to see local products."}
                {" "}<button className="textBtn" onClick={() => open("area")}>{area ? "Change area" : "Choose area"}</button>
              </p>
            )}
            <div className="catalogTitle">
              <div>
                <h2>
                  {onlySaved
                    ? "Saved products"
                    : query.trim()
                      ? "Search results"
                      : cats.find((c) => c._id === category)?.name ||
                        "All products"}
                </h2>
              </div>
              <label className="searchBox">
                <Search size={18} />
                <input
                  ref={input}
                  placeholder="Search products"
                  aria-label="Search products"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setPage(1);
                  }}
                />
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
                >
                  All products
                </button>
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
                    {c.name}
                  </button>
                ))}
              </div>
              {!onlySaved && !offline && (
                <label className="sort">
                  <SlidersHorizontal size={15} />
                  <select
                    aria-label="Sort products"
                    value={sort}
                    onChange={(e) => {
                      setSort(e.target.value);
                      setPage(1);
                    }}
                  >
                    <option value="">Newest</option>
                    <option value="price_asc">Price: low to high</option>
                    <option value="price_desc">Price: high to low</option>
                    <option value="name_asc">Name: A to Z</option>
                  </select>
                </label>
              )}
            </div>
            {!onlySaved && (
              <CatalogFilters>
                {children.length > 0 && (
                  <label>
                    Subcategory{" "}
                    <select
                      value={subCategory}
                      onChange={(e) => {
                        setSubCategory(e.target.value);
                        setPage(1);
                      }}
                    >
                      <option value="">All subcategories</option>
                      {children.map((c) => (
                        <option key={c._id} value={c._id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <label>
                  Price range{" "}
                  <select
                    aria-label="Maximum price"
                    value={maxPrice}
                    onChange={(e) => {
                      setMaxPrice(e.target.value);
                      setPage(1);
                    }}
                  >
                    <option value="">Any price</option>
                    {[500, 1000, 2000, 5000].map((n) => (
                      <option key={n} value={n}>
                        Up to {currency(n)}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Rating{" "}
                  <select
                    aria-label="Minimum rating"
                    value={minRating}
                    onChange={(e) => {
                      setMinRating(e.target.value);
                      setPage(1);
                    }}
                  >
                    <option value="">All ratings</option>
                    <option value="4">4 stars &amp; up</option>
                    <option value="3">3 stars &amp; up</option>
                  </select>
                </label>
                {seller && (
                  <button
                    onClick={() => {
                      setSeller("");
                      setPage(1);
                    }}
                  >
                    Remove seller filter ×
                  </button>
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
                  >
                    Clear filters
                  </button>
                )}
                {catalogState === "ready" && totalProducts !== undefined && (
                  <small aria-live="polite">
                    {totalProducts}{" "}
                    {totalProducts === 1 ? "product" : "products"}
                  </small>
                )}
              </CatalogFilters>
            )}
            {wishlistError && (
              <p role="alert">
                {wishlistError}{" "}
                <button onClick={retryWishlist}>Reload saved products</button>
              </p>
            )}
            {onlySaved && wishlistLoading && (
              <p role="status">Loading saved products…</p>
            )}
            {offline && !onlySaved && (
              <div className="notice">
                The live catalog could not load.{" "}
                <button onClick={() => setAgain((v) => v + 1)}>Retry</button>
              </div>
            )}
            {catalogState === "loading" && !onlySaved ? (
              <div className="grid" aria-label="Loading products">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="skeleton" />
                ))}
              </div>
            ) : (
              <div className="grid">
                {collection.map((p, i) => (
                  <motion.article
                    key={p._id}
                    className={"card tone" + (i % 4)}
                    initial={{ opacity: 0, y: 14 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true }}
                    transition={{
                      duration: 0.48,
                      delay: (i % 4) * 0.045,
                      ease: [0.16, 1, 0.3, 1],
                    }}
                  >
                    <div className="cardArt">
                      <button
                        onClick={() => inspect(p)}
                        aria-label={"View " + p.name}
                      >
                        <Pic src={p.thumbnail || p.image} alt={p.name} />
                      </button>
                      <button
                        className="save"
                        aria-label={"Save " + p.name}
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
                    <small>{p.category?.name || "Shop"}</small>
                    {p.inStock === false && <small>Out of stock</small>}
                    {p.rating != null && !!p.ratingCount && (
                      <small>
                        {p.rating.toFixed(1)} / 5 ({p.ratingCount})
                      </small>
                    )}
                    <a
                      className="cardName"
                      href={productPath(p)}
                      onClick={(event) => inspectLink(event, p)}
                    >
                      {p.name}
                    </a>
                    <div className="cardBottom">
                      <span className="cardPrice">
                        {currency(p.price)}
                        {p.price != null &&
                          p.mrp != null &&
                          p.mrp > p.price && <del>{currency(p.mrp)}</del>}
                      </span>
                      <button
                        aria-label={"Product details for " + p.name}
                        onClick={() => inspect(p)}
                      >
                        <ArrowUpRight size={18} />
                      </button>
                    </div>
                  </motion.article>
                ))}
              </div>
            )}
            {catalogState !== "loading" &&
              (!offline || onlySaved) &&
              !collection.length &&
              !(onlySaved && (wishlistLoading || wishlistError)) && (
                <p className="empty">
                  {onlySaved
                    ? "Save a product with the heart to find it here."
                    : "No products match this selection."}
                </p>
              )}
            {!onlySaved && pages > 1 && (
              <div className="pager">
                <button disabled={page === 1} onClick={() => setPage(page - 1)}>
                  Previous
                </button>
                {page} / {pages}
                <button
                  disabled={page >= pages}
                  onClick={() => setPage(page + 1)}
                >
                  Next
                </button>
              </div>
            )}
          </section>
          {!token && studio.length > 0 && <section id="studio-collection" className="sampleShelf" aria-labelledby="sample-heading">
            <h2 id="sample-heading">Studio previews</h2>
            <p>Browse {studio.length} sample products. Available for preview only.</p>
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
              <h2>Shop by seller</h2>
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
              <h2>Recently viewed</h2>
              <div>
                {viewed.map((item) => (
                  <a
                    key={item._id}
                    href={productPath(item)}
                    onClick={(e) => inspectLink(e, item)}
                  >
                    <Pic src={item.thumbnail} alt="" />
                    <span>{item.name}</span>
                  </a>
                ))}
              </div>
            </section>
          )}
          {outro}
        </main>}
        {panel && (
          <PanelFrame
            key={panel}
            title={pageLabel || panel}
            wide={panel === "product" || panel === "film"}
            onClose={close}
          >
            {error && (
              <p className="notice" role="alert">
                {error}
              </p>
            )}
            {panel === "film" && <Film />}
            {panel === "product" && product && (
              <div className="detail">
                <div>
                  {fullProductPage && product.model3d && (
                    <Suspense fallback={<p className="reviewsNote">Loading 3D view…</p>}>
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
                <div>
                  <span className="kicker">
                    {product.category?.name || "Product"}
                  </span>
                  {fullProductPage ? <h1>{product.name}</h1> : <h2>{product.name}</h2>}
                  {!fullProductPage && detailState !== "preview" && (
                    <a className="viewProductLink" href={productPath(product)}>View product <ArrowUpRight size={16} /></a>
                  )}
                  {product.shortDescription && <p className="productSummary">{product.shortDescription}</p>}
                  {product.rating != null && !!product.ratingCount && (
                    <p>
                      {product.rating.toFixed(1)} / 5 · {product.ratingCount}{" "}
                      ratings
                    </p>
                  )}
                  {detailState === "preview" ? (
                    <p className="notice">
                      Studio preview · Unavailable to order
                    </p>
                  ) : (
                    <>
                      <p className="detailPrice"><strong>{currency(variant?.price ?? product.price)}</strong></p>
                      {product.vendor?.name && (
                        <p>Sold by {product.vendor.name}</p>
                      )}
                      {product.variantType === "multi" && (
                        <label>
                          Variant
                          <select
                            value={sku}
                            onChange={(e) => {
                              setSku(e.target.value);
                              setImageIndex(0);
                              setUnits(product.moq || 1);
                            }}
                          >
                            <option value="">Select variant</option>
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
                          aria-label="Reduce quantity"
                          onClick={() => setUnits(units - 1)}
                        >
                          <Minus />
                        </button>
                        {units}
                        <button
                          disabled={stock !== undefined && units >= stock}
                          aria-label="Increase quantity"
                          onClick={() => setUnits(units + 1)}
                        >
                          <Plus />
                        </button>
                      </div>
                      {replace && (
                        <p className="notice">
                          Your bag contains another seller’s items. Switching
                          sellers will replace those items.
                        </p>
                      )}
                      {detailState === "ready" && (product.inStock === false || stock === 0) && (
                        <p role="status">Out of stock</p>
                      )}
                      <button
                        className="primary wide"
                        disabled={busy || !available}
                        onClick={() => add()}
                      >
                        <ShoppingBag size={17} />
                        {detailState === "loading"
                          ? "Checking stock…"
                          : replace
                            ? "Replace cart and add item"
                            : busy
                              ? "Adding…"
                              : "Add to cart"}
                      </button>
                      <div role="status" className="cartLoginStatus">
                        {showCartLogin && !token && (
                          <div className="cartLoginPrompt">
                            <UserRound size={20} aria-hidden="true" />
                            <div><strong>Please log in first.</strong><span>Sign in to add this item to your cart.</span></div>
                            <button onClick={() => openAccount("product")}>Login <ChevronRight size={16} aria-hidden="true" /></button>
                          </div>
                        )}
                      </div>
                      {fullProductPage && !replace && (
                        <button
                          className="textBtn"
                          disabled={!available || busy}
                          onClick={() => add(true)}
                        >
                          Buy now
                        </button>
                      )}
                      {detailState !== "loading" && detailState !== "ready" && (
                        <p role="alert">
                          {detailState}{" "}
                          <button onClick={() => setDetailRetry((v) => v + 1)}>
                            Retry
                          </button>
                        </p>
                      )}
                    </>
                  )}
                  {wishlistError && (
                    <p role="alert">
                      {wishlistError}{" "}
                      <button onClick={retryWishlist}>Retry</button>
                    </p>
                  )}
                  {fullProductPage && detailState !== "preview" && <button
                    disabled={wishlistLoading}
                    className="textBtn"
                    onClick={() => toggleSaved(product)}
                  >
                    <Heart size={16} />
                    {favorites.some((p) => p._id === pid)
                      ? "Remove from saved"
                      : "Save for later"}
                  </button>}
                  {fullProductPage && detailState === "ready" && (
                    <div className="productFacts">
                      <details open className="productSpecs">
                        <summary>Product details</summary>
                        {product.description && product.description !== product.shortDescription && (
                          <p>{product.description}</p>
                        )}
                        <dl>
                          {product.subCategory?.name && (
                            <div><dt>Product type</dt><dd>{product.subCategory.name}</dd></div>
                          )}
                          {(variant?.sku || product.sku) && (
                            <div><dt>Item code</dt><dd>{variant?.sku || product.sku}</dd></div>
                          )}
                          {product.moq != null && product.moq > 0 && (
                            <div><dt>Minimum order</dt><dd>{product.moq} {product.moq === 1 ? "item" : "items"}</dd></div>
                          )}
                          {(product.variantType !== "multi" || variant) && stock != null && (
                            <div><dt>Availability</dt><dd>{stock > 0 ? `${stock} in stock` : "Out of stock"}</dd></div>
                          )}
                        </dl>
                      </details>
                      <details>
                        <summary>Check delivery area</summary>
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
                                    ? "Shopping is enabled for this area. Seller delivery is confirmed with your address at checkout."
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
                          <label>
                            Delivery PIN code
                            <input
                              required
                              name="pin"
                              inputMode="numeric"
                              pattern="[0-9]{6}"
                              maxLength={6}
                            />
                          </label>
                          <button className="textBtn">Check PIN code</button>
                        </form>
                        <p role="status">{deliveryNote}</p>
                      </details>
                      <details>
                        <summary>Ratings and reviews</summary>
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
                      >
                        Share product
                      </button>
                      {shareMessage && <p role="status">{shareMessage}</p>}
                      <details>
                        <summary>
                          Customer reviews
                          {product.reviewTotal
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
                          <p>No reviews yet.</p>
                        )}
                      </details>
                      {!!product.similarProducts?.length && (
                        <details>
                          <summary>You may also like</summary>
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
                <h2>
                  Your bag<span className="accent">.</span>
                </h2>
                {bagNotice && (
                  <p role="status" className="bagConfirmation">
                    <Check size={17} />
                    {bagNotice}
                  </p>
                )}
                {token && !cartReady ? (
                  <p>
                    Checking your bag…{" "}
                    <button onClick={() => refresh((n) => n + 1)}>
                      Reload
                    </button>
                  </p>
                ) : !lines.length ? (
                  <div className="empty">
                    <ShoppingBag size={38} />
                    <h3>Your bag is empty</h3>
                    <button
                      className="primary"
                      onClick={() => {
                        close();
                        browse();
                      }}
                    >
                      Explore the shop
                    </button>
                    {!token && (
                      <button
                        className="textBtn"
                        onClick={() => openAccount("bag")}
                      >
                        Sign in to view your bag
                      </button>
                    )}
                  </div>
                ) : (
                  <>
                    <div className="retailCartLayout">
                    <div className="retailCartItems">
                    <div className="bagSpread">
                      <div>
                        <span className="mono">SHOPPING BAG</span>
                        <strong>
                          {totalQty} {totalQty === 1 ? "item" : "items"}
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
                        <div>
                          <b>{currency(l.unitPrice * l.quantity)}</b>
                          <button
                            className="textBtn"
                            disabled={busy}
                            onClick={() => change(l, 0)}
                          >
                            Remove
                          </button>
                        </div>
                      </div>
                    ))}
                    </div>
                    <aside className="retailCartSummary" aria-label="Order summary">
                    <h3>Order summary</h3>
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
                    >
                      Checkout <ChevronRight size={18} />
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
                  <h2>Your account</h2>
                  <AccountProfile token={token} />
                  <button className="textBtn" onClick={() => open("area")}>
                    {area ? "Change delivery area" : "Set delivery area"}
                  </button>
                  <button
                    className="primary wide"
                    onClick={() => open("history")}
                  >
                    Order history
                  </button>
                  <button
                    className="textBtn"
                    onClick={() => {
                      sessionStorage.removeItem("oho.shop.session");
                      setToken("");
                      setDeliveryArea(null);
                      setPage(1);
                      open("");
                    }}
                  >
                    Sign out
                  </button>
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
              <p role="status">Loading your cart? <button onClick={() => refresh(n => n + 1)}>Reload</button></p>
            ) : !lines.length && !readPendingPayment(token) ? (
              <div className="empty"><h2>Your cart is empty</h2><a href="/shop#catalog">Browse products</a></div>
            ) : (
              <Checkout
                token={token}
                totals={totals}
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
              <>
                <div className="confetti" aria-hidden>
                  {Array.from({ length: 24 }, (_, i) => (
                    <i key={i} style={{ ["--i" as string]: i }} />
                  ))}
                </div>
                <Check size={40} />
                <h2>Order placed.</h2>
                <p>
                  Your order number is <strong>{receipt}</strong>.
                </p>
                <button className="primary" onClick={() => open("history")}>
                  View my orders
                </button>
              </>
            )}
            {panel === "tracking" && (
              <Tracking
                id={trackingId}
                token={token}
                onBack={() => open("history")}
              />
            )}
            {panel === "history" && (
              <>
                <h2>Your orders</h2>
                {orders?.length ? (
                  orders.map((o) => (
                    <button
                      className="history"
                      key={o.orderId}
                      onClick={() => {
                        setTrackingId(o.orderId);
                        open("tracking");
                      }}
                    >
                      <div>
                        <b>{o.orderNumber}</b>
                        <span>{o.productName}</span>
                      </div>
                      <div>
                        {o.statusLabel}
                        <b>{currency(o.totalAmount)}</b>
                      </div>
                    </button>
                  ))
                ) : (
                  <p>
                    {orders
                      ? "No orders to display."
                      : error
                        ? "Order history is unavailable."
                        : "Loading orders…"}
                  </p>
                )}
              </>
            )}
          </PanelFrame>
        )}
        <footer className="marketFooter">
          <div className="footerIdentity">
            <a href="/" aria-label="OHO E-Bazar homepage">
              <img src="/oho-logo.png" width="160" height="76" loading="lazy" alt="OHO E-Bazar" />
            </a>
            <p>Discover products from local sellers and shop them in one place.</p>
            <FooterSupport />
            <a className="footerStory" href="/story">
              Our story <ArrowUpRight size={15} aria-hidden="true" />
            </a>
          </div>
          <nav aria-labelledby="footer-shop">
            <h2 id="footer-shop">Explore the shop</h2>
            <a href="/shop#catalog">All products</a>
            {cats.slice(0, 4).map((item) => (
              <a key={item._id} href={`/shop?category=${encodeURIComponent(item._id)}#catalog`}>
                {item.name}
              </a>
            ))}
          </nav>
          <nav aria-labelledby="footer-account">
            <h2 id="footer-account">Your shopping</h2>
            <button onClick={() => openAccount(token ? "bag" : "account")}>
              {token ? "Shopping bag" : "Login"}
            </button>
            <button onClick={() => openAccount("history")}>My orders</button>
            <button onClick={() => openAccount("account")}>My account</button>
          </nav>
          <div className="footerBase">
            <span>© OHO E-Bazar</span>
            <a href="#storefront-top">Back to top ↑</a>
          </div>
        </footer>

      </div>
    </MotionConfig>
  );
}

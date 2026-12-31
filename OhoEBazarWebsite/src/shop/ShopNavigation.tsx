import { useStoreI18n } from "../i18n/LanguageProvider";
import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  ChevronDown,
  Heart,
  Menu,
  MapPin,
  Search,
  ShoppingBag,
  Smartphone,
  UserRound,
  X,
} from "lucide-react";
import { currency, photo, request, type Option, type Product } from "./api";
import "./navigation.css";
import { useShopReelsAvailable } from "./ShopReels";

type Props = {
  locationLabel?: string;
  onLocation?: () => void;
  categories: Option[];
  catalogArea: string;
  signedIn: boolean;
  catalogHref: string;
  quantity: number;
  savedCount: number;
  savedActive: boolean;
  onCatalog: (category: string, query: string) => void;
  onProduct: (p: Product) => void;
  onSaved: () => void;
  onAccount: () => void;
  onWallet?: () => void;
  onOrders: () => void;
  onBag: () => void;
};
export default function ShopNavigation(p: Props) {
  const { translate, lang, setLang, categoryName } = useStoreI18n();
  const reelsAvailable = useShopReelsAvailable();
  // Hide on downward travel and reveal on upward travel, with one measurement per frame.
  const [chrome, setChrome] = useState({ top: true, hidden: false });
  useEffect(() => {
    let last = scrollY;
    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const y = scrollY;
        const down = y > last + 4;
        const up = y < last - 4;
        if (down || up || y < 80) last = y;
        setChrome((c) => {
          const next = {
            top: y < 80,
            hidden: y < 240 ? false : down ? true : up ? false : c.hidden,
          };
          return next.top === c.top && next.hidden === c.hidden ? c : next;
        });
      });
    };
    onScroll();
    addEventListener("scroll", onScroll, { passive: true });
    return () => {
      removeEventListener("scroll", onScroll);
      cancelAnimationFrame(raf);
    };
  }, []);
  const [mode, setMode] = useState<"search" | "menu" | "">("");
  const [term, setTerm] = useState(() => {
    try {
      return new URLSearchParams(window.location.search).get("search") || "";
    } catch {
      return "";
    }
  });
  const [matches, setMatches] = useState<Product[]>([]);
  const [status, setStatus] = useState("");
  const [recent, setRecent] = useState<string[]>(() => {
    try {
      const r: unknown = JSON.parse(
        localStorage.getItem("oho.search.recent") ?? "[]",
      );
      return Array.isArray(r)
        ? r.filter((s): s is string => typeof s === "string").slice(0, 5)
        : [];
    } catch {
      return [];
    }
  });
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const el = dialog.current;
    if (!mode || !el) return;
    const prev = document.activeElement as HTMLElement | null;
    el.showModal();
    if (mode === "search") input.current?.focus();
    return () => {
      el.close();
      prev?.focus({ preventScroll: true });
    };
  }, [mode]);
  useEffect(() => {
    setMatches([]);
    const q = term.trim();
    if (!q || mode !== "search") {
      setStatus("");
      return;
    }
    const ac = new AbortController();
    setStatus(translate("Searching…", "खोज जारी है…"));
    const timer = window.setTimeout(async () => {
      try {
        const r = await request<Product>(
          "/public/products?limit=6&search=" +
            encodeURIComponent(q) +
            "&" +
            p.catalogArea,
          "",
          undefined,
          ac.signal,
        );
        if (!ac.signal.aborted) {
          setMatches(r.data);
          setStatus(r.data.length ? "" : translate("No matching products.", "कोई उत्पाद नहीं मिला।"));
        }
      } catch {
        if (!ac.signal.aborted)
          setStatus(translate("Suggestions are unavailable. Try the full catalog.", "सुझाव उपलब्ध नहीं हैं। पूरी उत्पाद सूची में खोजें।"));
      }
    }, 220);
    return () => {
      clearTimeout(timer);
      ac.abort();
    };
  }, [term, mode, p.catalogArea, translate]);
  function remember(q: string) {
    if (!q) return;
    const list = [q, ...recent.filter((item) => item !== q)].slice(0, 5);
    setRecent(list);
    try {
      localStorage.setItem("oho.search.recent", JSON.stringify(list));
    } catch {
      /* Private browsing */
    }
  }
  function browse(category = "", q = "") {
    setMode("");
    remember(q.trim());
    p.onCatalog(category, q.trim());
  }
  const categoryMatches = p.categories.filter((c) =>
    [c.name, categoryName(c.name)].some(name => name.toLowerCase().includes(term.trim().toLowerCase())),
  );
  return (
    <>
      <a className="shopSkip" href="#shopping-main">{translate("Skip to products", "उत्पादों पर जाएँ")}</a>
      <header className="bar" data-top={chrome.top} data-hidden={chrome.hidden}>
        <a className="brand" href="/" aria-label={translate("OHO E-Bazar home", "ओहो ई-बाज़ार होम")}>
          <img src="/oho-logo.png" alt="OHO E-Bazar" width="80" height="42" />
          <span className="brandTagline">Shop the bazaar.</span>
        </a>
        <form
          className="navDesktopSearch"
          role="search"
          aria-label={translate("Search the catalogue", "उत्पाद सूची में खोजें")}
          onSubmit={(event) => {
            event.preventDefault();
            browse("", term);
          }}
        >
          {p.onLocation && <button type="button" className="navLocation" onClick={p.onLocation} aria-label={"Change delivery location: " + (p.locationLabel || "Choose area")}><MapPin size={18} aria-hidden="true" /><span><small>Delivering to</small><strong>{p.locationLabel || "Choose area"}</strong></span><ChevronDown size={13} /></button>}
          <Search size={18} aria-hidden="true" />
          <input
            aria-label={translate("Search entire catalogue", "पूरी उत्पाद सूची में खोजें")}
            placeholder={translate("What are you looking for?", "आप क्या ढूँढ रहे हैं?")}
            value={term}
            onChange={(event) => setTerm(event.target.value)}
            maxLength={150}
            autoComplete="off"
          />
          {term && (
            <button
              type="button"
              className="navSearchClear"
              aria-label={translate("Clear search", "खोज साफ़ करें")}
              onClick={() => setTerm("")}
            >
              <X size={16} aria-hidden="true" />
            </button>
          )}
          <button type="submit" aria-label={translate("Search products in catalogue", "उत्पाद सूची में उत्पाद खोजें")}>
            <ArrowRight size={18} aria-hidden="true" />
          </button>
        </form>
        {p.onLocation && <button type="button" className="navLocationMobile" onClick={p.onLocation} aria-label={"Change delivery location: " + (p.locationLabel || "Choose area")}><MapPin size={16} aria-hidden="true" /><span>{p.locationLabel || "Choose delivery area"}</span><ChevronDown size={13} /></button>}
        <nav aria-label={translate("Shopping navigation", "खरीदारी नेविगेशन")}>
          <a
            href={p.catalogHref}
            onClick={p.catalogHref === "#catalog" ? () => browse() : undefined}
          >{translate("Shop", "खरीदारी")}</a>
          <button aria-haspopup="dialog" aria-expanded={mode === "menu"} aria-controls="shopping-navigation-dialog" onClick={() => setMode("menu")}>{translate("Categories", "श्रेणियाँ")}<ChevronDown size={13} />
          </button>
          <button onClick={p.onOrders}>{translate("My orders", "मेरे ऑर्डर")}</button>
          {reelsAvailable && <a href="/reels" aria-current={location.pathname === "/reels" ? "page" : undefined}>{translate("Reels", "रील्स")}</a>}
          <a href="/refer-and-earn">{translate("Refer & Earn", "रेफ़र करें और कमाएँ")}</a>
          <a className="navDownloadLink" href="/#download-app"><Smartphone size={16} aria-hidden="true" />{translate("Get the app", "ऐप डाउनलोड करें")}</a>
        </nav>
        <div className="barTools">
          <button
            className="navMobileMenu"
            aria-haspopup="dialog"
            aria-expanded={mode === "menu"}
            aria-controls="shopping-navigation-dialog"
            aria-label={translate("Open shopping menu", "खरीदारी मेन्यू खोलें")}
            onClick={() => setMode("menu")}
          >
            <Menu />
          </button>
          <button
            className="navSearchTrigger"
            aria-haspopup="dialog"
            aria-expanded={mode === "search"}
            aria-controls="shopping-navigation-dialog"
            aria-label={translate("Search catalog", "उत्पाद सूची में खोजें")}
            onClick={() => setMode("search")}
          >
            <Search />
          </button>
          <button
            type="button"
            className="navLanguageToggle"
            role="switch"
            aria-label="Language: English / Hindi"
            aria-checked={lang === "hi"}
            data-language={lang}
            onClick={() => setLang(lang === "en" ? "hi" : "en")}
          >
            <span className="navLanguageToggleThumb" aria-hidden="true" />
            <span lang="en" aria-hidden="true">EN</span>
            <span lang="hi" aria-hidden="true">हिंदी</span>
          </button>
          <button
            className="navSavedTrigger"
            aria-label={translate("Saved products (", "सहेजे उत्पाद (") + p.savedCount + ")"}
            aria-pressed={p.savedActive}
            onClick={p.onSaved}
          >
            <Heart fill={p.savedActive ? "currentColor" : "none"} />
          </button>
          {p.signedIn && (
            <button aria-label={translate("Account", "खाता")} onClick={p.onAccount}>
              <UserRound />
            </button>
          )}
          {p.signedIn ? (
            <button
              className="bagButton"
              aria-label={translate(`Cart, ${p.quantity} items`, `कार्ट में ${p.quantity} उत्पाद`)}
              onClick={p.onBag}
            >
              <ShoppingBag size={17} aria-hidden="true" />
              <span>{translate("Cart", "कार्ट")}</span> <b>{p.quantity}</b>
              <span className="sr-only">
                {translate(p.quantity === 1 ? " item" : " items", " उत्पाद")}
              </span>
            </button>
          ) : (
            <button
              className="bagButton"
              aria-label={translate("Login", "लॉगिन")}
              onClick={p.onAccount}
            >
              <UserRound size={17} aria-hidden="true" />
              <span>{translate("Login", "लॉगिन")}</span>
            </button>
          )}
        </div>
      </header>
      <nav className="shopDock" aria-label={translate("Mobile shopping shortcuts", "मोबाइल खरीदारी के विकल्प")}>
        {reelsAvailable && <a href="/reels" aria-label={translate("Reels", "रील्स")}>▷ {translate("Reels", "रील्स")}</a>}
        <button onClick={() => browse()}>
          <ShoppingBag />{translate("Shop", "खरीदारी")}</button>
        <button onClick={() => setMode("search")}>
          <Search />{translate("Search", "खोजें")}</button>
        <button onClick={p.onSaved} aria-pressed={p.savedActive}>
          <Heart />{translate("Saved", "सहेजे हुए")}</button>
        <button onClick={p.signedIn ? p.onOrders : p.onAccount}>
          <UserRound />
          {p.signedIn ? translate("Orders", "ऑर्डर") : translate("Login", "लॉगिन")}
        </button>
      </nav>
      {mode && (
        <dialog
          id="shopping-navigation-dialog"
          className="shopNavDialog"
          data-mode={mode}
          ref={dialog}
          aria-labelledby="navDialogTitle"
          onCancel={() => setMode("")}
          onClick={(e) => {
            if (e.target === dialog.current) {
              const r = dialog.current.getBoundingClientRect();
              if (
                e.clientX < r.left ||
                e.clientX > r.right ||
                e.clientY < r.top ||
                e.clientY > r.bottom
              )
                setMode("");
            }
          }}
          onKeyDown={(e) => {
            if (mode !== "search" || !["ArrowDown", "ArrowUp"].includes(e.key))
              return;
            const targets = Array.from(
              dialog.current?.querySelectorAll<HTMLElement>(
                "input, [data-suggestion]",
              ) ?? [],
            );
            const i = targets.indexOf(document.activeElement as HTMLElement);
            if (!targets.length || i < 0) return;
            e.preventDefault();
            targets[
              (i + (e.key === "ArrowDown" ? 1 : -1) + targets.length) %
                targets.length
            ].focus();
          }}
        >
          <div className="navHeading">
            <h2 id="navDialogTitle">
              {mode === "search" ? translate("Search the bazaar", "बाज़ार में खोजें") : translate("Departments", "श्रेणियाँ")}
            </h2>
            <button aria-label={translate("Close navigation", "मेन्यू बंद करें")} onClick={() => setMode("")}>
              <X />
            </button>
          </div>
          {mode === "search" ? (
            <>
              <form
                className="navSearch"
                onSubmit={(e) => {
                  e.preventDefault();
                  browse("", term);
                }}
              >
                <Search size={18} aria-hidden="true" />
                <input
                  ref={input}
                  value={term}
                  onChange={(e) => setTerm(e.target.value)}
                  aria-label={translate("Find products or categories", "उत्पाद या श्रेणियाँ खोजें")}
                  placeholder={translate("Find products or categories", "उत्पाद या श्रेणियाँ खोजें")}
                  autoComplete="off"
                  maxLength={150}
                />
                {term && (
                  <button
                    type="button"
                    className="navSearchClear"
                    aria-label={translate("Clear search", "खोज साफ़ करें")}
                    onClick={() => {
                      setTerm("");
                      input.current?.focus();
                    }}
                  >
                    <X size={16} aria-hidden="true" />
                  </button>
                )}
                <button type="submit" aria-label={translate("Show all results", "सभी नतीजे देखें")}>
                  <ArrowRight size={18} aria-hidden="true" />
                </button>
              </form>
              {!term && recent.length > 0 && (
                <>
                  <h3>{translate("Recent searches", "हाल की खोजें")}</h3>
                  <div className="navChips">
                    {recent.map((s) => (
                      <button
                        data-suggestion
                        key={s}
                        onClick={() => browse("", s)}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </>
              )}
              {categoryMatches.length > 0 && (
                <>
                  <h3>{translate("Categories", "श्रेणियाँ")}</h3>
                  <div className="navChips">
                    {categoryMatches.slice(0, 6).map((c) => (
                      <button
                        data-suggestion
                        key={c._id}
                        onClick={() => browse(c._id)}
                      >
                        {categoryName(c.name)}
                      </button>
                    ))}
                  </div>
                </>
              )}
              <p role="status">{status}</p>
              {matches.map((item) => (
                <button
                  data-suggestion
                  className="navProduct"
                  key={item._id}
                  onClick={() => {
                    remember(term.trim());
                    setMode("");
                    p.onProduct(item);
                  }}
                >
                  {item.thumbnail && (
                    <img
                      alt=""
                      src={photo(item.thumbnail)}
                      width="44"
                      height="44"
                    />
                  )}
                  <span>{item.name}</span>
                  <b>{currency(item.price)}</b>
                </button>
              ))}
            </>
          ) : (
            <div className="navMenuLayout">
              <div className="navDepartmentList">
                <button onClick={() => browse()}>{translate("All products", "सभी उत्पाद")}<ArrowRight />
                </button>
                {p.categories.map((c) => (
                  <button key={c._id} onClick={() => browse(c._id)}>
                    {categoryName(c.name)}
                    <ArrowRight />
                  </button>
                ))}
              </div>
              <nav className="navMenuLinks" aria-label={translate("More from OHO E-Bazar", "ओहो ई-बाज़ार के साथ और भी")}>
                <button
                  onClick={() => {
                    setMode("");
                    p.onOrders();
                  }}
                >{translate("My orders", "मेरे ऑर्डर")}</button>
                {p.onWallet ? (
                  <button
                    onClick={() => {
                      setMode("");
                      p.onWallet?.();
                    }}
                  >{translate("OHO Wallet", "ओहो वॉलेट")}</button>
                ) : null}
                <a href="/refer-and-earn">{translate("Refer & Earn", "रेफ़र करें और कमाएँ")}</a>
                <a className="navDownloadLink" href="/#download-app" onClick={() => setMode("")}><Smartphone size={18} aria-hidden="true" />{translate("Get the app", "ऐप डाउनलोड करें")}</a>
              </nav>
            </div>
          )}
        </dialog>
      )}
    </>
  );
}

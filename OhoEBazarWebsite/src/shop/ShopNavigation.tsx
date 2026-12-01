import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  ChevronDown,
  Heart,
  Menu,
  Search,
  ShoppingBag,
  UserRound,
  X,
} from "lucide-react";
import { currency, photo, request, type Option, type Product } from "./api";
import "./navigation.css";

type Props = {
  categories: Option[];
  quantity: number;
  savedCount: number;
  savedActive: boolean;
  onCatalog: (category: string, query: string) => void;
  onProduct: (p: Product) => void;
  onSaved: () => void;
  onAccount: () => void;
  onOrders: () => void;
  onBag: () => void;
};
export default function ShopNavigation(p: Props) {
  // Transparent over the hero (first 80px), hidden while scrolling down, shown again on scroll up.
  const [chrome, setChrome] = useState({ top: true, hidden: false });
  useEffect(() => {
    let last = scrollY;
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const y = scrollY;
        const down = y > last + 4;
        const up = y < last - 4;
        if (down || up || y < 80) last = y;
        setChrome((c) => {
          const next = { top: y < 80, hidden: y < 240 ? false : down ? true : up ? false : c.hidden };
          return next.top === c.top && next.hidden === c.hidden ? c : next;
        });
      });
    };
    addEventListener("scroll", onScroll, { passive: true });
    return () => {
      removeEventListener("scroll", onScroll);
      cancelAnimationFrame(raf);
    };
  }, []);
  const [mode, setMode] = useState<"search" | "menu" | "">("");
  const [term, setTerm] = useState("");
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
    setStatus("Searching…");
    const timer = window.setTimeout(async () => {
      try {
        const r = await request<Product>(
          "/public/products?limit=6&search=" + encodeURIComponent(q),
          "",
          undefined,
          ac.signal,
        );
        if (!ac.signal.aborted) {
          setMatches(r.data);
          setStatus(r.data.length ? "" : "No matching products.");
        }
      } catch {
        if (!ac.signal.aborted)
          setStatus("Suggestions are unavailable. Try the full catalog.");
      }
    }, 220);
    return () => {
      clearTimeout(timer);
      ac.abort();
    };
  }, [term, mode]);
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
    c.name.toLowerCase().includes(term.trim().toLowerCase()),
  );
  return (
    <>
      <a className="shopSkip" href="#catalog">
        Skip to products
      </a>
      <header className="bar" data-top={chrome.top} data-hidden={chrome.hidden}>
        <a className="brand" href="/" aria-label="OHO E-Bazar home">
          <img src="/oho-logo.png" alt="OHO E-Bazar" width="80" height="42" />
        </a>
        <nav aria-label="Shopping navigation">
          <a href="#catalog" onClick={() => browse()}>
            Shop
          </a>
          <button onClick={() => setMode("menu")}>
            Categories <ChevronDown size={13} />
          </button>
          <button onClick={p.onOrders}>My orders</button>
          <a href="/#story">Our story</a>
        </nav>
        <div className="barTools">
          <button
            className="navMobileMenu"
            aria-label="Open shopping menu"
            onClick={() => setMode("menu")}
          >
            <Menu />
          </button>
          <button aria-label="Search catalog" onClick={() => setMode("search")}>
            <Search />
          </button>
          <button
            aria-label={"Saved products (" + p.savedCount + ")"}
            aria-pressed={p.savedActive}
            onClick={p.onSaved}
          >
            <Heart fill={p.savedActive ? "currentColor" : "none"} />
          </button>
          <button aria-label="Account" onClick={p.onAccount}>
            <UserRound />
          </button>
          <button
            className="bagButton"
            onClick={p.onBag}
            aria-label={"Shopping bag, " + p.quantity + " items"}
          >
            <ShoppingBag size={17} />
            <span>Bag</span>
            <b>{p.quantity}</b>
          </button>
        </div>
      </header>
      <nav className="shopDock" aria-label="Mobile shopping shortcuts">
        <button onClick={() => browse()}>
          <ShoppingBag />
          Shop
        </button>
        <button onClick={() => setMode("search")}>
          <Search />
          Search
        </button>
        <button onClick={p.onSaved} aria-pressed={p.savedActive}>
          <Heart />
          Saved
        </button>
        <button onClick={p.onOrders}>
          <UserRound />
          Orders
        </button>
      </nav>
      {mode && (
        <dialog
          className="shopNavDialog"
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
              {mode === "search" ? "Search the bazaar" : "Departments"}
            </h2>
            <button aria-label="Close navigation" onClick={() => setMode("")}>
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
                <Search aria-hidden="true" />
                <input
                  ref={input}
                  value={term}
                  onChange={(e) => setTerm(e.target.value)}
                  aria-label="Find products or categories"
                  placeholder="Find products or categories"
                  autoComplete="off"
                  maxLength={150}
                />
                <button aria-label="Show all results">
                  <ArrowRight />
                </button>
              </form>
              {!term && recent.length > 0 && (
                <>
                  <h3>Recent searches</h3>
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
                  <h3>Categories</h3>
                  <div className="navChips">
                    {categoryMatches.slice(0, 6).map((c) => (
                      <button
                        data-suggestion
                        key={c._id}
                        onClick={() => browse(c._id)}
                      >
                        {c.name}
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
            <>
              <div className="navDepartmentList">
                <button onClick={() => browse()}>
                  All products <ArrowRight />
                </button>
                {p.categories.map((c) => (
                  <button key={c._id} onClick={() => browse(c._id)}>
                    {c.name}
                    <ArrowRight />
                  </button>
                ))}
              </div>
              <div className="navChips">
                <button
                  onClick={() => {
                    setMode("");
                    p.onOrders();
                  }}
                >
                  My orders
                </button>
                <a href="/#story">Our story · हमारी कहानी</a>
              </div>
            </>
          )}
        </dialog>
      )}
    </>
  );
}

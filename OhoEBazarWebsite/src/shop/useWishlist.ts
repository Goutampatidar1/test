import { useEffect, useRef, useState } from "react";
import { request, type Product } from "./api";

function guestList(): Product[] {
  try {
    const raw = JSON.parse(localStorage.getItem("oho.shop.saved") ?? "[]");
    return Array.isArray(raw)
      ? raw.filter((row) => row && typeof row._id === "string")
      : [];
  } catch {
    return [];
  }
}

export function useWishlist(token: string) {
  const [guest, setGuest] = useState(guestList);
  const [account, setAccount] = useState<{
    session: string;
    rows: Product[];
  } | null>(null);
  const [issue, setIssue] = useState("");
  const [revision, reload] = useState(0);
  const changing = useRef(false);
  const currentSession = useRef(token);
  currentSession.current = token;
  useEffect(() => {
    setIssue("");
    setAccount(null);
    if (!token) return;
    const ac = new AbortController();
    async function list() {
      const rows: Product[] = [];
      let page = 1;
      while (true) {
        const r = await request<Product>(
          "/user/wishlist?limit=100&page=" + page,
          token,
          undefined,
          ac.signal,
        );
        rows.push(...r.data);
        if (page >= (r.pagination?.pages ?? 1)) break;
        page++;
      }
      if (!ac.signal.aborted) setAccount({ session: token, rows });
    }
    void list().catch((e) => {
      if (!ac.signal.aborted) setIssue(e.message);
    });
    return () => ac.abort();
  }, [token, revision]);
  async function toggle(p: Product) {
    const swap = (rows: Product[], include: boolean) =>
      include
        ? [p, ...rows.filter((row) => row._id !== p._id)]
        : rows.filter((row) => row._id !== p._id);
    if (!token) {
      const rows = swap(guest, !guest.some((row) => row._id === p._id));
      setGuest(rows);
      try {
        localStorage.setItem("oho.shop.saved", JSON.stringify(rows));
      } catch {
        /* Session-only when storage is full. */
      }
      return;
    }
    if (changing.current || account?.session !== token) return;
    changing.current = true;
    try {
      const r = await request<{ isWishlisted: boolean }>(
        "/user/wishlist/" + p._id,
        token,
        {},
      );
      if (currentSession.current === token) {
        setAccount(
          (prev) =>
            prev && {
              session: token,
              rows: swap(prev.rows, r.data[0].isWishlisted),
            },
        );
        setIssue("");
      }
    } catch (e) {
      if (currentSession.current === token) setIssue((e as Error).message);
    } finally {
      changing.current = false;
    }
  }
  return {
    favorites: token ? (account?.session === token ? account.rows : []) : guest,
    toggleSaved: toggle,
    wishlistError: issue,
    retryWishlist: () => reload((n) => n + 1),
    wishlistLoading: !!token && account?.session !== token && !issue,
  };
}

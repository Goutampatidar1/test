import { useEffect, useState } from "react";
import { Star } from "lucide-react";
import { request } from "./api";
import ReviewForm from "./ReviewForm";
import { useStoreI18n } from "../i18n/LanguageProvider";
import "./ProductReviews.css";

type Review = { _id?: string; rating: number; review?: string; createdAt?: string; user?: { name?: string } | null };

/** Rating breakdown (5 → 1 stars) and recent reviews from the public reviews API. */
export default function ProductReviews({ productId, token = "" }: { productId: string; token?: string }) {
  const { translate } = useStoreI18n();
  const [rows, setRows] = useState<Review[] | null>(null);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState(false);
  const [version, retry] = useState(0);
  useEffect(() => {
    const ac = new AbortController();
    setRows(null);
    setError(false);
    request<Review>("/public/product-reviews/" + encodeURIComponent(productId) + "?limit=50", "", undefined, ac.signal)
      .then((r) => {
        setRows(r.data);
        setTotal(r.pagination?.total ?? r.data.length);
      })
      .catch(() => !ac.signal.aborted && setError(true));
    return () => ac.abort();
  }, [productId, version]);

  if (error) return <div className="reviewsNote" role="status"><p>{translate("Reviews could not be loaded.", "समीक्षाएँ लोड नहीं हो सकीं।")}</p><button className="textBtn" onClick={() => retry(value => value + 1)}>{translate("Try again", "फिर कोशिश करें")}</button></div>;
  if (!rows) return <p className="reviewsNote">{translate("Loading reviews…", "समीक्षाएँ लोड हो रही हैं…")}</p>;
  const editor = token ? <ReviewForm productId={productId} token={token} onSaved={() => retry(value => value + 1)} /> : <p className="reviewsNote">{translate("Sign in to share your review.", "अपनी समीक्षा देने के लिए लॉगिन करें।")}</p>;
  if (!rows.length) return <div><p className="reviewsNote">{translate("No reviews yet.", "अभी कोई समीक्षा नहीं है।")}</p>{editor}</div>;
  const counts = [5, 4, 3, 2, 1].map((s) => rows.filter((r) => Math.round(r.rating) === s).length);
  const average = rows.reduce((n, r) => n + r.rating, 0) / rows.length;
  return (
    <div className="reviews">
      <p className="reviewsAverage">
        <strong>{average.toFixed(1)}</strong> / 5 · {total} {translate(total === 1 ? "review" : "reviews", total === 1 ? "समीक्षा" : "समीक्षाएँ")}
      </p>
      <ul className="reviewsBars" aria-label={translate("Rating breakdown", "रेटिंग का विवरण")}>
        {counts.map((c, i) => (
          <li key={i}>
            <span>
              {5 - i} <Star size={12} aria-hidden="true" />
            </span>
            <span className="reviewsBar" aria-hidden="true">
              <span style={{ transform: `scaleX(${c / rows.length})` }} />
            </span>
            <span>{c}</span>
          </li>
        ))}
      </ul>
      {total > rows.length && <p className="reviewsNote">{translate(`Average and breakdown are based on the latest ${rows.length} reviews.`, `औसत और विवरण नवीनतम ${rows.length} समीक्षाओं पर आधारित हैं।`)}</p>}
      <ul className="reviewsList">
        {rows.slice(0, 5).map((r, i) => (
          <li key={r._id ?? i}>
            <b>{"★".repeat(Math.round(r.rating))}</b> <span className="sr-only">{translate(`${r.rating} out of 5`, `5 में से ${r.rating}`)}</span>
            {r.review && <p>{r.review}</p>}
            <small>{r.user?.name || translate("Shopper", "खरीदार")}</small>
          </li>
        ))}
      </ul>
      {editor}
    </div>
  );
}

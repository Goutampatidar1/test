import { useEffect, useState } from "react";
import { Star } from "lucide-react";
import { request } from "./api";
import ReviewForm from "./ReviewForm";
import "./ProductReviews.css";

type Review = { _id?: string; rating: number; review?: string; createdAt?: string; user?: { name?: string } | null };

/** Rating breakdown (5 → 1 stars) and recent reviews from the public reviews API. */
export default function ProductReviews({ productId, token = "" }: { productId: string; token?: string }) {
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

  if (error) return <div className="reviewsNote" role="status"><p>Reviews could not be loaded.</p><button className="textBtn" onClick={() => retry(value => value + 1)}>Try again</button></div>;
  if (!rows) return <p className="reviewsNote">Loading reviews…</p>;
  const editor = token ? <ReviewForm productId={productId} token={token} onSaved={() => retry(value => value + 1)} /> : <p className="reviewsNote">Sign in to share your review.</p>;
  if (!rows.length) return <div><p className="reviewsNote">No reviews yet.</p>{editor}</div>;
  const counts = [5, 4, 3, 2, 1].map((s) => rows.filter((r) => Math.round(r.rating) === s).length);
  const average = rows.reduce((n, r) => n + r.rating, 0) / rows.length;
  return (
    <div className="reviews">
      <p className="reviewsAverage">
        <strong>{average.toFixed(1)}</strong> / 5 · {total} {total === 1 ? "review" : "reviews"}
      </p>
      <ul className="reviewsBars" aria-label="Rating breakdown">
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
      {total > rows.length && <p className="reviewsNote">Average and breakdown are based on the latest {rows.length} reviews.</p>}
      <ul className="reviewsList">
        {rows.slice(0, 5).map((r, i) => (
          <li key={r._id ?? i}>
            <b>{"★".repeat(Math.round(r.rating))}</b> <span className="sr-only">{r.rating} out of 5</span>
            {r.review && <p>{r.review}</p>}
            <small>{r.user?.name || "Shopper"}</small>
          </li>
        ))}
      </ul>
      {editor}
    </div>
  );
}

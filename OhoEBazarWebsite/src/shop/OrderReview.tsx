import { useEffect, useState } from "react";
import { Star } from "lucide-react";
import { request } from "./api";
import AccountFeedback from "./AccountFeedback";
import "./order-review.css";

type Review = { rating: number; review?: string };
export default function OrderReview({ productId, token, name }: { productId: string; token: string; name: string }) {
  const [saved, setSaved] = useState<Review | null>(null);
  const [rating, setRating] = useState(0);
  const [review, setReview] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ message: string; success: boolean } | null>(null);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const ac = new AbortController();
    setLoading(true); setError("");
    void request<Review>("/user/product-review/" + productId, token, undefined, ac.signal)
      .then(response => { if (!ac.signal.aborted) { const row = response.data[0] || null; setSaved(row); setRating(row?.rating || 0); setReview(row?.review || ""); setLoading(false); } })
      .catch(failure => { if (!ac.signal.aborted) { setError(failure.message); setLoading(false); } });
    return () => ac.abort();
  }, [productId, token, retry]);
  if (loading) return <p role="status">Loading your rating…</p>;
  return <details className="orderReview">
    <summary><Star size={17} aria-hidden="true" />{saved ? `Edit your rating (${saved.rating}/5)` : "Rate this product"}</summary>
    {error && !busy && <p role="alert">{error} <button type="button" onClick={() => setRetry(value => value + 1)}>Reload review</button></p>}
    <form aria-label={"Review " + name} onSubmit={async event => {
      event.preventDefault(); if (busy || !rating) return;
      setBusy(true); setError(""); setNotice("");
      try {
        const response = await request<Review>("/user/product-review/" + productId, token, { rating, review: review.trim() });
        const row = response.data[0];
        if (!row) throw Error("Your review could not be confirmed. Please reload and try again.");
        setSaved(row); setRating(row.rating); setReview(row.review || ""); setNotice("Your rating and review have been saved.");
        setFeedback({ message: "Your rating and review have been saved.", success: true });
      } catch (failure) { setError((failure as Error).message); setFeedback({ message: (failure as Error).message, success: false }); }
      finally { setBusy(false); }
    }}>
      <fieldset disabled={busy}><legend>Your rating</legend><div className="orderReviewStars">
        {[1, 2, 3, 4, 5].map(value => <label key={value}>
          <input type="radio" name={"rating-" + productId} value={value} checked={rating === value} onChange={() => setRating(value)} required aria-label={`${value} out of 5 stars`} />
          <Star size={28} aria-hidden="true" fill={value <= rating ? "currentColor" : "none"} />
        </label>)}
      </div></fieldset>
      <label className="orderReviewText">Your review (optional)<textarea value={review} onChange={event => setReview(event.target.value)} maxLength={1000} rows={3} disabled={busy} /></label>
      <button className="primary" type="submit" disabled={busy || !rating}>{busy ? "Saving…" : saved ? "Update review" : "Submit review"}</button>
      {notice && <p role="status">{notice}</p>}
    </form>
    {feedback && <AccountFeedback title={feedback.success ? "Review saved" : "Review could not be saved"} message={feedback.message} success={feedback.success} onClose={() => setFeedback(null)} />}
  </details>;
}

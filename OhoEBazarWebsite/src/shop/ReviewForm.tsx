import { useEffect, useState } from "react";
import { request } from "./api";
import { useStoreI18n } from "../i18n/LanguageProvider";
import SavedProductReview from "./SavedProductReview";

type SavedReview = { rating: number; review?: string };

export default function ReviewForm({
  productId,
  token,
  onSaved,
}: {
  productId: string;
  token: string;
  onSaved: () => void;
}) {
  const { translate } = useStoreI18n();
  const [saved, setSaved] = useState<SavedReview | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [version, retry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setSaved(null);
    request<SavedReview>(
      "/user/product-review/" + productId,
      token,
      undefined,
      controller.signal,
    )
      .then((response) => {
        if (!controller.signal.aborted) {
          setSaved(response.data[0] ?? null);
          setMessage("");
          setLoading(false);
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted) setMessage(error.message);
      });
    return () => controller.abort();
  }, [productId, token, version]);

  if (loading)
    return (
      <p role="status">
        {message || translate("Loading your review…", "आपकी समीक्षा लोड हो रही है…")}{" "}
        {message && (
          <button
            className="textBtn"
            onClick={() => retry((value) => value + 1)}
          >
            {translate("Retry", "फिर कोशिश करें")}
          </button>
        )}
      </p>
    );
  if (saved) return <SavedProductReview rating={saved.rating} review={saved.review} />;
  return (
    <details className="reviewEditor">
      <summary>{translate("Write a review", "समीक्षा लिखें")}</summary>
      <form
        className="formGrid"
        onSubmit={async (event) => {
          event.preventDefault();
          if (busy) return;
          const fields = new FormData(event.currentTarget);
          const review = {
            rating: Number(fields.get("rating")),
            review: String(fields.get("review") || "").trim(),
          };
          setBusy(true);
          setMessage("");
          try {
            const response = await request<SavedReview>("/user/product-review/" + productId, token, review);
            const savedReview = response.data[0];
            if (!savedReview) throw Error("Your review could not be confirmed. Please reload and try again.");
            setSaved(savedReview);
            setMessage("Your review has been saved.");
            onSaved();
          } catch (error) {
            setMessage((error as Error).message);
            const current = await request<SavedReview>("/user/product-review/" + productId, token).catch(() => null);
            if (current?.data[0]) { setSaved(current.data[0]); onSaved(); }
          } finally {
            setBusy(false);
          }
        }}
      >
        <label>
          {translate("Your rating", "आपकी रेटिंग")}
          <select
            name="rating"
            required
            defaultValue=""
            disabled={busy}
          >
            <option value="" disabled>
              {translate("Choose a rating", "रेटिंग चुनें")}
            </option>
            {[5, 4, 3, 2, 1].map((rating) => (
              <option key={rating} value={rating}>
                {translate(`${rating} out of 5`, `5 में से ${rating}`)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {translate("Your review", "आपकी समीक्षा")}
          <textarea
            name="review"
            rows={4}
            maxLength={1000}
            defaultValue=""
            disabled={busy}
          />
        </label>
        <button className="primary" disabled={busy}>
          {busy ? translate("Saving…", "सहेजा जा रहा है…") : translate("Save review", "समीक्षा सहेजें")}
        </button>
        {message && <p role="status">{message === "Your review has been saved." ? translate(message, "आपकी समीक्षा सहेज ली गई है।") : message}</p>}
      </form>
    </details>
  );
}

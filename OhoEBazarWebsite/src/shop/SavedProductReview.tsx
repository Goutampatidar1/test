import { Star } from "lucide-react";
import { useStoreI18n } from "../i18n/LanguageProvider";
import "./order-review.css";

export default function SavedProductReview({ rating, review }: { rating: number; review?: string }) {
  const { translate } = useStoreI18n();
  return <section className="savedProductReview" aria-label={translate("Your saved rating", "आपकी सहेजी गई रेटिंग")}>
    <p><Star size={18} fill="currentColor" aria-hidden="true" /><strong>{translate(`Your rating: ${rating}/5`, `आपकी रेटिंग: ${rating}/5`)}</strong></p>
    {review && <p>{review}</p>}
    <small>{translate("Submitted ratings cannot be edited.", "सहेजी गई रेटिंग बदली नहीं जा सकती।")}</small>
  </section>;
}

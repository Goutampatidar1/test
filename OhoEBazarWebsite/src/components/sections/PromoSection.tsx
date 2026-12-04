import { ArrowUpRight } from "lucide-react";
import { Cutout, RemoteImage } from "@/components/media/Photo";
import { SplitTextReveal } from "@/components/motion/SplitTextReveal";
import { useI18n } from "@/i18n/LanguageProvider";
import { resolveMediaUrl } from "@/lib/api";
import { isPlaceholder } from "@/lib/media";
import { productPath } from "@/lib/store-routes";
import type { PublicHotDeal } from "@/lib/types";
import "./promoSection.css";

export function PromoSection({ hotDeals, fashionId }: { hotDeals: PublicHotDeal[]; fashionId?: string }) {
  const { t, lang } = useI18n();
  const hindi = lang === "hi";
  const deals = hotDeals.filter(deal => deal.name || deal.title).slice(0, 4);
  const shopLink = fashionId ? "/shop?category=" + encodeURIComponent(fashionId) + "#catalog" : "/shop#catalog";

  return (
    <section id="promotions" data-nav="dark" aria-labelledby="promo-title" className="promoSection">
      <div className="frame promoLayout">
        <div className="promoCopy">
          <SplitTextReveal id="promo-title" trigger="manual" lines={t.promo.lines} />
          <p>{t.promo.body}</p>
          <a className="promoShopLink" href={shopLink}>
            {fashionId ? (hindi ? "फ़ैशन देखें" : "Shop fashion") : (hindi ? "उत्पाद देखें" : "Browse products")}
            <ArrowUpRight size={18} aria-hidden="true" />
          </a>
          {deals.length > 0 && (
            <div className="promoDeals">
              <p>{t.promo.deals(hotDeals.length)}</p>
              <ul>
                {deals.map((deal, index) => {
                  const image = deal.image ?? deal.thumbnail;
                  const src = !isPlaceholder(image) ? resolveMediaUrl(image) : undefined;
                  return (
                    <li key={deal._id ?? index}>
                      {src && <RemoteImage src={src} alt="" />}
                      {deal._id && deal.name
                        ? <a href={productPath({ _id: deal._id, name: deal.name })}>{deal.name}</a>
                        : <span>{deal.title ?? deal.name}</span>}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
        <figure className="promoFigure">
          <div className="promoImage">
            <Cutout name="saree" alt={hindi ? "नारंगी और गुलाबी साड़ी" : "Orange and magenta saree"} sizes="(min-width: 900px) 36vw, 86vw" />
          </div>
          <figcaption>{t.promo.caption}</figcaption>
        </figure>
      </div>
    </section>
  );
}

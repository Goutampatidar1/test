import { useEffect, useState } from "react";
import { request } from "../../api";
import { useStoreI18n } from "../../../i18n/LanguageProvider";
import ThemeImage from "../ThemeImage";
import { categoryTint } from "../palette";
type Seller = { _id: string; name: string; shopName?: string; image?: string; logo?: string; coverImage?: string; city?: string; description?: string; shopDescription?: string; productCount?: number };
export default function SellersPage({ areaParams }: { areaParams: string }) {
  const { translate: t } = useStoreI18n();
  const [sellers, setSellers] = useState<Seller[]>([]), [error, setError] = useState(""), [loading, setLoading] = useState(true), [retry, setRetry] = useState(0);
  useEffect(() => {
    const ac = new AbortController(); setLoading(true); setError("");
    void request<Seller>("/public/vendors?limit=100&" + areaParams, "", undefined, ac.signal).then(r => setSellers(r.data)).catch(e => { if (!ac.signal.aborted) setError(e.message); }).finally(() => { if (!ac.signal.aborted) setLoading(false); }); return () => ac.abort();
  }, [areaParams, retry]);
  return <section className="wrap page"><div className="title"><h1>{t("Shop by seller", "विक्रेता से खरीदें")}</h1><p>{t("Discover your local bazaar.", "अपना स्थानीय बाज़ार खोजें।")}</p></div>
    {loading && <p role="status">{t("Finding shops…", "दुकानें खोजी जा रही हैं…")}</p>}{error && <p className="bad" role="alert">{error} <button className="text" onClick={() => setRetry(n => n + 1)}>{t("Retry", "फिर कोशिश करें")}</button></p>}
    {!loading && !error && !sellers.length && <div className="empty"><h2>{t("No shops found", "कोई दुकान नहीं मिली")}</h2><p>{t("Try another delivery area.", "दूसरा डिलीवरी क्षेत्र चुनें।")}</p></div>}
    <div className="sellers">{sellers.map(seller => <a key={seller._id} href={"/shop?vendor=" + encodeURIComponent(seller._id)}><span className="trio" style={{ background: categoryTint(seller._id) }}><ThemeImage src={seller.coverImage || seller.image || seller.logo} alt="" /></span><div className="shopCardInfo"><b>{seller.shopName || seller.name}</b>{(seller.shopDescription || seller.description) && <p className="shopCardDescription">{seller.shopDescription || seller.description}</p>}{seller.city && <small>{seller.city}</small>}{typeof seller.productCount === "number" && <small>{seller.productCount} {t(seller.productCount === 1 ? "product" : "products", "उत्पाद")}</small>}</div></a>)}</div>
  </section>;
}

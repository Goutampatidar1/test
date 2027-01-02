import type { CSSProperties } from "react";
import type { Category } from "../contracts";
import ThemeImage from "../ThemeImage";
import { categoryTint } from "../palette";
import { useStoreI18n } from "../../../i18n/LanguageProvider";

export default function CategoryStrip({ categories }: { categories: Category[] }) {
  const { categoryName, translate } = useStoreI18n();
  if (!categories.length) return null;
  return <section className="strip" aria-label={translate("Shop by category", "श्रेणी से खरीदें")}><div className="wrap">{categories.map((category, index) => <a key={category._id} href={`/shop?category=${encodeURIComponent(category._id)}#catalog`} style={{ "--d": `${Math.min(index, 12) * .05}s` } as CSSProperties}><span className="categoryPhoto" style={{ background: categoryTint(category._id) }}><ThemeImage src={category.image} alt="" loading="lazy" decoding="async" backgroundMode="auto" /></span>{categoryName(category.name)}</a>)}</div></section>;
}

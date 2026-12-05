import { useEffect, useState } from "react";
import { ArrowUpRight, Package, Truck } from "lucide-react";
import { currency, photo } from "../shop/api";
import { useStoreI18n } from "../i18n/LanguageProvider";
import {
  allIndiaPath,
  getAllIndiaCatalogue,
  type AllIndiaProduct,
} from "./catalog";
import "./all-india.css";

export function AllIndiaImage({
  product,
  eager = false,
}: {
  product: AllIndiaProduct;
  eager?: boolean;
}) {
  const { translate } = useStoreI18n();
  const [failed, setFailed] = useState(false);
  const source = photo(product.thumbnail || product.image);
  return source && !failed ? (
    <img
      src={source}
      alt={product.name}
      loading={eager ? "eager" : "lazy"}
      width="640"
      height="640"
      onError={() => setFailed(true)}
    />
  ) : (
    <span className="indiaMissing">
      <Package aria-hidden="true" />
      <span>{translate("Image unavailable", "तस्वीर उपलब्ध नहीं है")}</span>
    </span>
  );
}

export function AllIndiaPrice({ product }: { product: AllIndiaProduct }) {
  const finalPrice = product.finalPrice ?? product.price;
  return (
    <div className="indiaPrice">
      <strong>{currency(finalPrice)}</strong>
      {finalPrice != null &&
        product.price != null &&
        finalPrice < product.price && <del>{currency(product.price)}</del>}
    </div>
  );
}

export function AllIndiaCard({
  product,
  onOpen,
  eager = false,
}: {
  product: AllIndiaProduct;
  onOpen?: (product: AllIndiaProduct) => void;
  eager?: boolean;
}) {
  const { translate, categoryName } = useStoreI18n();
  const content = (
    <>
      <div className="indiaCardImage">
        <AllIndiaImage product={product} eager={eager} />
        <span className="indiaCardArrow">
          <ArrowUpRight size={18} aria-hidden="true" />
        </span>
      </div>
      <div className="indiaCardBody">
        <span className="indiaCategory">
          {product.category?.name ? categoryName(product.category.name) : translate("All India", "पूरे भारत में")}
        </span>
        <h3>{product.name}</h3>
        <AllIndiaPrice product={product} />
      </div>
    </>
  );
  return (
    <article className="indiaCard">
      {onOpen ? (
        <button
          type="button"
          className="indiaCardLink"
          onClick={() => onOpen(product)}
        >
          {content}
        </button>
      ) : (
        <a className="indiaCardLink" href={allIndiaPath(product)}>
          {content}
        </a>
      )}
    </article>
  );
}

export default function AllIndiaSection() {
  const { translate } = useStoreI18n();
  const [products, setProducts] = useState<AllIndiaProduct[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const controller = new AbortController();
    getAllIndiaCatalogue(
      new URLSearchParams({ limit: "6", page: "1" }),
      controller.signal,
    )
      .then((response) => {
        if (!controller.signal.aborted) setProducts(response.data);
      })
      .catch(() => {})
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, []);
  return (
    <section className="allIndiaPreview" aria-labelledby="all-india-heading">
      <div className="indiaSectionHeading">
        <div>
          <span className="indiaEyebrow">
            <Truck size={16} aria-hidden="true" /> {translate("Across India", "पूरे भारत में")}
          </span>
          <h2 id="all-india-heading">{translate("All India Products", "देशभर के उत्पाद")}</h2>
          <p>{translate("Explore a collection available to browse from every city.", "हर शहर से देखें हमारा खास उत्पाद संग्रह।")}</p>
        </div>
        <a href="/all-india" className="indiaBrowse">
          {translate("Explore collection", "संग्रह देखें")} <ArrowUpRight size={18} aria-hidden="true" />
        </a>
      </div>
      <div className="indiaPreviewGrid" aria-busy={loading}>
        {products.length > 0
          ? products.map((product) => (
              <AllIndiaCard key={product._id} product={product} />
            ))
          : Array.from({ length: 6 }, (_, index) => (
              <div
                className="indiaPreviewPlaceholder"
                key={index}
                aria-hidden="true"
              >
                <div className="indiaCardImage" />
                <div className="indiaCardBody">
                  <span />
                  <span />
                  <span />
                </div>
              </div>
            ))}
        {!loading && products.length === 0 && (
          <p className="indiaPreviewUnavailable" role="status">
            {translate("This collection is currently unavailable. Try exploring the shop.", "यह संग्रह अभी उपलब्ध नहीं है। दुकान में दूसरे उत्पाद देखें।")}
          </p>
        )}
      </div>
    </section>
  );
}

import { useRef, useState } from "react";
import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  Box,
  ChevronLeft,
  ChevronRight,
  Package,
  Tag,
} from "lucide-react";
import {
  motion,
  useReducedMotion,
  useScroll,
  useTransform,
} from "motion/react";
import { currency, photo, type Product } from "./api";

type Props = {
  products: Product[];
  onProduct: (product: Product) => void;
  onStudio: () => void;
  deferPhotos?: boolean;
};

function FeaturePhoto({
  product,
  priority = false,
  descriptive = false,
}: {
  product: Product;
  priority?: boolean;
  descriptive?: boolean;
}) {
  const src = photo(product.thumbnail || product.image);
  const [failed, setFailed] = useState("");
  return src && failed !== src ? (
    <img
      src={src}
      alt={descriptive ? product.name : ""}
      loading={priority ? "eager" : "lazy"}
      fetchPriority={priority ? "high" : "auto"}
      decoding="async"
      draggable={false}
      onError={() => setFailed(src)}
    />
  ) : (
    <Package
      aria-label={descriptive ? "Product photo unavailable" : undefined}
      aria-hidden={!descriptive}
    />
  );
}

function ProductHeadline({ name }: { name: string }) {
  const words = name.trim().split(/\s+/);
  const last = words.pop();
  return (
    <h1
      key={name}
      className={name.length > 36 ? "editionTitle longTitle" : "editionTitle"}
    >
      {words.length > 0 && <>{words.join(" ")} </>}
      <em>{last}</em>
    </h1>
  );
}

export default function Hero({
  products,
  onProduct,
  onStudio,
  deferPhotos = false,
}: Props) {
  const stage = useRef<HTMLElement>(null);
  const [selection, setSelection] = useState("");
  const current = Math.max(
    0,
    products.findIndex((p) => p._id === selection),
  );
  const product = products[current];
  const reduced = useReducedMotion();
  const { scrollYProgress } = useScroll({
    target: stage,
    offset: ["start start", "end start"],
  });
  const photoRise = useTransform(
    scrollYProgress,
    [0, 1],
    [0, reduced ? 0 : 22],
  );
  const offers = products.filter(
    (p) => p.hasDiscount && p.price != null && p.mrp != null && p.price < p.mrp,
  );
  const offer = offers[0];
  const choose = (offset: number) =>
    setSelection(
      products[(current + offset + products.length) % products.length]._id,
    );

  return (
    <section ref={stage} className="edition" aria-label="Featured products">
      {offer && (
        <button className="editionOffer" onClick={() => onProduct(offer)}>
          <Tag size={14} />
          {offer.name} <strong>{currency(offer.price)}</strong>
          <del>{currency(offer.mrp)}</del>
          <ArrowRight size={15} />
        </button>
      )}
      <div className="editionMain">
        <div className="editionCopy">
          <div className="editionLabel">
            <span>Featured collection</span>
            {product?.category?.name && <span>{product.category.name}</span>}
          </div>
          <ProductHeadline name={product?.name || "Explore the bazaar"} />
          {product?.shortDescription && (
            <p className="editionDescription">{product.shortDescription}</p>
          )}
          <div className="editionActions">
            {product && (
              <button className="editionBuy" onClick={() => onProduct(product)}>
                View product <ArrowUpRight size={19} />
              </button>
            )}
            <a href="#catalog">
              Shop all <ArrowDown size={16} />
            </a>
          </div>
          {product && (
            <div className="editionCommerce">
              <strong>{currency(product.price)}</strong>
              {product.hasDiscount &&
                product.mrp != null &&
                product.price != null &&
                product.mrp > product.price && (
                  <del>{currency(product.mrp)}</del>
                )}
              {product.vendor?.name && <span>{product.vendor.name}</span>}
            </div>
          )}
        </div>
        <div className="editionStage">
          {product && (
            <button
              className="editionImage"
              onClick={() => onProduct(product)}
              aria-label={"Inspect " + product.name}
            >
              <motion.span style={{ y: photoRise }} className="editionPhoto">
                <span key={product._id} className="editionPrint">
                  <FeaturePhoto
                    product={product}
                    priority={!deferPhotos}
                    descriptive
                  />
                </span>
              </motion.span>
            </button>
          )}
          <button className="editionStudio" onClick={onStudio}>
            <Box size={17} /> 3D studio <ArrowUpRight size={13} />
          </button>
          {products.length > 1 && (
            <div
              className="editionControls"
              aria-label="Featured product controls"
            >
              <button
                aria-label="Previous featured product"
                onClick={() => choose(-1)}
              >
                <ChevronLeft size={18} />
              </button>
              <span aria-live="polite">
                {current + 1} / {products.length}
              </span>
              <button
                aria-label="Next featured product"
                onClick={() => choose(1)}
              >
                <ChevronRight size={18} />
              </button>
            </div>
          )}
        </div>
      </div>
      {products.length > 1 && (
        <div
          className="editionStrip"
          role="group"
          aria-label="Select a featured product"
        >
          {products.map((item, index) => (
            <button
              key={item._id}
              onClick={() => setSelection(item._id)}
              aria-pressed={index === current}
            >
              <span className="editionThumb">
                <FeaturePhoto product={item} />
              </span>
              <span>{item.name}</span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

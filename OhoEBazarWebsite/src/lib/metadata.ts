import { productPath } from "./store-routes.ts";
export type SeoProduct = {
  _id: string;
  name: string;
  shortDescription?: string;
  description?: string;
  thumbnail?: string;
  price?: number | null;
  inStock?: boolean;
  rating?: number | null;
  ratingCount?: number;
};
export function pageMeta(origin: string, path: string, p?: SeoProduct | null) {
  const story = /^\/story\/?$/.test(path);
  const missing = !p && !story && !["/", "/shop", "/shop/"].includes(path);
  const title = p
    ? p.name + " | OHO E-Bazar"
    : story
      ? "Our story | OHO E-Bazar"
      : missing
        ? "Page unavailable | OHO E-Bazar"
        : "OHO E-Bazar | Shop the bazaar";
  const description = p
    ? (p.shortDescription || p.description || p.name).slice(0, 220)
    : story
      ? "Meet the people and local shops behind OHO E-Bazar."
      : "Explore products from local shops, compare prices and shop with OHO E-Bazar.";
  const url = origin + (p ? productPath(p) : story ? "/story" : "/");
  let image = origin + "/oho-logo.png";
  try {
    const u = new URL(p?.thumbnail || "/oho-logo.png", origin);
    if (/^https?:$/.test(u.protocol)) image = u.href;
  } catch {
    /* Use brand mark */
  }
  const nodes: object[] = [
    {
      "@type": "Organization",
      "@id": origin + "/#organization",
      name: "OHO E-Bazar",
      url: origin + "/",
      logo: origin + "/oho-logo.png",
    },
  ];
  if (p) {
    nodes.push({
      "@type": "Product",
      name: p.name,
      description,
      image,
      url,
      ...(Number.isFinite(p.price) && p.price! >= 0
        ? {
            offers: {
              "@type": "Offer",
              price: p.price,
              priceCurrency: "INR",
              url,
              ...(typeof p.inStock === "boolean"
                ? {
                    availability:
                      "https://schema.org/" +
                      (p.inStock ? "InStock" : "OutOfStock"),
                  }
                : {}),
            },
          }
        : {}),
      ...(p.rating &&
      p.rating >= 1 &&
      p.rating <= 5 &&
      p.ratingCount &&
      p.ratingCount > 0
        ? {
            aggregateRating: {
              "@type": "AggregateRating",
              ratingValue: p.rating,
              ratingCount: p.ratingCount,
            },
          }
        : {}),
    });
    nodes.push({
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Shop", item: origin + "/" },
        { "@type": "ListItem", position: 2, name: p.name, item: url },
      ],
    });
  }
  return {
    title,
    description,
    url,
    image,
    type: p ? "product" : "website",
    structured: { "@context": "https://schema.org", "@graph": nodes },
  };
}

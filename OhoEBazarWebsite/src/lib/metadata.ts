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
  catalog?: "all-india";
  isDemo?: boolean;
};

export function isPrivatePage(path: string) {
  return (
    /^\/(?:cart|checkout|account|orders|wallet)(?:\/|$)/.test(path) ||
    /^\/all-india\/(?:cart|checkout|orders)(?:\/|$)/.test(path) ||
    /^\/(?:refer-and-earn|refer(?:\/[^/]+)?)\/?$/.test(path)
  );
}

export function seoProductPath(product: SeoProduct) {
  return product.catalog === "all-india"
    ? "/all-india/products/" + product._id
    : productPath(product);
}

function plainText(value: string) {
  return value
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/\s+/g, " ")
    .trim();
}
export function pageMeta(origin: string, path: string, p?: SeoProduct | null) {
  path = path.replace(/\/$/, "") || "/";
  const story = /^\/story\/?$/.test(path);
  const allIndia =
    /^\/all-india(?:\/(?:cart|checkout|orders(?:\/[a-f\d]{24})?|products\/[a-f\d]{24}))?$/i.test(
      path,
    );
  const referrals = path === "/refer-and-earn" || path === "/refer" || /^\/refer\/[^/]+$/.test(path);
  const missing =
    !p &&
    !story &&
    !allIndia &&
    !referrals &&
    ![
      "/",
      "/shop",
      "/shop/",
      "/cart",
      "/checkout",
      "/account",
      "/wallet",
      "/orders",
      "/products",
      "/reels",
    ].includes(path) &&
    !/^\/(category|shop)\/[^/]+$/.test(path);
  const title = p
    ? p.name + " | OHO E-Bazar"
    : path === "/reels"
      ? "Shop Reels | OHO E-Bazar"
    : path === "/wallet"
      ? "OHO Wallet | OHO E-Bazar"
      : story
        ? "Our story | OHO E-Bazar"
        : allIndia
          ? "All India Products | OHO E-Bazar"
          : referrals
            ? "Refer & Earn | OHO E-Bazar"
            : missing
              ? "Page unavailable | OHO E-Bazar"
              : "OHO E-Bazar | Shop the bazaar";
  const description = p
    ? plainText(p.shortDescription || p.description || p.name).slice(0, 220)
    : allIndia
      ? "Explore the All India product collection on OHO E-Bazar from any city."
      : referrals
        ? "Share your OHO E-Bazar referral code and track invitations and wallet rewards."
        : story
          ? "Meet the people and local shops behind OHO E-Bazar."
          : "Explore products from local shops, compare prices and shop with OHO E-Bazar.";
  const url = origin + (p ? seoProductPath(p) : path);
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
      ...(!p.isDemo && Number.isFinite(p.price) && p.price! >= 0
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
        {
          "@type": "ListItem",
          position: 1,
          name: "Shop",
          item: origin + (p.catalog === "all-india" ? "/all-india" : "/shop"),
        },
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

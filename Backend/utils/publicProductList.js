const { toAbsoluteUploadUrl } = require("./mediaUrl");
const { formatRatingValue } = require("./productRating");

function formatInrAmount(amount) {
  const n = Number(amount) || 0;
  return `₹${n.toLocaleString("en-IN")}`;
}

function applyDiscount(price, discountType, discountValue) {
  const base = Number(price) || 0;
  const discount = Number(discountValue) || 0;
  if (discount <= 0) return base;
  if (discountType === "flat") return Math.max(0, base - discount);
  return Math.max(0, Math.round(base - (base * discount) / 100));
}

function resolveProductSellingPrice(product) {
  if (product.variantType === "multi" && Array.isArray(product.combinations) && product.combinations.length) {
    const active = product.combinations.filter((c) => c.status !== "inactive");
    if (active.length) {
      const prices = active.map((combo) =>
        applyDiscount(
          combo.price,
          product.discountType,
          combo.discountValue ?? product.discountValue
        )
      );
      const mrpPrices = active.map((c) => Number(c.price) || 0);
      return {
        price: Math.min(...prices),
        mrp: Math.min(...mrpPrices),
      };
    }
  }

  const mrp = Number(product.price) || 0;
  return {
    price: applyDiscount(mrp, product.discountType, product.discountValue),
    mrp,
  };
}

function resolveProductListSort(sort) {
  const key = String(sort || "").trim().toLowerCase();
  if (key === "price_asc" || key === "price_low" || key === "low_to_high") {
    return { price: 1, createdAt: -1 };
  }
  if (key === "price_desc" || key === "price_high" || key === "high_to_low") {
    return { price: -1, createdAt: -1 };
  }
  if (key === "name_asc" || key === "name") return { name: 1, createdAt: -1 };
  if (key === "name_desc") return { name: -1, createdAt: -1 };
  return { createdAt: -1 };
}

// Match resolveProductSellingPrice, including active variants and its whole-rupee
// percentage rounding, before pagination so global order matches visible cards.
function productSellingPriceExpression() {
  const discountedPriceExpression = (price, discount) => ({
    $max: [
      0,
      {
        $cond: [
          { $lte: [discount, 0] },
          price,
          {
            $cond: [
              { $eq: ["$discountType", "flat"] },
              { $subtract: [price, discount] },
              {
                $floor: {
                  $add: [
                    {
                      $multiply: [
                        price,
                        { $subtract: [1, { $divide: [discount, 100] }] },
                      ],
                    },
                    0.5,
                  ],
                },
              },
            ],
          },
        ],
      },
    ],
  });

  return {
    $let: {
      vars: {
        active: {
          $filter: {
            input: { $ifNull: ["$combinations", []] },
            as: "variant",
            cond: { $ne: ["$$variant.status", "inactive"] },
          },
        },
      },
      in: {
        $cond: [
          {
            $and: [
              { $eq: ["$variantType", "multi"] },
              { $gt: [{ $size: "$$active" }, 0] },
            ],
          },
          {
            $min: {
              $map: {
                input: "$$active",
                as: "variant",
                in: discountedPriceExpression("$$variant.price", {
                  $ifNull: [
                    "$$variant.discountValue",
                    { $ifNull: ["$discountValue", 0] },
                  ],
                }),
              },
            },
          },
          discountedPriceExpression(
            { $ifNull: ["$price", 0] },
            { $ifNull: ["$discountValue", 0] }
          ),
        ],
      },
    },
  };
}

const PRODUCT_SORT_OPTIONS = [
  { value: "price_desc", label: "Price - High to Low" },
  { value: "price_asc", label: "Price - Low to High" },
];

function parsePriceQuery(value) {
  if (value === undefined || value === null || value === "") return null;
  const n = Number(value);
  if (Number.isNaN(n) || n < 0) return null;
  return Math.round(n);
}

function parseProductPriceRange(query = {}) {
  const minPrice = parsePriceQuery(query.minPrice ?? query.priceMin ?? query.min);
  const maxPrice = parsePriceQuery(query.maxPrice ?? query.priceMax ?? query.max);
  if (minPrice != null && maxPrice != null && minPrice > maxPrice) {
    return { minPrice: maxPrice, maxPrice: minPrice };
  }
  return { minPrice, maxPrice };
}

function buildProductPriceRangeFilter(minPrice, maxPrice) {
  if (minPrice == null && maxPrice == null) return null;

  const range = {};
  if (minPrice != null) range.$gte = minPrice;
  if (maxPrice != null) range.$lte = maxPrice;

  return {
    $or: [
      { price: range },
      {
        combinations: {
          $elemMatch: {
            status: { $ne: "inactive" },
            price: range,
          },
        },
      },
    ],
  };
}

const PLATFORM_STORE_LABEL = "OHO E-BAZAR";

function isAdminCatalogProduct(product) {
  const role = String(product?.role || "").trim();
  return role === "Admin" || role === "admin";
}

function activePublicProductBaseFilter(extra = {}) {
  const { role, ...rest } = extra;
  const filter = {
    status: "active",
    adminApproved: true,
    ...rest,
  };
  if (role !== undefined) {
    filter.role = role;
  } else {
    filter.role = { $in: ["Vendor", "Admin", "admin"] };
  }
  return filter;
}

function resolvePublicProductSeller(product, vendorMap = new Map()) {
  const vendor = vendorMap.get(String(product?.addedById));
  if (vendor) return vendor;
  if (!isAdminCatalogProduct(product)) return null;
  return {
    _id: product.addedById,
    businessName: PLATFORM_STORE_LABEL,
    shopLogo: "",
  };
}

/** Min/max product price across the public catalog (single + active combination prices). */
function catalogPriceBoundsPipeline(matchFilter) {
  return [
    { $match: matchFilter },
    {
      $project: {
        prices: {
          $concatArrays: [
            ["$price"],
            {
              $map: {
                input: {
                  $filter: {
                    input: { $ifNull: ["$combinations", []] },
                    as: "c",
                    cond: { $ne: ["$$c.status", "inactive"] },
                  },
                },
                as: "c",
                in: "$$c.price",
              },
            },
          ],
        },
      },
    },
    { $unwind: "$prices" },
    {
      $group: {
        _id: null,
        minPrice: { $min: "$prices" },
        maxPrice: { $max: "$prices" },
      },
    },
  ];
}

async function getCatalogPriceBounds(ProductModel, extraFilter = {}) {
  const productFilter = activePublicProductBaseFilter(extraFilter);
  const priceStats = await ProductModel.aggregate(catalogPriceBoundsPipeline(productFilter));
  return {
    min: priceStats[0]?.minPrice ?? 0,
    max: priceStats[0]?.maxPrice ?? 0,
  };
}

function toPublicProductFilterCategory(doc, baseUrl, productCount = 0) {
  if (!doc) return null;
  return {
    _id: doc._id,
    name: doc.name,
    description: doc.description ?? "",
    image: toAbsoluteUploadUrl(doc.image, baseUrl),
    productCount: Number(productCount) || 0,
  };
}

function toPublicProductListCard(product, vendor, baseUrl, { isWishlisted = false, myRating = null, cartDetail = null } = {}) {
  if (!product) return null;

  const category =
    product.category && typeof product.category === "object"
      ? { _id: product.category._id, name: product.category.name }
      : product.category;
  const subCategory =
    product.subCategory && typeof product.subCategory === "object"
      ? { _id: product.subCategory._id, name: product.subCategory.name }
      : product.subCategory;
  const childCategory =
    product.childCategory && typeof product.childCategory === "object"
      ? { _id: product.childCategory._id, name: product.childCategory.name }
      : product.childCategory ?? null;

  const { price, mrp } = resolveProductSellingPrice(product);
  const brand = String(vendor?.businessName || category?.name || "").trim();

  const card = {
    _id: product._id,
    name: product.name,
    slug: product.slug,
    sku: product.sku,
    brand,
    brandLabel: brand.toUpperCase(),
    shortDescription: product.shortDescription ?? "",
    thumbnail: toAbsoluteUploadUrl(product.thumbnail, baseUrl),
    image: toAbsoluteUploadUrl(product.thumbnail, baseUrl),
    price,
    mrp: mrp > price ? mrp : price,
    priceLabel: formatInrAmount(price),
    mrpLabel: mrp > price ? formatInrAmount(mrp) : null,
    discountType: product.discountType,
    discountValue: product.discountValue,
    ...require("./productStock").productStock(product),
    variantType: product.variantType,
    category,
    subCategory,
    childCategory,
    vendor: vendor
      ? {
          _id: vendor._id,
          name: vendor.businessName,
          shopLogo: vendor.shopLogo ? toAbsoluteUploadUrl(vendor.shopLogo, baseUrl) : "",
          city: vendor.city ?? "",
          subDistrict: vendor.subDistrict ?? "",
        }
      : null,
    rating: formatRatingValue(product.averageRating, product.ratingCount),
    ratingCount: Number(product.ratingCount) || 0,
    myRating: myRating?.rating ?? null,
    isWishlisted: Boolean(isWishlisted),
    status: product.status,
    createdAt: product.createdAt,
  };

  if (cartDetail) {
    card.cart_detail = cartDetail;
  }

  applyCardHighlights(card, product);

  return card;
}

const NEW_PRODUCT_DAYS = 14;
const LOW_STOCK_THRESHOLD = 5;

/** Discount %, savings, stock state and badges so the app can render richer cards without maths. */
function applyCardHighlights(card, product) {
  const hasDiscount = card.mrp > card.price && card.mrp > 0;
  const discountPercent = hasDiscount ? Math.round(((card.mrp - card.price) / card.mrp) * 100) : 0;
  const savings = hasDiscount ? Math.round((card.mrp - card.price) * 100) / 100 : 0;
  const { stock } = require("./productStock").productStock(product);
  const trackedStock = true;
  const isNew =
    product.createdAt &&
    Date.now() - new Date(product.createdAt).getTime() < NEW_PRODUCT_DAYS * 24 * 60 * 60 * 1000;
  const isHotDeal = product.hotDeal?.status === "approved";

  card.hasDiscount = hasDiscount;
  card.discountPercent = discountPercent;
  card.discountLabel = discountPercent > 0 ? `${discountPercent}% OFF` : null;
  card.savings = savings;
  card.savingsLabel = savings > 0 ? `Save ${formatInrAmount(savings)}` : null;
  card.inStock = !trackedStock || stock > 0;
  card.stock = stock;
  card.lowStock = trackedStock && stock > 0 && stock <= LOW_STOCK_THRESHOLD;
  card.isNew = Boolean(isNew);
  card.isHotDeal = Boolean(isHotDeal);

  const badges = [];
  if (isHotDeal) badges.push({ key: "hot_deal", label: "Hot Deal", tone: "danger" });
  if (discountPercent >= 5) badges.push({ key: "discount", label: `${discountPercent}% OFF`, tone: "success" });
  if (card.isNew) badges.push({ key: "new", label: "New", tone: "info" });
  if (card.lowStock) badges.push({ key: "low_stock", label: `Only ${stock} left`, tone: "warning" });
  if (!card.inStock) badges.push({ key: "out_of_stock", label: "Out of stock", tone: "muted" });
  card.badges = badges;
}

async function getCategoryIdsWithPublicProducts(ProductModel, { categoryIds } = {}) {
  const match = activePublicProductBaseFilter();
  if (Array.isArray(categoryIds) && categoryIds.length) {
    match.category = { $in: categoryIds };
  }

  const rows = await ProductModel.aggregate([
    { $match: match },
    {
      $lookup: {
        from: "vendors",
        localField: "addedById",
        foreignField: "_id",
        as: "vendorDoc",
      },
    },
    {
      $addFields: {
        vendorDoc: { $arrayElemAt: ["$vendorDoc", 0] },
      },
    },
    {
      $match: {
        $or: [
          { role: { $in: ["Admin", "admin"] } },
          {
            "vendorDoc.status": "active",
            "vendorDoc.approvalStatus": "approved",
            "vendorDoc.isOpen": { $ne: false },
          },
        ],
      },
    },
    { $group: { _id: "$category" } },
  ]);

  return rows.map((row) => row._id).filter(Boolean);
}

async function getSubCategoryIdsWithPublicProducts(ProductModel, { categoryId, subCategoryIds } = {}) {
  const match = activePublicProductBaseFilter({
    subCategory: { $ne: null },
  });
  if (categoryId) {
    match.category = categoryId;
  }
  if (Array.isArray(subCategoryIds) && subCategoryIds.length) {
    match.subCategory = { $in: subCategoryIds };
  }
  return groupPublicProductIds(ProductModel, match, "$subCategory");
}

async function getChildCategoryIdsWithPublicProducts(ProductModel, { categoryId, subCategoryId } = {}) {
  const match = activePublicProductBaseFilter({
    childCategory: { $ne: null },
  });
  if (categoryId) match.category = categoryId;
  if (subCategoryId) match.subCategory = subCategoryId;
  return groupPublicProductIds(ProductModel, match, "$childCategory");
}

async function groupPublicProductIds(ProductModel, match, groupField) {
  const rows = await ProductModel.aggregate([
    { $match: match },
    {
      $lookup: {
        from: "vendors",
        localField: "addedById",
        foreignField: "_id",
        as: "vendorDoc",
      },
    },
    {
      $addFields: {
        vendorDoc: { $arrayElemAt: ["$vendorDoc", 0] },
      },
    },
    {
      $match: {
        $or: [
          { role: { $in: ["Admin", "admin"] } },
          {
            "vendorDoc.status": "active",
            "vendorDoc.approvalStatus": "approved",
            "vendorDoc.isOpen": { $ne: false },
          },
        ],
      },
    },
    { $group: { _id: groupField } },
  ]);

  return rows.map((row) => row._id).filter(Boolean);
}

module.exports = {
  formatInrAmount,
  applyDiscount,
  resolveProductSellingPrice,
  resolveProductListSort,
  productSellingPriceExpression,
  parseProductPriceRange,
  buildProductPriceRangeFilter,
  activePublicProductBaseFilter,
  isAdminCatalogProduct,
  resolvePublicProductSeller,
  PLATFORM_STORE_LABEL,
  getCatalogPriceBounds,
  PRODUCT_SORT_OPTIONS,
  toPublicProductFilterCategory,
  toPublicProductListCard,
  getCategoryIdsWithPublicProducts,
  getSubCategoryIdsWithPublicProducts,
  getChildCategoryIdsWithPublicProducts,
};

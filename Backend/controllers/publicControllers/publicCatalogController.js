const mongoose = require("mongoose");
const Category = require("../../models/other/category");
const SubCategory = require("../../models/other/subCategory");
const Product = require("../../models/other/product");
const Vendor = require("../../models/entity/vendor");
const Wishlist = require("../../models/other/wishlist");
const Faq = require("../../models/other/faq");
const Amenity = require("../../models/other/amenities");
const Venue = require("../../models/other/venue");
const AppError = require("../../utils/AppError");
const { asyncHandler } = require("../../utils/asyncHandler");
const { assertObjectId } = require("../../utils/assertObjectId");
const { getPagination, searchFilter } = require("../../utils/listQuery");
const {
  toPublicCategory,
  toVendorCategory,
  toVendorSubCategory,
  toPublicVenueType,
  toPublicVenueSummary,
  toPublicVenueDetail,
  toPublicSubCategory,
  toPublicFaq,
  toPublicProductSummary,
  toPublicProductDetail,
} = require("../../utils/mobilePresenters");
const {
  resolveProductListSort,
  productSellingPriceExpression,
  parseProductPriceRange,
  buildProductPriceRangeFilter,
  activePublicProductBaseFilter,
  resolvePublicProductSeller,
  getCatalogPriceBounds,
  PRODUCT_SORT_OPTIONS,
  toPublicProductFilterCategory,
  toPublicProductListCard,
  formatInrAmount,
  getCategoryIdsWithPublicProducts,
  getSubCategoryIdsWithPublicProducts,
} = require("../../utils/publicProductList");
const { sendSuccess } = require("../../utils/apiResponse");
const { listActiveBanners, resolveRequestCity } = require("../../utils/bannerQuery");
const { buildPublicHome } = require("../../utils/publicHome");
const { getPublicBaseUrl } = require("../../utils/mediaUrl");
const { formatRatingValue, getUserProductRating, getUserRatingsForProducts, getRatingStatsForProducts, applyRatingStatsToProduct } = require("../../utils/productRating");
const { buildPublicProductDetail } = require("../../utils/publicProductDetail");
const { buildProductCartDetailMap } = require("../../utils/cart");
const { buildProductCards } = require("../../utils/publicProductCards");
const { findVendorsMatchingSearch, nameTokenClause, recordRecentView } = require("../../utils/homeFeed");
const { toAbsoluteUploadUrl } = require("../../utils/mediaUrl");
const { activePublicVenueListingFilter, activePublicVenueListingFilterOpen, isVenueListable } = require("../../utils/publicVenueList");
const { resolveRequestArea, venueAreaClause, andClause } = require("../../utils/areaFilter");
const {
  resolveShoppingArea,
  getAreaVendorIds,
  applyAreaToProductFilter,
} = require("../../utils/catalogLocation");

const ALLOWED_MODES = new Set(["ecom", "venue"]);

function readCatalogSubCategoryId(query = {}, params = {}) {
  const raw = params.subCategoryId ?? query.subCategory ?? query.subCategoryId ?? query.sub_category;
  if (!raw) return null;
  return String(raw).trim();
}

function readCatalogChildCategoryId(query = {}) {
  const raw = query.childCategory ?? query.childCategoryId ?? query.child_category;
  if (!raw) return null;
  return String(raw).trim();
}

function readCatalogVendorId(query = {}) {
  const raw = query.vendor ?? query.vendorId ?? query.vendor_id ?? query.addedById;
  if (!raw) return null;
  return String(raw).trim();
}

function readCatalogCategoryId(query = {}, params = {}) {
  const raw = params.categoryId ?? query.category ?? query.categoryId ?? query.category_id;
  if (!raw) return null;
  return String(raw).trim();
}

function activeVenueCategoryFilter(search) {
  const filter = { status: "active", mode: "venue" };
  const searchOr = searchFilter(search, ["name"]);
  if (searchOr) Object.assign(filter, searchOr);
  return filter;
}

async function activePublicVenueFilter(extra = {}) {
  return activePublicVenueListingFilterOpen(extra);
}

function resolveVenueListSort(sort) {
  const key = String(sort || "").trim().toLowerCase();
  if (key === "price_asc") return { basePrice: 1, createdAt: -1 };
  if (key === "price_desc") return { basePrice: -1, createdAt: -1 };
  if (key === "capacity_asc") return { capacity: 1, createdAt: -1 };
  if (key === "capacity_desc") return { capacity: -1, createdAt: -1 };
  return { createdAt: -1 };
}

async function assertActiveVenueCategory(categoryId) {
  assertObjectId(categoryId, "Invalid category id");
  const cat = await Category.findOne({
    _id: categoryId,
    status: "active",
    mode: "venue",
  })
    .select("_id name")
    .lean();
  if (!cat) throw new AppError("Category not found", 404);
  return cat;
}

async function venueCountByCategoryIds(categoryIds, areaClause = null) {
  if (!categoryIds.length) return new Map();
  const listingFilter = await activePublicVenueListingFilterOpen();
  const rows = await Venue.aggregate([
    {
      $match: andClause({ ...listingFilter, category: { $in: categoryIds } }, areaClause),
    },
    { $group: { _id: "$category", venueCount: { $sum: 1 } } },
  ]);
  return new Map(rows.map((r) => [String(r._id), r.venueCount]));
}

async function subCategoryIdsWithVenues(categoryId, areaClause = null) {
  const listingFilter = await activePublicVenueListingFilterOpen();
  const match = { ...listingFilter, subCategory: { $ne: null } };
  if (categoryId) match.category = categoryId;
  return Venue.distinct("subCategory", andClause(match, areaClause));
}

function readIncludeEmpty(query = {}) {
  const raw = String(query.includeEmpty ?? "").trim().toLowerCase();
  return raw === "true" || raw === "1";
}

/** Products visible on mobile storefront */
function activeProductFilter(extra = {}) {
  return {
    status: "active",
    adminApproved: true,
    ...extra,
  };
}

/** Public banners — defaults to user-app banners; pass ?type=ecom|venue|user to override */
exports.listBanners = asyncHandler(async (req, res) => {
  const city = resolveRequestCity(req);
  const rawType = String(req.query?.type ?? req.query?.targetType ?? "user").trim().toLowerCase();
  const targetType = ["ecom", "venue", "user"].includes(rawType) ? rawType : "user";
  const baseUrl = getPublicBaseUrl(req);
  const items = await listActiveBanners({ city, targetType, baseUrl });
  sendSuccess(res, "Banners fetched", items);
});

/**
 * GET /api/public/home
 * - banners (admin + Banner-plan vendor banners)
 * - getVerified / verifiedVendors (Get Verified plan)
 * - productListing / presenceProducts (Product Presence First — 1 product per subscribed vendor)
 *
 * Query: type=ecom|venue, city, verifiedLimit, presenceLimit
 */
exports.getHome = asyncHandler(async (req, res) => {
  const city = resolveRequestCity(req);
  const targetType = String(req.query?.type ?? req.query?.targetType ?? "ecom").trim().toLowerCase();
  const baseUrl = getPublicBaseUrl(req);
  const verifiedLimit = Number(req.query?.verifiedLimit) || 50;
  const presenceLimit = req.query?.presenceLimit ? Number(req.query.presenceLimit) : undefined;

  const home = await buildPublicHome({
    city,
    targetType,
    baseUrl,
    verifiedLimit,
    presenceLimit,
  });

  sendSuccess(res, "Home fetched", home);
});

/** Home "Venue types" carousel — paginated (no auth) */
exports.listVenueTypes = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const { search } = req.query;
  const baseUrl = getPublicBaseUrl(req);
  const filter = activeVenueCategoryFilter(search);
  const areaClause = await venueAreaClause(await resolveRequestArea(req));

  let categories = await Category.find(filter).sort({ name: 1 }).lean();
  const countMap = await venueCountByCategoryIds(categories.map((c) => c._id), areaClause);
  categories = categories.filter((c) => (countMap.get(String(c._id)) || 0) > 0);

  const total = categories.length;
  const pageRows = categories.slice(skip, skip + limit);
  const venueTypes = pageRows
    .map((c) =>
      toPublicVenueType(c, baseUrl, {
        venueCount: countMap.get(String(c._id)) || 0,
      })
    )
    .filter(Boolean);

  return res.status(200).json({
    status: venueTypes.length > 0,
    message: "Venue types fetched",
    data: venueTypes,
    pagination: {
      page,
      limit,
      total,
      pages: Math.ceil(total / limit) || 1,
    },
  });
});

/** "View all" / Available Venues grid — full list, flat array (no auth) */
exports.listAllVenueTypes = asyncHandler(async (req, res) => {
  const { search } = req.query;
  const baseUrl = getPublicBaseUrl(req);
  const filter = activeVenueCategoryFilter(search);
  const areaClause = await venueAreaClause(await resolveRequestArea(req));

  let categories = await Category.find(filter).sort({ name: 1 }).lean();
  const countMap = await venueCountByCategoryIds(categories.map((c) => c._id), areaClause);
  categories = categories.filter((c) => (countMap.get(String(c._id)) || 0) > 0);

  const items = categories
    .map((c) =>
      toPublicVenueType(c, baseUrl, {
        venueCount: countMap.get(String(c._id)) || 0,
      })
    )
    .filter(Boolean);

  sendSuccess(res, "Available venue types fetched", items);
});

/** Venues list when user taps a category (no auth) */
exports.listVenues = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const { subCategory, search, sort } = req.query;
  const categoryId = req.params.categoryId ?? req.query.category;
  const baseUrl = getPublicBaseUrl(req);

  let filter = await activePublicVenueFilter();

  if (categoryId) {
    await assertActiveVenueCategory(categoryId);
    filter.category = categoryId;
  }
  if (subCategory) {
    assertObjectId(subCategory, "Invalid subCategory id");
    filter.subCategory = subCategory;
  }
  const searchOr = searchFilter(search, [
    "name",
    "description",
    "shortDescription",
    "address",
    "city",
  ]);
  if (searchOr) Object.assign(filter, searchOr);

  const area = await resolveRequestArea(req);
  filter = andClause(filter, await venueAreaClause(area));

  const sortSpec = resolveVenueListSort(sort);

  const [venues, total] = await Promise.all([
    Venue.find(filter)
      .populate("category", "name mode status")
      .populate("subCategory", "name status")
      .sort(sortSpec)
      .skip(skip)
      .limit(limit)
      .lean(),
    Venue.countDocuments(filter),
  ]);

  const venueList = venues
    .filter((venue) => isVenueListable(venue))
    .map((v) => toPublicVenueSummary(v, baseUrl))
    .filter(Boolean);

  return res.status(200).json({
    status: venueList.length > 0,
    message: "Venues fetched",
    data: venueList,
    location: { city: area.city || null, subDistrict: area.subDistrict || null },
    pagination: {
      page,
      limit,
      total,
      pages: Math.ceil(total / limit) || 1,
    },
  });
});

/** Single venue detail for mobile (no auth) */
exports.getVenueById = asyncHandler(async (req, res) => {
  assertObjectId(req.params.id, "Invalid venue id");
  const baseUrl = getPublicBaseUrl(req);

  const venue = await Venue.findOne(await activePublicVenueFilter({ _id: req.params.id }))
    .populate("category", "name mode status")
    .populate("subCategory", "name status")
    .populate({
      path: "amenities",
      match: { status: "active" },
      select: "name icon description status",
    })
    .lean();

  if (!venue) {
    throw new AppError("Venue not found", 404);
  }

  let vendorDoc = null;
  if (venue.role === "VenueVendor" && venue.addedById) {
    const VenueVendor = require("../../models/entity/venueVendor");
    vendorDoc = await VenueVendor.findById(venue.addedById)
      .select("name businessName businessPhone phone showPhoneOnApp phonePlanUntil approvalStatus status isOpen")
      .lean();
  }

  sendSuccess(res, "Venue details fetched", toPublicVenueDetail(venue, baseUrl, { vendorDoc }));
});

exports.listCategories = asyncHandler(async (req, res) => {
  const paginationQuery = {
    ...req.query,
    limit: req.query.limit ?? "100",
  };
  const { limit, skip } = getPagination(paginationQuery);
  const { mode, search } = req.query;

  const filter = { status: "active" };
  if (mode) {
    const normalizedMode = String(mode).trim();
    if (!ALLOWED_MODES.has(normalizedMode)) {
      throw new AppError("Invalid mode. Use ecom or venue", 400);
    }
    filter.mode = normalizedMode;
  } else {
    filter.mode = "ecom";
  }

  const searchOr = searchFilter(search, ["name"]);
  if (searchOr) Object.assign(filter, searchOr);

  const includeEmpty = readIncludeEmpty(req.query);

  if (filter.mode === "ecom") {
    const area = await resolveShoppingArea(req);
    const vendorIds = await getAreaVendorIds(area);

    if (vendorIds !== null) {
      if (!Array.isArray(vendorIds) || vendorIds.length === 0) {
        sendSuccess(res, "Categories fetched", []);
        return;
      }
      const prodFilter = applyAreaToProductFilter(activePublicProductBaseFilter(), vendorIds);
      const categoryIds = await Product.distinct("category", prodFilter);
      if (!categoryIds.length) {
        sendSuccess(res, "Categories fetched", []);
        return;
      }
      filter._id = { $in: categoryIds };
    } else if (!includeEmpty) {
      const categoryIds = await getCategoryIdsWithPublicProducts(Product);
      if (!categoryIds.length) {
        sendSuccess(res, "Categories fetched", []);
        return;
      }
      filter._id = { $in: categoryIds };
    }

    const categories = await Category.find(filter).sort({ name: 1 }).skip(skip).limit(limit).lean();
    const baseUrl = getPublicBaseUrl(req);
    const items = categories.map((doc) => toVendorCategory(doc, baseUrl)).filter(Boolean);
    sendSuccess(res, "Categories fetched", items);
    return;
  }

  let categories = await Category.find(filter).sort({ name: 1 }).lean();

  if (!includeEmpty) {
    const areaClause = await venueAreaClause(await resolveRequestArea(req));
    const countMap = await venueCountByCategoryIds(categories.map((c) => c._id), areaClause);
    categories = categories.filter((c) => (countMap.get(String(c._id)) || 0) > 0);
  }

  categories = categories.slice(skip, skip + limit);

  const baseUrl = getPublicBaseUrl(req);
  const items = categories.map((doc) => toPublicVenueType(doc, baseUrl)).filter(Boolean);

  sendSuccess(res, "Categories fetched", items);
});

/**
 * Venue-vendor panel "Add Venue" category dropdown.
 * Returns all active venue categories (Admin + VenueVendor), including ones with 0 venues.
 */
exports.listVenueCatalogCategories = asyncHandler(async (req, res) => {
  const paginationQuery = {
    ...req.query,
    limit: req.query.limit ?? "100",
  };
  const { limit, skip } = getPagination(paginationQuery);
  const { search } = req.query;
  const baseUrl = getPublicBaseUrl(req);

  const filter = {
    status: "active",
    mode: "venue",
  };
  const searchOr = searchFilter(search, ["name"]);
  if (searchOr) Object.assign(filter, searchOr);

  const [categories, total] = await Promise.all([
    Category.find(filter).sort({ name: 1 }).skip(skip).limit(limit).lean(),
    Category.countDocuments(filter),
  ]);

  const items = categories
    .map((doc) => {
      const item = toPublicVenueType(doc, baseUrl);
      if (!item) return null;
      return {
        ...item,
        _id: String(item._id),
        role: doc.role || null,
      };
    })
    .filter(Boolean);

  return res.status(200).json({
    status: items.length > 0,
    message: "Venue categories fetched",
    data: items,
    pagination: {
      page: paginationQuery.page ? Number(paginationQuery.page) || 1 : 1,
      limit,
      total,
      pages: Math.ceil(total / limit) || 1,
    },
  });
});

exports.listSubCategories = asyncHandler(async (req, res) => {
  const categoryId = readCatalogCategoryId(req.query, req.params);
  const paginationQuery = {
    ...req.query,
    limit: req.query.limit ?? "100",
  };
  const { limit, skip } = getPagination(paginationQuery);
  const { mode, search } = req.query;

  const filter = { status: "active" };
  if (categoryId) {
    assertObjectId(categoryId, "Invalid category id");
    filter.category = categoryId;
  }
  if (mode) {
    const normalizedMode = String(mode).trim();
    if (!ALLOWED_MODES.has(normalizedMode)) {
      throw new AppError("Invalid mode. Use ecom or venue", 400);
    }
    filter.mode = normalizedMode;
  } else {
    filter.mode = "ecom";
  }

  const searchOr = searchFilter(search, ["name"]);
  if (searchOr) Object.assign(filter, searchOr);

  if (filter.mode === "venue") {
    if (!readIncludeEmpty(req.query)) {
      const areaClause = await venueAreaClause(await resolveRequestArea(req));
      filter._id = { $in: await subCategoryIdsWithVenues(categoryId, areaClause) };
    }
  } else {
    const area = await resolveShoppingArea(req);
    const vendorIds = await getAreaVendorIds(area);

    if (vendorIds !== null) {
      if (!Array.isArray(vendorIds) || vendorIds.length === 0) {
        sendSuccess(res, "Sub-categories fetched", []);
        return;
      }
      const prodCriteria = categoryId ? { category: categoryId } : {};
      const prodFilter = applyAreaToProductFilter(activePublicProductBaseFilter(prodCriteria), vendorIds);
      const subCategoryIds = await Product.distinct("subCategory", prodFilter);
      if (!subCategoryIds.length) {
        sendSuccess(res, "Sub-categories fetched", []);
        return;
      }
      filter._id = { $in: subCategoryIds };
    } else if (!readIncludeEmpty(req.query)) {
      filter._id = {
        $in: await getSubCategoryIdsWithPublicProducts(Product, {
          categoryId: categoryId ? new mongoose.Types.ObjectId(categoryId) : undefined,
        }),
      };
    }
  }

  const subCategories = await SubCategory.find(filter)
    .populate("category", "name mode status")
    .sort({ name: 1 })
    .skip(skip)
    .limit(limit)
    .lean();

  const baseUrl = getPublicBaseUrl(req);
  const items =
    filter.mode === "venue"
      ? subCategories.map((doc) => toPublicSubCategory(doc)).filter(Boolean)
      : subCategories.map((doc) => toVendorSubCategory(doc, baseUrl)).filter(Boolean);

  sendSuccess(res, "Sub-categories fetched", items);
});

async function productCountByCategoryIds(categoryIds) {
  if (!categoryIds.length) return new Map();
  const productFilter = activePublicProductBaseFilter({
    category: { $in: categoryIds },
  });
  const rows = await Product.aggregate([
    { $match: productFilter },
    { $group: { _id: "$category", productCount: { $sum: 1 } } },
  ]);
  return new Map(rows.map((r) => [String(r._id), r.productCount]));
}

/** E-commerce categories for product filter popup (horizontal chips) */
exports.listProductFilterCategories = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination({
    ...req.query,
    limit: req.query.limit ?? "100",
  });
  const { search } = req.query;

  const filter = { status: "active", mode: "ecom" };
  const searchOr = searchFilter(search, ["name"]);
  if (searchOr) Object.assign(filter, searchOr);

  const categoryIds = await getCategoryIdsWithPublicProducts(Product);
  if (!categoryIds.length) {
    return res.status(200).json({
      status: false,
      message: "Product filter categories fetched",
      data: [],
      pagination: { page, limit, total: 0, pages: 1 },
    });
  }
  filter._id = { $in: categoryIds };

  const [categories, total] = await Promise.all([
    Category.find(filter).sort({ name: 1 }).skip(skip).limit(limit).lean(),
    Category.countDocuments(filter),
  ]);

  const countMap = await productCountByCategoryIds(categories.map((c) => c._id));
  const baseUrl = getPublicBaseUrl(req);

  const items = categories
    .map((doc) =>
      toPublicProductFilterCategory(doc, baseUrl, countMap.get(String(doc._id)) ?? 0)
    )
    .filter(Boolean);

  return res.status(200).json({
    status: items.length > 0,
    message: "Product filter categories fetched",
    data: items,
    pagination: {
      page,
      limit,
      total,
      pages: Math.ceil(total / limit) || 1,
    },
  });
});

exports.getProductFilterOptions = asyncHandler(async (req, res) => {
  const baseUrl = getPublicBaseUrl(req);

  const [categories, priceBounds] = await Promise.all([
    Category.find({ status: "active", mode: "ecom" }).sort({ name: 1 }).lean(),
    getCatalogPriceBounds(Product),
  ]);

  const categoryIds = categories.map((c) => c._id);
  const countMap = await productCountByCategoryIds(categoryIds);

  const minCatalogPrice = priceBounds.min;
  const maxCatalogPrice = priceBounds.max;

  return res.status(200).json({
    status: true,
    message: "Product filter options fetched",
    data: {
      categories: categories
        .filter((doc) => (countMap.get(String(doc._id)) ?? 0) > 0)
        .map((doc) => toVendorCategory(doc, baseUrl))
        .filter(Boolean),
      priceRange: {
        min: minCatalogPrice,
        max: maxCatalogPrice,
        minLabel: formatInrAmount(minCatalogPrice),
        maxLabel: formatInrAmount(maxCatalogPrice),
        currency: "INR",
        symbol: "₹",
      },
      sortOptions: PRODUCT_SORT_OPTIONS,
    },
  });
});

exports.listProducts = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const categoryId = readCatalogCategoryId(req.query, req.params);
  const subCategoryId = readCatalogSubCategoryId(req.query, req.params);
  const childCategoryId = readCatalogChildCategoryId(req.query);
  const vendorId = readCatalogVendorId(req.query);
  const { search, variantType, sort, minRating, minDiscount } = req.query;
  const { minPrice, maxPrice } = parseProductPriceRange(req.query);

  let filter = activePublicProductBaseFilter();

  if (categoryId) {
    assertObjectId(categoryId, "Invalid category id");
    filter.category = categoryId;
  }
  if (subCategoryId) {
    assertObjectId(subCategoryId, "Invalid subCategory id");
    filter.subCategory = subCategoryId;
  }
  if (childCategoryId) {
    assertObjectId(childCategoryId, "Invalid childCategory id");
    filter.childCategory = childCategoryId;
  }
  if (vendorId) {
    assertObjectId(vendorId, "Invalid vendor id");
    filter.addedById = vendorId;
    filter.role = "Vendor";
  }
  if (variantType) {
    const vt = String(variantType).trim();
    if (!["single", "multi"].includes(vt)) {
      throw new AppError("Invalid variantType. Use single or multi", 400);
    }
    filter.variantType = vt;
  }

  if (minRating) {
    const r = Number(minRating);
    if (!Number.isNaN(r) && r > 0) {
      filter.averageRating = { $gte: r };
    }
  }
  if (minDiscount) {
    const d = Number(minDiscount);
    if (!Number.isNaN(d) && d > 0) {
      filter.discountValue = { $gte: d };
    }
  }

  const priceRangeFilter = buildProductPriceRangeFilter(minPrice, maxPrice);
  if (priceRangeFilter) Object.assign(filter, priceRangeFilter);

  // vendor=<id> (shop page): do not apply city filter.
  let areaVendorIds = null;
  const localCatalog = req.query.catalogScope === "local";
  if (!vendorId || localCatalog) {
    const area = await resolveShoppingArea(req, { ignoreAllLocations: localCatalog });
    areaVendorIds = await getAreaVendorIds(area, { requireDeliveryMatch: localCatalog });
    filter = applyAreaToProductFilter(filter, areaVendorIds);
  }

  const searchOr = searchFilter(search, ["name", "slug", "description", "shortDescription", "sku"]);
  let matchedVendors = [];
  if (searchOr) {
    // vendor-aware: "shiv shakti" also returns that shop's products, and any-order word matches on the name
    const nameWords = nameTokenClause("name", search);
    if (nameWords) searchOr.$or.push(nameWords);
    if (!vendorId) {
      matchedVendors = await findVendorsMatchingSearch(search, { limit: 10, vendorIds: areaVendorIds });
      if (matchedVendors.length) {
        searchOr.$or.push({ role: "Vendor", addedById: { $in: matchedVendors.map((v) => v._id) } });
      }
    }
    Object.assign(filter, searchOr);
  }

  // default order: newest, but with search, better-completed vendor profiles rank higher
  const sortSpec =
    search && String(search).trim() && !sort
      ? { vendorProfileScore: -1, createdAt: -1 }
      : resolveProductListSort(sort);

  async function listPage() {
    const populate = (query) => query.populate("category", "name mode status")
      .populate("subCategory", "name status").populate("childCategory", "name status");
    if (!sortSpec.price) return populate(Product.find(filter)).sort(sortSpec).skip(skip).limit(limit).lean();
    const castFilter = Product.find(filter).cast(Product);
    const ordered = await Product.aggregate([
      { $match: castFilter }, { $addFields: { _sellingPrice: productSellingPriceExpression() } },
      { $sort: { _sellingPrice: sortSpec.price, createdAt: -1, _id: sortSpec.price } },
      { $skip: skip }, { $limit: limit }, { $project: { _id: 1 } },
    ]);
    const rows = await populate(Product.find({ _id: { $in: ordered.map((item) => item._id) } })).lean();
    const byId = new Map(rows.map((row) => [String(row._id), row]));
    return ordered.map((row) => byId.get(String(row._id))).filter(Boolean);
  }
  const [products, total, priceBounds] = await Promise.all([
    listPage(),
    Product.countDocuments(filter),
    getCatalogPriceBounds(Product),
  ]);

  const items = await buildProductCards(products, req);
  const baseUrlForVendors = getPublicBaseUrl(req);

  return res.status(200).json({
    status: true,
    message: "Products fetched",
    data: items,
    matchedVendors: matchedVendors.map((v) => ({
      _id: v._id,
      name: v.businessName,
      shopLogo: v.shopLogo ? toAbsoluteUploadUrl(v.shopLogo, baseUrlForVendors) : "",
      location: [v.subDistrict, v.city].filter(Boolean).join(", "),
    })),
    pagination: {
      page,
      limit,
      total,
      pages: Math.ceil(total / limit) || 1,
    },
    filters: {
      search: search ? String(search).trim() : null,
      category: categoryId ?? null,
      subCategory: subCategoryId ?? null,
      childCategory: childCategoryId ?? null,
      vendor: vendorId ?? null,
      minPrice,
      maxPrice,
      sort: sort ? String(sort).trim().toLowerCase() : null,
      variantType: variantType ?? null,
    },
    priceRange: {
      min: priceBounds.min,
      max: priceBounds.max,
    },
  });
});

exports.getProductDetail = asyncHandler(async (req, res) => {
  assertObjectId(req.params.productId, "Invalid product id");
  const baseUrl = getPublicBaseUrl(req);

  const detail = await buildPublicProductDetail(req.params.productId, {
    userId: req.user?._id,
    baseUrl,
  });

  if (!detail) {
    throw new AppError("Product not found", 404);
  }

  if (req.user?._id) {
    // feeds "Recently viewed" / "Suggested for you"; never block the response
    Product.findById(req.params.productId)
      .select("_id category")
      .lean()
      .then((product) => recordRecentView(req.user._id, product))
      .catch(() => {});
  }

  return res.status(200).json({
    status: true,
    message: "Product detail fetched",
    data: [detail],
  });
});

exports.getProductById = asyncHandler(async (req, res) => {
  assertObjectId(req.params.id, "Invalid product id");

  const product = await Product.findOne(activeProductFilter({ _id: req.params.id }))
    .populate("category", "name mode status")
    .populate("subCategory", "name status")
    .populate("combinations.attributes.attributeTitle", "title status")
    .populate("combinations.attributes.attributeValue", "value colorCode status")
    .lean();

  if (!product) {
    throw new AppError("Product not found", 404);
  }

  let myRating = null;
  if (req.user?._id) {
    myRating = await getUserProductRating(req.user._id, product._id);
  }

  const ratingStatsMap = await getRatingStatsForProducts([product._id]);
  const enrichedProduct = applyRatingStatsToProduct(product, ratingStatsMap);
  const detail = toPublicProductDetail(enrichedProduct);
  sendSuccess(res, "Product details fetched", {
    ...detail,
    rating: formatRatingValue(enrichedProduct.averageRating, enrichedProduct.ratingCount),
    ratingCount: Number(enrichedProduct.ratingCount) || 0,
    myRating: myRating?.rating ?? null,
    myReview: myRating?.review ?? "",
  });
});

exports.getProductBySlug = asyncHandler(async (req, res) => {
  const slug = String(req.params.slug ?? "").trim().toLowerCase();
  if (!slug) {
    throw new AppError("Invalid product slug", 400);
  }

  const product = await Product.findOne(activeProductFilter({ slug }))
    .populate("category", "name mode status")
    .populate("subCategory", "name status")
    .populate("combinations.attributes.attributeTitle", "title status")
    .populate("combinations.attributes.attributeValue", "value colorCode status")
    .lean();

  if (!product) {
    throw new AppError("Product not found", 404);
  }

  let myRating = null;
  if (req.user?._id) {
    myRating = await getUserProductRating(req.user._id, product._id);
  }

  const ratingStatsMap = await getRatingStatsForProducts([product._id]);
  const enrichedProduct = applyRatingStatsToProduct(product, ratingStatsMap);
  const detail = toPublicProductDetail(enrichedProduct);
  sendSuccess(res, "Product details fetched", {
    ...detail,
    rating: formatRatingValue(enrichedProduct.averageRating, enrichedProduct.ratingCount),
    ratingCount: Number(enrichedProduct.ratingCount) || 0,
    myRating: myRating?.rating ?? null,
    myReview: myRating?.review ?? "",
  });
});

exports.listAmenities = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const { search } = req.query;

  const filter = { status: "active" };
  const searchOr = searchFilter(search, ["name"]);
  if (searchOr) Object.assign(filter, searchOr);

  const [amenities, total] = await Promise.all([
    Amenity.find(filter).sort({ name: 1 }).skip(skip).limit(limit).lean(),
    Amenity.countDocuments(filter),
  ]);

  sendSuccess(res, "Amenities fetched", {
    items: amenities.map((item) => ({
      _id: item._id,
      name: item.name,
      icon: item.icon,
      status: item.status,
    })),
    pagination: {
      page,
      limit,
      total,
      pages: Math.ceil(total / limit) || 1,
    },
  });
});

exports.listFaqs = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const { search } = req.query;

  const filter = { status: "active" };
  const searchOr = searchFilter(search, ["question", "answer"]);
  if (searchOr) Object.assign(filter, searchOr);

  const [faqs, total] = await Promise.all([
    Faq.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Faq.countDocuments(filter),
  ]);

  sendSuccess(res, "FAQs fetched", {
    items: faqs.map(toPublicFaq),
    pagination: {
      page,
      limit,
      total,
      pages: Math.ceil(total / limit) || 1,
    },
  });
});

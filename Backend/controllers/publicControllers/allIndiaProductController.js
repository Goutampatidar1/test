const Product = require("../../models/other/allIndiaProduct");
const mongoose = require("mongoose");
const Category = require("../../models/other/category");
const AppError = require("../../utils/AppError");
const { asyncHandler } = require("../../utils/asyncHandler");
const { assertObjectId } = require("../../utils/assertObjectId");
const { getPagination, searchFilter } = require("../../utils/listQuery");
const { getPublicBaseUrl, toAbsoluteUploadUrl } = require("../../utils/mediaUrl");

const PUBLIC_FIELDS = "name slug sku description shortDescription category subCategory childCategory price stock moq discountType discountValue taxType taxValue variantType thumbnail images videos model3d combinations attributeTitles isDemo createdAt";
const ACTIVE = { status: "active", adminApproved: true, isDemo: { $ne: true } };
const SORTS = {
  newest: { createdAt: -1, _id: -1 },
  price_asc: { price: 1, _id: 1 },
  price_desc: { price: -1, _id: -1 },
  name_asc: { name: 1, _id: 1 },
};

function buildFilter(query) {
  const filter = { ...ACTIVE };
  for (const field of ["category", "subCategory", "childCategory"]) {
    if (!query[field]) continue;
    assertObjectId(query[field], `Invalid ${field} id`);
    filter[field] = query[field];
  }
  const search = searchFilter(String(query.search || "").slice(0, 200), ["name", "shortDescription", "description"]);
  if (search) Object.assign(filter, search);
  // Deliberately independent of request location and user identity.
  return filter;
}

function presentProduct(product, baseUrl) {
  const media = (value) => toAbsoluteUploadUrl(value, baseUrl);
  const price = Number(product.price);
  const discount = Number(product.discountValue || 0);
  const finalPrice = Math.max(0, product.discountType === "flat"
    ? price - discount
    : price * (1 - discount / 100));
  return {
    ...product,
    catalog: "all-india",
    isDemo: Boolean(product.isDemo),
    finalPrice: Math.round(finalPrice * 100) / 100,
    thumbnail: media(product.thumbnail),
    images: (product.images || []).map(media),
    videos: (product.videos || []).map(media),
    model3d: media(product.model3d),
    combinations: (product.combinations || []).map((item) => ({
      ...item,
      images: (item.images || []).map(media),
    })),
  };
}

function populateProduct(query) {
  return query.select(PUBLIC_FIELDS)
    .populate("category", "name")
    .populate("subCategory", "name")
    .populate("childCategory", "name")
    .populate("attributeTitles", "title")
    .populate("combinations.attributes.attributeTitle", "title")
    .populate("combinations.attributes.attributeValue", "value colorCode");
}

function buildPriceSortPipeline(filter, direction, skip, limit) {
  const match = { ...filter };
  for (const field of ["category", "subCategory", "childCategory"]) {
    if (match[field]) match[field] = new mongoose.Types.ObjectId(match[field]);
  }
  const price = { $ifNull: ["$price", 0] };
  const discount = { $ifNull: ["$discountValue", 0] };
  return [
    { $match: match },
    { $addFields: { _effectivePrice: { $max: [0, { $cond: [
      { $eq: ["$discountType", "flat"] },
      { $subtract: [price, discount] },
      { $multiply: [price, { $subtract: [1, { $divide: [discount, 100] }] }] },
    ] }] } } },
    { $sort: { _effectivePrice: direction, _id: direction } },
    { $skip: skip },
    { $limit: limit },
    { $project: Object.fromEntries(PUBLIC_FIELDS.split(" ").map((field) => [field, 1])) },
  ];
}

async function findProducts(filter, sortName, skip, limit) {
  if (sortName !== "price_asc" && sortName !== "price_desc") {
    return populateProduct(Product.find(filter)).sort(SORTS[sortName] || SORTS.newest).skip(skip).limit(limit).lean();
  }
  const rows = await Product.aggregate(buildPriceSortPipeline(filter, sortName === "price_asc" ? 1 : -1, skip, limit));
  return Product.populate(rows, [
    { path: "category", select: "name" },
    { path: "subCategory", select: "name" },
    { path: "childCategory", select: "name" },
    { path: "attributeTitles", select: "title" },
    { path: "combinations.attributes.attributeTitle", select: "title" },
    { path: "combinations.attributes.attributeValue", select: "value colorCode" },
  ]);
}

const listProducts = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const filter = buildFilter(req.query);
  const sortName = String(req.query.sort || "newest");
  const [products, total, categoryIds] = await Promise.all([
    findProducts(filter, sortName, skip, limit),
    Product.countDocuments(filter),
    Product.distinct("category", ACTIVE),
  ]);
  const categories = await Category.find({ _id: { $in: categoryIds } })
    .select("name").sort({ name: 1 }).lean();
  const baseUrl = getPublicBaseUrl(req);
  res.json({
    data: products.map((product) => presentProduct(product, baseUrl)),
    categories,
    pagination: { page, limit, total, pages: Math.ceil(total / limit) || 1 },
  });
});

const getProductById = asyncHandler(async (req, res) => {
  assertObjectId(req.params.id);
  const product = await populateProduct(Product.findOne({ _id: req.params.id, ...ACTIVE })).lean();
  if (!product) throw new AppError("Product not found", 404);
  res.json({ data: [presentProduct(product, getPublicBaseUrl(req))] });
});

module.exports = { listProducts, getProductById, buildFilter, presentProduct, buildPriceSortPipeline };

const Order = require("../../models/other/allIndiaOrder");
const commerce = require("../../utils/allIndiaCommerce");
const AppError = require("../../utils/AppError");
const { asyncHandler } = require("../../utils/asyncHandler");
const { assertObjectId } = require("../../utils/assertObjectId");
const { getPagination, searchFilter } = require("../../utils/listQuery");
const { getPublicBaseUrl } = require("../../utils/mediaUrl");

exports.listOrders = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const filter = {};
  if (req.query.status) {
    if (!Order.schema.path("status").enumValues.includes(String(req.query.status))) throw new AppError("Invalid order status", 400);
    filter.status = String(req.query.status);
  }
  const search = searchFilter(String(req.query.search || "").slice(0, 200), ["orderNumber", "customer.name", "customer.phone"]);
  if (search) Object.assign(filter, search);
  const [orders, total] = await Promise.all([
    Order.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit).lean(), Order.countDocuments(filter),
  ]);
  res.json({ orders: orders.map((order) => commerce.presentOrder(order, getPublicBaseUrl(req))),
    pagination: { page, limit, total, pages: Math.ceil(total / limit) || 1 } });
});
exports.getOrder = asyncHandler(async (req, res) => {
  assertObjectId(req.params.id, "Invalid order id");
  const order = await Order.findById(req.params.id).lean();
  if (!order) throw new AppError("Order not found", 404);
  res.json({ order: commerce.presentOrder(order, getPublicBaseUrl(req)) });
});
exports.updateOrder = asyncHandler(async (req, res) => {
  if (!["processing", "shipped", "delivered", "cancelled"].includes(req.body?.status)) throw new AppError("Invalid order status", 400);
  const order = await commerce.updateOrderStatus(req.params.id, req.body.status);
  res.json({ message: "All India order updated", order: commerce.presentOrder(order, getPublicBaseUrl(req)) });
});

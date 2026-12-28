const Cart = require("../../models/other/allIndiaCart");
const Order = require("../../models/other/allIndiaOrder");
const commerce = require("../../utils/allIndiaCommerce");
const AppError = require("../../utils/AppError");
const { asyncHandler } = require("../../utils/asyncHandler");
const { assertObjectId } = require("../../utils/assertObjectId");
const { getPagination } = require("../../utils/listQuery");
const { getPublicBaseUrl } = require("../../utils/mediaUrl");

async function respondCart(req, res) {
  const cart = await commerce.getCart(req.user._id, getPublicBaseUrl(req));
  res.json({ message: "All India cart", data: cart.lines.map(({ cartLineId, cartVersion, ...line }) => line), summary: cart.summary });
}

exports.getCart = asyncHandler(respondCart);
exports.addCart = asyncHandler(async (req, res) => {
  await commerce.setCartLine(req.user._id, req.params.id, req.body || {});
  await respondCart(req, res);
});
exports.removeCart = asyncHandler(async (req, res) => {
  assertObjectId(req.params.id, "Invalid product id");
  const filter = { user: req.user._id, product: req.params.id };
  const variantSku = req.query.variantSku ?? req.body?.variantSku;
  if (variantSku !== undefined) filter.variantSku = String(variantSku).trim();
  await Cart.deleteMany(filter);
  await respondCart(req, res);
});
exports.checkout = asyncHandler(async (req, res) => {
  const order = await commerce.checkout(req.user, req.body || {}, getPublicBaseUrl(req));
  res.status(order.requiresPayment ? 200 : 201).json({ message: order.isTestOrder
    ? "Test order placed. No money has been charged." : "Order created", data: [order] });
});
exports.confirmPayment = asyncHandler(async (req, res) => {
  const order = await commerce.confirmPayment(req.user._id, req.params.orderId, req.body || {}, getPublicBaseUrl(req));
  res.json({ message: "Order payment confirmed", data: [order] });
});
exports.listOrders = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const filter = { user: req.user._id };
  const [orders, total] = await Promise.all([
    Order.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit).lean(), Order.countDocuments(filter),
  ]);
  res.json({ message: "All India orders", data: orders.map((order) => commerce.presentOrder(order, getPublicBaseUrl(req))),
    pagination: { page, limit, total, pages: Math.ceil(total / limit) || 1 } });
});
exports.getOrder = asyncHandler(async (req, res) => {
  assertObjectId(req.params.id, "Invalid order id");
  const order = await Order.findOne({ _id: req.params.id, user: req.user._id }).lean();
  if (!order) throw new AppError("Order not found", 404);
  res.json({ message: "All India order", data: [commerce.presentOrder(order, getPublicBaseUrl(req))] });
});

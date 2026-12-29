/** Count purchasable SKU combinations once; size/color summaries overlap and must not be added. */
function stockQuantity(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(0, Math.floor(number)) : 0;
}

function productStock(product) {
  const stock = product?.variantType === "multi"
    ? (product.combinations || []).filter(combo => combo.status !== "inactive")
      .reduce((sum, combo) => sum + stockQuantity(combo.stock), 0)
    : stockQuantity(product?.stock);
  return { stock, inStock: stock > 0 };
}

module.exports = { productStock, stockQuantity };

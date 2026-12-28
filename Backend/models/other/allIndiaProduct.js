const mongoose = require("mongoose");
const Product = require("./product");

// Reuse the validated product representation in a dedicated website collection.
const schema = Product.schema.clone();
schema.add({
  isDemo: { type: Boolean, default: false, index: true },
  demoSource: { type: String, trim: true },
  inventoryReservations: { type: [{
    _id: false,
    key: { type: String, required: true },
    quantity: { type: Number, required: true, min: 1 },
    variantSku: { type: String, default: "" },
    leaseVersion: { type: Number, default: 0 },
    state: { type: String, enum: ["held", "released"], default: "held" },
  }], default: [] },
});
schema.index({ demoSource: 1 }, { unique: true, sparse: true });
schema.path("slug").index({ unique: true });
for (const field of ["price", "stock", "moq", "discountValue", "taxValue"]) {
  schema.path(field).validate(Number.isFinite, `${field} must be finite`);
}
for (const field of ["stock", "moq"]) {
  schema.path(field).validate(Number.isInteger, `${field} must be an integer`);
}

module.exports = mongoose.model("AllIndiaProduct", schema, "allindiaproducts");

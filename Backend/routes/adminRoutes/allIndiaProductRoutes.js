const express = require("express");
const { processListingImages } = require("../../middleware/imageQuality");
const { protectAdmin } = require("../../middleware/auth");
const { optionalProductFiles } = require("../../middleware/authMultipart");
const { createProductController } = require("../../controllers/adminControllers/productController");
const Product = require("../../models/other/allIndiaProduct");

const controller = createProductController({ Product, isolatedCatalog: true });
const router = express.Router();
router.use(protectAdmin);
router.get("/", controller.listProducts);
router.get("/:id", controller.getProductById);
router.post("/", optionalProductFiles, processListingImages(), controller.createProduct);
router.post("/:id/approve", controller.approveProduct);
router.post("/:id/reject", controller.rejectProduct);
router.patch("/:id", optionalProductFiles, processListingImages(), controller.updateProduct);
router.delete("/:id", controller.deleteProduct);

module.exports = router;

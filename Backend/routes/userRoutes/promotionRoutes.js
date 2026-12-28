const express = require("express");
const { protectUser } = require("../../middleware/auth");
const userPromotionController = require("../../controllers/userControllers/userPromotionController");

const router = express.Router();

// User app Sponsored Banners / verified / presence — JWT required
router.get("/promotional-banners", protectUser, userPromotionController.listPromotionalBanners);
router.get("/verified-vendors", protectUser, userPromotionController.listVerifiedVendors);
router.get("/promoted-products", protectUser, userPromotionController.listPromotedProducts);

module.exports = router;

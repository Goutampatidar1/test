const express = require("express");
const { protectAdmin } = require("../../middleware/auth");
const controller = require("../../controllers/adminControllers/allIndiaOrderController");
const router = express.Router();
router.use(protectAdmin);
router.get("/", controller.listOrders);
router.get("/:id", controller.getOrder);
router.patch("/:id", controller.updateOrder);
module.exports = router;

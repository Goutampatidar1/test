const express = require("express");
const controller = require("../controllers/publicControllers/allIndiaProductController");
const router = express.Router();
router.get("/", controller.listProducts);
router.get("/:id", controller.getProductById);
module.exports = router;

const express = require("express");
const controller = require("../controllers/userControllers/referralController");
const router = express.Router();
router.get("/config", controller.config);
router.get("/validate/:code", controller.validateCode);
module.exports = router;

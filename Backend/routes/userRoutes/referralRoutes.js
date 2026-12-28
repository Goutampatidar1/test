const express = require("express");
const { protectUser } = require("../../middleware/auth");
const controller = require("../../controllers/userControllers/referralController");
const router = express.Router();
router.use(protectUser);
router.get("/", controller.dashboard);
router.get("/history", controller.history);
router.post("/apply", controller.apply);
module.exports = router;

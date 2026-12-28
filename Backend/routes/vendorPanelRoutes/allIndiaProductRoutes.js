const express = require("express");
const { protectVendor } = require("../../middleware/auth");
const router = express.Router();

// Reserved web-panel entry point. Only administrators manage this catalogue today.
router.use(protectVendor);
router.use((req, res) => {
  res.status(403).json({ message: "All India Products is currently managed by administrators" });
});

module.exports = router;

const express = require("express");
const { protectVendor } = require("../../middleware/auth");
const walletController = require("../../controllers/vendorControllers/walletController");

const router = express.Router();

// Compatibility for service apps that already call the vendor wallet read URL.
// The service router still verifies the token and scopes ownership itself.
router.use((req, res, next) => {
  if (req.method === "GET") {
    try {
      const bearer = /^Bearer\s+(.+)$/i.exec(req.headers.authorization || "");
      const payload = bearer && require("../../utils/jwt").verifyAccessToken(bearer[1]);
      if (payload?.role === "venueVendor") return require("../venueVendorRoutes/walletRoutes")(req, res, next);
    } catch { /* Normal auth below reports invalid or missing credentials. */ }
  }
  next();
});
router.use(protectVendor);

router.get("/", walletController.getWallet);
router.get("/balance", walletController.getBalance);
router.get("/transactions", walletController.listWalletTransactions);
router.post("/withdraw", walletController.requestWithdrawal);

module.exports = router;

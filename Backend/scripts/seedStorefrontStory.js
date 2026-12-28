// Seed only the isolated local storefront. All media is bundled for offline reruns.
const fs = require("node:fs/promises");
const path = require("node:path");
const mongoose = require("mongoose");
const uploads = require("../utils/uploadsRoot");
const originals = require("./fixtures/storefront-preview/catalog.json");

const database = "mongodb://127.0.0.1:27148/oho_web_local_qa?replicaSet=ohoLocal";
const categoryArt = {
  "Beauty & Personal Care": "beauty",
  "Home & Kitchen": "home",
  Fashion: "fashion",
  Electronics: "electronics",
};
const descriptions = {
  "brass-lantern": "Use the product image to inspect the lantern frame and warm brass finish. Its upright shape makes it a natural accent on a shelf or side table.",
  saree: "A contrasting border frames the woven silk. Zoom in on the folded fabric to see the border detail and the way the colours sit together.",
  watch: "An analogue face gives this wristwatch a classic profile. Zoom in on the dial and strap to explore the design.",
  perfume: "An amber fragrance presented in a glass bottle. The gallery shows the bottle shape, colour and cap.",
  sneaker: "A low-cut profile and lace-up front define these everyday trainers. Inspect the side profile for the shape of the upper and sole.",
  headphones: "The padded headband connects two over-ear cups. Zoom in on the product photograph for the ear cushions and headband finish.",
};
const url = (name) => `/uploads/storefront-story/${name}.webp`;
const categoryPlaceholder = "/uploads/venue-categories/other.svg";

async function main() {
  await mongoose.connect(database, { serverSelectionTimeoutMS: 5000, autoIndex: false });
  const db = mongoose.connection;
  const source = path.join(__dirname, "fixtures", "storefront-story");
  const destination = path.join(uploads, "storefront-story");
  await fs.mkdir(destination, { recursive: true });
  for (const filename of await fs.readdir(source)) {
    await fs.copyFile(path.join(source, filename), path.join(destination, filename));
  }
  const changes = await db.transaction(async (session) => {
    const products = db.collection("products");
    const vendors = db.collection("vendors");
    const vendor = await vendors.findOne({ businessName: "Fresh Mart Online", approvalStatus: "approved" }, { session });
    if (!vendor) throw new Error("The local Fresh Mart Online checkout fixture must exist first.");
    let modified = 0;
    for (const [name, art] of Object.entries(categoryArt)) {
      const result = await db.collection("categories").updateOne(
        { name, mode: "ecom", status: "active", image: categoryPlaceholder },
        { $set: { image: url("category-" + art) } }, { session },
      );
      modified += result.modifiedCount;
    }
    const vendorLogo = await vendors.updateOne(
      { _id: vendor._id, shopLogo: categoryPlaceholder }, { $set: { shopLogo: url("fresh-mart") } }, { session },
    );
    const vendorCopy = await vendors.updateOne(
      { _id: vendor._id, shopDescription: { $in: [null, ""] } },
      { $set: { shopDescription: "Explore clothing, electronics, beauty and home accessories in the Bengaluru collection." } }, { session },
    );
    modified += vendorLogo.modifiedCount + vendorCopy.modifiedCount;
    for (const [name, description] of Object.entries(descriptions)) {
      const filter = { addedById: vendor._id, sku: "LOCAL-" + name };
      const old = "https://ohoebazar.com/media/products/" + name + ".webp";
      const result = await products.updateOne({ ...filter, thumbnail: old, images: [old] },
        { $set: { thumbnail: url(name), images: [url(name)] } }, { session });
      const copy = await products.updateOne({ ...filter, $expr: { $eq: ["$description", "$shortDescription"] } },
        { $set: { description } }, { session });
      modified += result.modifiedCount + copy.modifiedCount;
    }
    const rules = db.collection("hotdealrules");
    const rule = new mongoose.Types.ObjectId("6a00000000000000ee000001");
    const result = await rules.updateOne({ _id: rule, name: "Storefront preview offers" },
      { $setOnInsert: { description: "Discounted items from the local catalog.", badge: "Offer", vendors: [vendor._id],
        minDiscountPercent: 1, minStock: 1, requireOptIn: true, autoApprove: false, status: "active",
        priority: 0, limit: 12, createdAt: new Date() } }, { upsert: true, session });
    modified += result.upsertedCount;
    for (const item of originals.filter((row) => row.discountValue > 0 || row.variants.some((v) => v.discountValue > 0))) {
      const identity = { _id: new mongoose.Types.ObjectId(item.id), sku: item.sku, addedById: vendor._id };
      // Public snapshots can omit aggregate inventory. The vendor product API derives it
      // from option stock, and Hot Deals reads that aggregate. Keep the current option counts.
      const aggregate = await products.updateOne(
        { ...identity, variantType: "multi", stock: 0, "combinations.stock": { $gt: 0 } },
        [{ $set: { stock: { $sum: "$combinations.stock" } } }], { session },
      );
      modified += aggregate.modifiedCount;
      const result = await products.updateOne(
        { ...identity,
          "hotDeal.status": { $in: [null, "none"] } },
        { $set: { "hotDeal.optIn": true, "hotDeal.status": "approved", "hotDeal.rule": rule } }, { session },
      );
      modified += result.modifiedCount;
    }
    return modified;
  });
  console.log(`Local storefront content ready. ${changes} fields or records updated.`);
}
main().catch((error) => { console.error(error.message); process.exitCode = 1; })
  .finally(() => mongoose.disconnect());

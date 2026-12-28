// Local-only location fixtures. Run from Backend: node scripts/seedLocalLocations.js
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const mongoose = require("mongoose");
const { EJSON } = require("bson");
require("dotenv").config({ path: path.join(__dirname, "..", ".env"), override: true });
const Vendor = require("../models/entity/vendor");
const Product = require("../models/other/product");
const Category = require("../models/other/category");
const SubCategory = require("../models/other/subCategory");
const { hashPassword } = require("../utils/password");
const uploads = require("../utils/uploadsRoot");

const locations = [
  { key: "IND", city: "Bengaluru", area: "Indiranagar", state: "Karnataka", pincode: "560038", phone: "9899900101" },
  { key: "KOR", city: "Bengaluru", area: "Koramangala", state: "Karnataka", pincode: "560034", phone: "9899900102" },
  { key: "AND", city: "Mumbai", area: "Andheri", state: "Maharashtra", pincode: "400053", phone: "9899900103" },
];
const items = [
  { name: "Bamboo Spatula", category: "Home & Kitchen", sub: "Cookware", image: "bamboo-spatula-1.webp", price: 199 },
  { name: "Black Aluminium Cup", category: "Home & Kitchen", sub: "Cookware", image: "black-aluminium-cup-1.webp", price: 349 },
  { name: "Family Tree Photo Frame", category: "Home & Kitchen", sub: "Home Decor", image: "family-tree-photo-frame-1.webp", price: 699 },
];

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri || !["127.0.0.1", "localhost", "[::1]"].includes(new URL(uri).hostname)) {
    throw new Error("This seed requires a loopback MongoDB connection.");
  }
  await mongoose.connect(uri);
  // Validate dependencies before making any changes.
  const catalog = [];
  for (const item of items) {
    const category = await Category.findOne({ name: item.category, mode: "ecom", status: "active" }).orFail();
    const sub = await SubCategory.findOne({ name: item.sub, category: category._id, status: "active" }).orFail();
    const source = path.join(__dirname, "fixtures", "local-catalog-v2", item.image);
    if (!fs.existsSync(source)) throw new Error(`Missing local fixture: ${item.image}`);
    catalog.push({ ...item, categoryId: category._id, subCategoryId: sub._id, source });
  }
  for (const location of locations) {
    const owner = await Vendor.findOne({ phone: location.phone });
    if (owner && owner.email !== `location.${location.key.toLowerCase()}@demo.ohoebazar.local`) {
      throw new Error(`Sample phone is already assigned for ${location.area}`);
    }
  }
  const backup = path.join(os.tmpdir(), "oho-local-db-backups", `locations-${Date.now()}`);
  fs.mkdirSync(backup, { recursive: true });
  for (const Model of [Vendor, Product]) {
    const rows = await Model.collection.find({}).toArray();
    const file = path.join(backup, `${Model.collection.name}.ejson`);
    fs.writeFileSync(file, EJSON.stringify(rows, { relaxed: false }));
    if (EJSON.parse(fs.readFileSync(file, "utf8")).length !== rows.length) throw new Error("Backup verification failed");
  }
  console.log(`Verified local database backup: ${backup}`);
  const mediaDir = path.join(uploads, "local-location-seed");
  fs.mkdirSync(mediaDir, { recursive: true });
  for (const item of catalog) fs.copyFileSync(item.source, path.join(mediaDir, item.image));
  const passwordHash = await hashPassword("12345678");
  for (const location of locations) {
    const email = `location.${location.key.toLowerCase()}@demo.ohoebazar.local`;
    let vendor = await Vendor.findOne({ email });
    if (!vendor) vendor = new Vendor({ email });
    vendor.set({ name: `${location.area} Demo Seller`, businessName: `${location.area} Demo Home Store`,
      phone: location.phone, businessPhone: location.phone, passwordHash,
      city: location.city, subDistrict: location.area, state: location.state, pincode: location.pincode,
      businessAddress: `Demo shop, ${location.area}, ${location.city}`, category: catalog[0].categoryId,
      status: "active", approvalStatus: "approved", isOpen: true, vendorPanelType: "ecom",
      shopLogo: `/uploads/local-location-seed/${catalog[0].image}` });
    await vendor.save();
    for (const [index, item] of catalog.entries()) {
      const sku = `LOCAL-AREA-${location.key}-${index + 1}`;
      let product = await Product.findOne({ sku });
      if (!product) product = new Product({ sku });
      const image = `/uploads/local-location-seed/${item.image}`;
      product.set({ name: `${item.name} — ${location.area}`, slug: sku.toLowerCase(),
        description: `Local demo product available in ${location.area}, ${location.city}.`,
        shortDescription: `Sample homeware in ${location.area}`, category: item.categoryId,
        subCategory: item.subCategoryId, price: item.price, stock: 30, moq: 1,
        thumbnail: image, images: [image], variantType: "single", combinations: [],
        role: "Vendor", addedById: vendor._id, status: "active", adminApproved: true });
      await product.save();
    }
    console.log(`${location.city} / ${location.area}: 3 products; seller ${email}`);
  }
}

main().catch((error) => { console.error(error.message); process.exitCode = 1; })
  .finally(() => mongoose.disconnect());

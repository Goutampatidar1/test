// Replaces the visible QA catalog. Historical products retain their IDs for existing orders.
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const mongoose = require("mongoose");
const Product = require("../models/other/product");
const Category = require("../models/other/category");
const SubCategory = require("../models/other/subCategory");
const uploads = require("../utils/uploadsRoot");

const uri = "mongodb://127.0.0.1:27148/oho_web_local_qa?replicaSet=ohoLocal";
const collection = "local-catalog-v2";
const fixture = path.join(__dirname, "fixtures", collection);
const mediaUrl = filename => "/uploads/" + collection + "/" + filename;
const skuFor = row => "LOCAL-COLLECTION-" + row.id;

async function backup(db, session) {
  const snapshot = {};
  for (const model of [Product, Category, SubCategory]) {
    snapshot[model.collection.name] = await db.collection(model.collection.name).find({}, { session }).toArray();
  }
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "oho-local-catalog-backup-"));
  const file = path.join(directory, "catalog.ejson");
  const data = mongoose.mongo.BSON.EJSON.stringify(snapshot, { relaxed: false });
  await fs.writeFile(file, data, { flag: "wx" });
  if (await fs.readFile(file, "utf8") !== data) throw Error("Backup verification failed");
  return file;
}

async function main() {
  const rows = JSON.parse(await fs.readFile(path.join(fixture, "catalog.json"), "utf8"));
  const skus = rows.map(skuFor);
  if (!rows.length || new Set(skus).size !== rows.length) throw Error("Expected a nonempty catalog with unique SKUs");
  const mediaDirectory = path.join(uploads, collection);
  await fs.mkdir(mediaDirectory, { recursive: true });
  for (const row of rows) {
    if (!row.images.length || !row.subCategory || !row.category || !row.name || !(row.price > 0)) {
      throw Error("Incomplete fixture: " + row.slug);
    }
    for (const image of row.images) {
      if (!/^[a-zA-Z0-9._-]+\.webp$/.test(image)) throw Error("Invalid image filename: " + image);
      await fs.copyFile(path.join(fixture, image), path.join(mediaDirectory, image));
    }
  }
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000, autoIndex: false });
  const db = mongoose.connection.db;
  await mongoose.connection.transaction(async session => {
    const vendor = await db.collection("vendors").findOne({
      businessName: "Fresh Mart Online", approvalStatus: "approved", status: "active",
    }, { session, projection: { _id: 1 } });
    if (!vendor) throw Error("The existing QA checkout vendor is required");
    console.log("Verified backup:", await backup(db, session));
    const categoryIds = new Map();
    const subIds = new Map();
    for (const row of rows) {
      const media = row.images.map(mediaUrl);
      const owner = { role: "Vendor", addedById: vendor._id, mode: "ecom" };
      const options = { upsert: true, new: true, session, runValidators: true };
      if (!categoryIds.has(row.category)) {
        const category = await Category.findOneAndUpdate({ name: row.category, mode: "ecom" }, {
          $set: { status: "active", image: media[0] }, $setOnInsert: owner,
        }, options);
        categoryIds.set(row.category, category._id);
      }
      const category = categoryIds.get(row.category);
      const subKey = row.category + "/" + row.subCategory;
      if (!subIds.has(subKey)) {
        const sub = await SubCategory.findOneAndUpdate({ name: row.subCategory, category }, {
          $set: { status: "active", image: media[0] }, $setOnInsert: owner,
        }, options);
        subIds.set(subKey, sub._id);
      }
      await Product.updateOne({ sku: skuFor(row) }, {
        $set: { name: row.name, slug: row.slug, description: row.description, shortDescription: row.shortDescription,
          price: row.price, category, subCategory: subIds.get(subKey), thumbnail: media[0], images: media,
          status: "active", adminApproved: true },
        $setOnInsert: { stock: 20, role: "Vendor", addedById: vendor._id, variantType: "single", moq: 1 },
      }, options);
    }
    const retired = await Product.updateMany({ sku: { $nin: skus }, status: "active" }, { $set: { status: "inactive" } }, { session });
    await Category.updateMany({ mode: "ecom", status: "active", _id: { $nin: [...categoryIds.values()] } }, { $set: { status: "inactive" } }, { session });
    await SubCategory.updateMany({ mode: "ecom", status: "active", _id: { $nin: [...subIds.values()] } }, { $set: { status: "inactive" } }, { session });
    console.log("Prepared", rows.length, "products in", categoryIds.size, "categories; archived", retired.modifiedCount);
  });
  console.log("Local catalog replacement committed.");
}
main().catch(error => { console.error(error.message); process.exitCode = 1; })
  .finally(() => mongoose.disconnect());

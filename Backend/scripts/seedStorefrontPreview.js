// Offline catalog snapshot for the isolated storefront QA replica set.
const fs = require("node:fs/promises");
const path = require("node:path");
const mongoose = require("mongoose");
const Product = require("../models/other/product");
const AttributeTitle = require("../models/other/attributeTitle");
const AttributeValue = require("../models/other/attributeValue");
const Category = require("../models/other/category");
const SubCategory = require("../models/other/subCategory");
const fixtures = require("./fixtures/storefront-preview/catalog.json");
const uploads = require("../utils/uploadsRoot");

const database = "mongodb://127.0.0.1:27148/oho_web_local_qa?replicaSet=ohoLocal";
const mediaPath = (name) => "/uploads/storefront-preview/" + name;

async function seedProduct(item, vendor, session) {
  if (await Product.exists({ _id: item.id, sku: item.sku }).session(session)) return false;
  const category = await Category.findOne({ name: item.category, mode: "ecom", status: "active" }).session(session).orFail();
  const subFilter = { category: category._id, name: item.category === "Electronics" ? "Smartphones" : "Men's Wear" };
  const subCategory = await SubCategory.findOneAndUpdate(subFilter, {
    $setOnInsert: { addedById: category.addedById, image: mediaPath(item.images[0]), mode: "ecom", role: "Admin" },
  }, { upsert: true, new: true, session });

  const attributeTitles = [];
  const combinations = [];
  for (const variant of item.variants) {
    const attributes = [];
    for (const [index, value] of [variant.primary, variant.secondary].entries()) {
      if (!value) continue;
      const title = await AttributeTitle.findOneAndUpdate(
        { category: category._id, subCategory: subCategory._id, childCategory: null, title: item.dimensions[index] },
        { $setOnInsert: { status: "active" } }, { upsert: true, new: true, session },
      );
      const option = await AttributeValue.findOneAndUpdate(
        { attributeTitle: title._id, value },
        { $setOnInsert: { status: "active", colorCode: index === 1 ? variant.colorCode : "" } }, { upsert: true, new: true, session },
      );
      attributes.push({ attributeTitle: title._id, attributeValue: option._id });
      if (!attributeTitles.some((id) => id.equals(title._id))) attributeTitles.push(title._id);
    }
    combinations.push({ sku: variant.sku, attributes, price: variant.price, discountValue: variant.discountValue,
      stock: variant.stock, images: variant.images.map(mediaPath) });
  }

  await Product.create([{
    _id: item.id, name: item.name, slug: item.slug, sku: item.sku, description: item.description,
    shortDescription: item.shortDescription, price: item.price, discountType: item.discountType,
    discountValue: item.discountValue, taxType: item.taxType, taxValue: item.taxValue, moq: item.moq,
    stock: item.stock, addedById: vendor._id, role: "Vendor", status: "active", adminApproved: true,
    thumbnail: mediaPath(item.images[0]), images: item.images.map(mediaPath), category: category._id,
    subCategory: subCategory._id, variantType: combinations.length ? "multi" : "single", combinations, attributeTitles,
  }], { session });
  return true;
}

async function main() {
  await mongoose.connect(database, { serverSelectionTimeoutMS: 5000, autoIndex: false });
  const vendor = await mongoose.connection.collection("vendors").findOne({
    businessName: "Fresh Mart Online", status: "active", approvalStatus: "approved",
  }, { projection: { _id: 1 } });
  if (!vendor) throw new Error("The existing local QA vendor is required to preview checkout.");
  const directory = path.join(uploads, "storefront-preview");
  await fs.mkdir(directory, { recursive: true });
  for (const item of fixtures) {
    for (const name of item.images) {
      await fs.copyFile(path.join(__dirname, "fixtures", "storefront-preview", name), path.join(directory, name));
    }
  }
  const added = await mongoose.connection.transaction(async (session) => {
    let inserted = 0;
    for (const item of fixtures) {
      if (await seedProduct(item, vendor, session)) inserted++;
    }
    return inserted;
  });
  console.log(`Local preview ready: ${added} added, ${fixtures.length - added} already present.`);
}

main().catch((error) => { console.error(error.message); process.exitCode = 1; })
  .finally(() => mongoose.disconnect());

const fs = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
const assert = require("node:assert/strict");
const sharp = require("sharp");

const DEFAULT_MANIFEST = path.join(__dirname, "fixtures", "all-india-catalog", "catalog.json");
const SOURCE_PREFIX = "all-india-catalog-v1:";
const CATEGORY_ALIASES = {
  "Electronics Accessories": "Electronics",
  "Bags & Accessories": "Fashion",
};

function readOptions(args) {
  const options = { manifest: DEFAULT_MANIFEST, apply: false };
  const values = {
    "--manifest": "manifest", "--mongo-uri": "mongoUri",
    "--local-image-base-url": "localImageBaseUrl", "--env-file": "envFile",
  };
  for (let index = 0; index < args.length; index++) {
    const argument = args[index];
    if (argument === "--apply") {
      options.apply = true;
      continue;
    }
    const key = values[argument];
    if (!key || !args[index + 1] || args[index + 1].startsWith("--")) {
      throw new Error(`Invalid or incomplete option ${argument}`);
    }
    options[key] = args[++index];
  }
  return options;
}

function isLocalUrl(value) {
  try {
    return ["localhost", "127.0.0.1", "[::1]"].includes(new URL(value).hostname);
  } catch {
    return false;
  }
}

function normalizeName(name) {
  return String(name).toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]/g, "");
}

async function loadManifest(filename) {
  const rows = JSON.parse(await fs.readFile(filename, "utf8"));
  assert.equal(rows.length, 60, "Manifest must contain exactly 60 products");
  const root = await fs.realpath(path.dirname(filename));
  const skus = new Set();
  const names = new Set();
  const imageFiles = new Set();
  const prepared = [];
  for (const row of rows) {
    assert.match(row.sku, /^INDIA-DEMO-\d{3}$/, "Invalid demonstration SKU");
    assert(!skus.has(row.sku), `Duplicate SKU ${row.sku}`);
    skus.add(row.sku);
    assert(typeof row.productName === "string" && row.productName.trim().length >= 3 && row.productName.length <= 50,
      `Invalid product name for ${row.sku}`);
    assert(!names.has(row.productName), `Duplicate product name ${row.sku}`);
    names.add(row.productName);
    assert(typeof row.category === "string" && row.category.trim(), `Missing category ${row.sku}`);
    assert(Number.isFinite(row.price) && row.price >= 1, `Invalid price ${row.sku}`);
    assert(Number.isFinite(row.mrp) && row.mrp >= row.price, `Invalid MRP ${row.sku}`);
    assert(Number.isInteger(row.stock) && row.stock >= 0, `Invalid stock ${row.sku}`);
    assert.equal(row.isDemo, true, `${row.sku} must be marked as demonstration data`);
    assert(typeof row.description === "string" && row.description.length >= 20 && row.description.length <= 2000,
      `Invalid description ${row.sku}`);
    assert(Array.isArray(row.specifications) && row.specifications.length >= 2,
      `Missing product specifications ${row.sku}`);
    assert(row.specifications.every((item) => typeof item.label === "string" && item.label.trim() &&
      typeof item.value === "string" && item.value.trim()), `Invalid specifications ${row.sku}`);
    assert.match(row.imageFile, /^images\/[a-z0-9-]+\.webp$/, `Invalid image path ${row.sku}`);
    assert(!imageFiles.has(row.imageFile), `Duplicate product image ${row.sku}`);
    imageFiles.add(row.imageFile);
    const imagePath = await fs.realpath(path.join(root, row.imageFile));
    assert(imagePath.startsWith(root + path.sep), `Image outside fixture directory ${row.sku}`);
    const image = await fs.readFile(imagePath);
    const metadata = await sharp(image).metadata();
    assert(metadata.width >= 256 && metadata.height >= 256 && metadata.format === "webp",
      `Invalid image dimensions or format ${row.sku}`);
    prepared.push({ ...row, imagePath, imageSha256: crypto.createHash("sha256").update(image).digest("hex") });
  }
  return prepared;
}

function mapTaxonomy(rows, categories, subCategories) {
  const mappings = new Map();
  for (const sourceName of new Set(rows.map((row) => row.category))) {
    const targetName = CATEGORY_ALIASES[sourceName] || sourceName;
    const category = categories.find((item) => normalizeName(item.name) === normalizeName(targetName));
    assert(category, `No existing active e-commerce category matches ${sourceName} (expected ${targetName})`);
    const children = subCategories.filter((item) => String(item.category) === String(category._id));
    assert(children.length, `No existing active sub-category belongs to ${category.name}`);
    mappings.set(sourceName, { category, subCategory: children[0], subCategories: children });
  }
  return mappings;
}

function selectSubCategory(row, mapping) {
  const name = row.productName.toLowerCase();
  const choices = {
    "Fashion": "Mens Shirts",
    "Bags & Accessories": "Handbags",
    "Home & Kitchen": "Home Decoration",
    "Electronics Accessories": "Mobile Accessories",
    "Beauty & Personal Care": "Beauty",
    "Sports & Outdoors": "Sports Accessories",
  };
  let preferred = choices[row.category];
  if (row.category === "Home & Kitchen") {
    if (/mug|bottle/.test(name)) preferred = "Drinkware";
    if (/serving board|storage jars|dinner plates|cutlery/.test(name)) preferred = "Cooking Utensils";
  }
  if (row.category === "Electronics Accessories" && /speaker/.test(name)) preferred = "Smart Speakers";
  if (row.category === "Fashion") {
    if (/sunglasses/.test(name)) preferred = "Sunglasses";
    if (/shoes|sneakers/.test(name)) preferred = "Mens Shoes";
    if (/earrings/.test(name)) preferred = "Earrings";
  }
  return (mapping.subCategories || []).find((item) => normalizeName(item.name) === normalizeName(preferred))
    || mapping.subCategory;
}

function toProduct(row, mapping, ownerId, imageUrl) {
  return {
    demoSource: SOURCE_PREFIX + row.sku,
    isDemo: true,
    name: row.productName.trim(),
    slug: row.productName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") + "-" + row.sku.toLowerCase(),
    sku: row.sku,
    description: row.description,
    shortDescription: row.specifications.map((item) => item.value).join(" · "),
    category: mapping.category._id,
    subCategory: selectSubCategory(row, mapping)._id,
    price: row.mrp,
    discountType: "flat",
    discountValue: row.mrp - row.price,
    stock: row.stock,
    moq: 1,
    variantType: "single",
    thumbnail: imageUrl,
    images: [imageUrl],
    videos: [],
    combinations: [],
    attributeTitles: [],
    role: "Admin",
    addedById: ownerId,
    adminApproved: true,
    status: "active",
  };
}

async function ensureS3Image(media, row, objectName) {
  const { HeadObjectCommand } = require("@aws-sdk/client-s3");
  try {
    const existing = await media.client.send(new HeadObjectCommand(media.objectParams(objectName)));
    if (existing.Metadata?.sha256 === row.imageSha256) return false;
  } catch (error) {
    if (!media.missing(error)) throw error;
  }
  await media.putFile(objectName, row.imagePath, {
    CacheControl: "public, max-age=31536000, immutable",
    Metadata: { sha256: row.imageSha256, source: "all-india-catalog-v1" },
  });
  return true;
}

async function main(args = process.argv.slice(2)) {
  const options = readOptions(args);
  // Explicit arguments and process environment retain precedence over dotenv files.
  if (options.mongoUri) process.env.MONGODB_URI = options.mongoUri;
  require("dotenv").config({ path: options.envFile || path.join(__dirname, "..", ".env"), override: false });
  const uri = process.env.MONGODB_URI;
  assert(uri, "MONGODB_URI or --mongo-uri is required");
  if (options.localImageBaseUrl) {
    assert(isLocalUrl(uri) && /^mongodb:\/\//.test(uri), "Local fixture media requires a loopback MongoDB URI");
    assert(isLocalUrl(options.localImageBaseUrl) && /^https?:\/\//.test(options.localImageBaseUrl),
      "Local fixture image base must use a loopback HTTP URL");
  }
  const rows = await loadManifest(path.resolve(options.manifest));
  const mongoose = require("mongoose");
  const AllIndiaProduct = require("../models/other/allIndiaProduct");
  const Product = require("../models/other/product");
  const Admin = require("../models/entity/admin");
  const Category = require("../models/other/category");
  const SubCategory = require("../models/other/subCategory");
  const media = options.localImageBaseUrl ? null : require("../utils/s3Media");
  assert(options.localImageBaseUrl || media.enabled, "S3 storage must be configured");
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000, autoIndex: false });
  try {
    const [owner, categories, subCategories, normalBefore] = await Promise.all([
      Admin.findOne({ status: "active" }).select("_id").sort({ createdAt: 1, _id: 1 }).lean(),
      Category.find({ status: "active", mode: "ecom" }).select("_id name").sort({ name: 1, _id: 1 }).lean(),
      SubCategory.find({ status: "active", mode: "ecom" }).select("_id name category").sort({ name: 1, _id: 1 }).lean(),
      Product.countDocuments(),
    ]);
    assert(owner, "An existing active administrator is required");
    const mappings = mapTaxonomy(rows, categories, subCategories);
    const plans = rows.map((row) => {
      const objectName = `uploads/all-india/${row.sku.toLowerCase()}-${row.imageSha256.slice(0, 16)}.webp`;
      const imageUrl = options.localImageBaseUrl
        ? options.localImageBaseUrl.replace(/\/$/, "") + "/" + row.imageFile
        : "/" + objectName;
      return { row, objectName, product: toProduct(row, mappings.get(row.category), owner._id, imageUrl) };
    });
    for (const plan of plans) await new AllIndiaProduct(plan.product).validate();
    const sources = plans.map((plan) => plan.product.demoSource);
    const existing = await AllIndiaProduct.find({
      $or: [{ demoSource: { $in: sources } }, { sku: { $in: rows.map((row) => row.sku) } }],
    }).select("demoSource sku").lean();
    for (const item of existing) {
      assert(sources.includes(item.demoSource), `Existing SKU ${item.sku} is outside this seed and will be preserved`);
      assert.equal(item.demoSource, SOURCE_PREFIX + item.sku, `Existing seed identity mismatch for ${item.sku}`);
    }
    console.log(JSON.stringify({
      mode: options.apply ? "apply" : "dry-run", products: plans.length,
      mapping: [...mappings].map(([source, value]) => ({
        source,
        category: value.category.name,
        subCategories: [...new Set(rows.filter((row) => row.category === source)
          .map((row) => selectSubCategory(row, value).name))],
      })),
      productMapping: rows.map((row) => ({ sku: row.sku,
        category: mappings.get(row.category).category.name,
        subCategory: selectSubCategory(row, mappings.get(row.category)).name })),
      unmatchedCategories: [],
    }));
    if (!options.apply) return;
    await AllIndiaProduct.createIndexes();
    let inserted = 0;
    let uploaded = 0;
    for (const plan of plans) {
      // Existing documents retain all administrator edits, including demo status and images.
      if (existing.some((item) => item.demoSource === plan.product.demoSource)) continue;
      if (media) {
        if (await ensureS3Image(media, plan.row, plan.objectName)) uploaded++;
      }
      const now = new Date();
      const result = await AllIndiaProduct.updateOne(
        { demoSource: plan.product.demoSource },
        { $setOnInsert: { ...plan.product, createdAt: now, updatedAt: now } },
        { upsert: true, runValidators: true, setDefaultsOnInsert: true, timestamps: false },
      );
      inserted += result.upsertedCount || 0;
    }
    const [seeded, normalAfter] = await Promise.all([
      AllIndiaProduct.countDocuments({ demoSource: { $in: sources } }),
      Product.countDocuments(),
    ]);
    assert.equal(seeded, 60, "Expected all 60 seed identities to exist");
    assert.equal(normalAfter, normalBefore, "Normal product count changed during seed verification");
    console.log(JSON.stringify({ inserted, skipped: plans.length - inserted, uploadedImages: uploaded,
      totalSeedProducts: seeded, normalProductCountBefore: normalBefore, normalProductCountAfter: normalAfter }));
  } finally {
    await mongoose.disconnect();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error("All India catalogue seed failed", error.code || error.name);
    // Validation assertions identify public fixture data without exposing connection credentials.
    if (error.code === "ERR_ASSERTION") console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = { main, readOptions, loadManifest, mapTaxonomy, toProduct, isLocalUrl, selectSubCategory };

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const sharp = require("sharp");
const { normalizeImageFile } = require("../utils/imageNormalize");
const { BANNER_IMAGE_OPTIONS, MOBILE_BANNER_SPEC, validateBannerDimensions } = require("../utils/bannerSpecs");

test("banner normalization preserves desktop-resolution artwork and never enlarges small files", async t => {
  const media = require("../utils/s3Media");
  const wasEnabled = media.enabled;
  media.enabled = false; // Synthetic image fixtures must never be uploaded, even with S3 configured.
  t.after(() => { media.enabled = wasEnabled; });
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "oho-banner-quality-"));
  const files = [];
  try {
    for (const [width, height, expectedWidth] of [[2600, 1000, 2600], [339, 128, 339], [5200, 2000, 3840]]) {
      const file = path.join(directory, `fixture-${width}.jpg`); files.push(file);
      await sharp({ create: { width, height, channels: 3, background: "#ffa53d" } }).jpeg({ quality: 100 }).toFile(file);
      const result = await normalizeImageFile(file, BANNER_IMAGE_OPTIONS);
      assert.equal(result.width, expectedWidth);
      assert.ok(Math.abs(result.width / result.height - width / height) < 0.01);
      const metadata = await sharp(file).metadata(); assert.equal(metadata.format, "jpeg");
      assert.equal(metadata.width, expectedWidth);
    }
    assert.equal(BANNER_IMAGE_OPTIONS.quality, 95);
  } finally {
    for (const file of files) await fs.rm(file, { force: true });
    await fs.rmdir(directory);
  }
});

test("web-quality recommendations match the vendor panel while keeping mobile API acceptance", async () => {
  const vendor = await import(pathToFileURL(path.resolve(__dirname, "../../VenueVendorPanel/src/utils/bannerSpecs.js")));
  assert.equal(MOBILE_BANNER_SPEC.recommendedWidth, 2600);
  assert.equal(MOBILE_BANNER_SPEC.recommendedHeight, 1000);
  for (const [width, height] of [[339, 128], [280, 108], [2600, 1000]]) {
    assert.equal(validateBannerDimensions("ecom", width, height), "");
    assert.equal(vendor.validateVendorBannerDimensions(width, height), "");
  }
  assert.equal(vendor.VENDOR_BANNER_SPEC.recommendedWidth, MOBILE_BANNER_SPEC.recommendedWidth);
  assert.equal(vendor.VENDOR_BANNER_SPEC.recommendedHeight, MOBILE_BANNER_SPEC.recommendedHeight);
});

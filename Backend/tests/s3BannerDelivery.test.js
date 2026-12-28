const { test } = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");

process.env.AWS_BUCKET_NAME = "synthetic-banner-bucket";
process.env.AWS_REGION = "ap-south-1";
process.env.PUBLIC_BANNER_MEDIA_BASE_URL = "https://synthetic-banner-bucket.s3.ap-south-1.amazonaws.com";
const media = require("../utils/s3Media");

test("public banner links redirect to S3 and deleted objects remain unavailable", async (context) => {
  const original = media.client.send;
  let deleted = false;
  media.client.send = async () => ({ Metadata: deleted ? { deleted: "true" } : {}, ContentLength: 1 });
  const app = express();
  app.use("/uploads", (req, res, next) => media.serve(req, res, next));
  const server = app.listen(0, "127.0.0.1");
  await new Promise(resolve => server.once("listening", resolve));
  context.after(async () => {
    media.client.send = original;
    await new Promise(resolve => server.close(resolve));
  });
  const base = "http://127.0.0.1:" + server.address().port;
  const response = await fetch(base + "/uploads/banner/example.png", { redirect: "manual" });
  assert.equal(response.status, 302);
  assert.equal(response.headers.get("location"), "https://synthetic-banner-bucket.s3.ap-south-1.amazonaws.com/oho-ebazar/uploads/banner/example.png");
  deleted = true;
  assert.equal((await fetch(base + "/uploads/banner/deleted.png", { redirect: "manual" })).status, 404);
  assert.equal(media.publicBannerUrl("uploads/invoices/private.pdf"), "");
  assert.equal(media.publicBannerUrl("uploads/vendor/aadhaar.png"), "");
});

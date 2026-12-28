const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const express = require("express");
const media = require("../utils/s3Media");

test("all supported multipart types use S3 and remove local staging files", async (context) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "oho-upload-"));
  const rootModule = require.resolve("../utils/uploadsRoot");
  require(rootModule);
  require.cache[rootModule].exports = directory;
  const uploaded = [];
  const original = { enabled: media.enabled, putFile: media.putFile, remove: media.remove, uploadName: media.uploadName };
  media.enabled = true;
  media.uploadName = filename => "uploads/" + path.relative(directory, filename).split(path.sep).join("/");
  media.putFile = async (key, filename) => {
    uploaded.push({ key, bytes: await fs.readFile(filename) });
  };
  media.remove = async () => {};
  const uploader = require("../utils/fileUploader")("banner").single("file");
  const app = express();
  app.post("/upload", uploader, (req, res) => res.json({ filename: req.file.filename, path: req.file.path }));
  app.use((error, req, res, next) => res.status(502).json({ message: "Upload failed" }));
  const server = app.listen(0, "127.0.0.1");
  await new Promise(resolve => server.once("listening", resolve));
  context.after(async () => {
    Object.assign(media, original);
    await new Promise(resolve => server.close(resolve));
    await fs.rm(directory, { recursive: true, force: true });
  });
  const base = "http://127.0.0.1:" + server.address().port;
  for (const [filename, type, expected] of [
    ["banner.PNG", "image/png", ".png"],
    ["clip.mp4", "video/mp4", ".mp4"],
    ["voice.mp3", "audio/mpeg", ".mp3"],
    ["document.pdf", "application/pdf", ".pdf"],
    ["sheet.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", ".xlsx"],
    ["archive.zip", "application/x-zip-compressed", ".zip"],
    ["mobile-upload", "image/jpeg", ".jpg"],
    ["mobile-upload.bin", "audio/mp4", ".m4a"],
  ]) {
    const form = new FormData();
    form.set("file", new Blob(["synthetic upload"], { type }), filename);
    const response = await fetch(base + "/upload", { method: "POST", body: form });
    assert.equal(response.status, 200, filename);
    const result = await response.json();
    assert.equal(path.extname(result.filename), expected);
    assert.equal(uploaded.at(-1).key, "uploads/banner/" + result.filename);
  }
  for (let attempt = 0; attempt < 20; attempt++) {
    if (!(await fs.readdir(path.join(directory, "banner"))).length) break;
    await new Promise(resolve => setTimeout(resolve, 20));
  }
  assert.deepEqual(await fs.readdir(path.join(directory, "banner")), []);
  media.putFile = async () => { throw new Error("S3 unavailable"); };
  const form = new FormData();
  form.set("file", new Blob(["synthetic failure"], { type: "image/png" }), "failed.png");
  assert.equal((await fetch(base + "/upload", { method: "POST", body: form })).status, 502);
  assert.deepEqual(await fs.readdir(path.join(directory, "banner")), []);
});

test("S3 supports the shared uploader's audio and document extensions", () => {
  for (const extension of ["jpg", "png", "mp4", "mp3", "wav", "ogg", "m4a", "aac", "pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "txt", "zip"]) {
    assert.ok(media.mediaType("uploads/test/example." + extension), extension);
  }
  assert.equal(media.extensionForType("application/octet-stream"), "");
});

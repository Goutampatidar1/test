const fs = require("node:fs");
const path = require("node:path");
const { pipeline } = require("node:stream/promises");
const { S3Client, PutObjectCommand, GetObjectCommand, HeadObjectCommand, DeleteObjectCommand } = require("@aws-sdk/client-s3");
const uploadsRoot = require("./uploadsRoot");

const types = {
  jpg: "image/jpeg", jpeg: "image/jpeg", jfif: "image/jpeg", png: "image/png",
  webp: "image/webp", gif: "image/gif", avif: "image/avif", svg: "image/svg+xml",
  ico: "image/x-icon", heic: "image/heic", mp4: "video/mp4", m4v: "video/mp4",
  mov: "video/quicktime", webm: "video/webm", avi: "video/x-msvideo",
  mp3: "audio/mpeg", wav: "audio/wav", ogg: "audio/ogg", m4a: "audio/mp4", aac: "audio/aac",
  pdf: "application/pdf", doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  txt: "text/plain", zip: "application/zip",
};
const bucket = process.env.AWS_BUCKET_NAME;
const client = bucket && new S3Client({ region: process.env.AWS_REGION });

function mediaType(name) {
  return types[path.extname(name).slice(1).toLowerCase()];
}

function extensionForType(mimetype) {
  const canonical = { "image/jpg": "image/jpeg", "image/vnd.microsoft.icon": "image/x-icon", "application/x-zip-compressed": "application/zip", "audio/webm": "video/webm" };
  const type = canonical[mimetype] || mimetype;
  const extension = Object.keys(types).find(key => types[key] === type);
  return extension ? "." + extension : "";
}

function objectParams(name) {
  if (!/^(uploads|live\/uploads|site)\//.test(name) || /[\\\x00-\x1f]/.test(name) ||
      name.split("/").some(part => !part || part === "." || part === "..") || !mediaType(name)) {
    throw new Error("Invalid media object path");
  }
  return { Bucket: bucket, Key: "oho-ebazar/" + name };
}

function publicBannerUrl(name) {
  const base = process.env.PUBLIC_BANNER_MEDIA_BASE_URL?.replace(/\/$/, "");
  if (!base || !/^uploads\/banner\/[^/]+$/i.test(name) || !mediaType(name)?.startsWith("image/")) return "";
  const params = objectParams(name);
  return base + "/" + params.Key.split("/").map(encodeURIComponent).join("/");
}

function uploadName(filename) {
  return "uploads/" + path.relative(uploadsRoot, filename).split(path.sep).join("/");
}

async function putFile(name, filename, extra = {}) {
  const params = objectParams(name);
  const { size } = await fs.promises.stat(filename);
  const body = fs.createReadStream(filename);
  try {
    await client.send(new PutObjectCommand({ ...params, ...extra, Body: body, ContentLength: size, ContentType: mediaType(name) }));
  } finally {
    body.destroy();
  }
}

function missing(error) {
  return error.$metadata?.httpStatusCode === 404 || error.name === "NoSuchKey";
}

async function serve(req, res, next, name) {
  if (!client || !["GET", "HEAD"].includes(req.method)) return next();
  let params;
  try {
    params = objectParams(name || req.baseUrl.split("/").pop() + decodeURIComponent(req.path));
  } catch {
    return next();
  }
  try {
    const options = { ...params, Range: req.headers.range, IfNoneMatch: req.headers["if-none-match"] };
    const direct = !req.headers.origin && publicBannerUrl(name || req.baseUrl.split("/").pop() + decodeURIComponent(req.path));
    if (direct) {
      const head = await client.send(new HeadObjectCommand(params));
      if (head.Metadata?.deleted === "true") return res.sendStatus(404);
      res.set("Cache-Control", "no-cache");
      return res.redirect(302, direct);
    }
    const result = await client.send(req.method === "HEAD" ? new HeadObjectCommand(options) : new GetObjectCommand(options));
    if (result.Metadata?.deleted === "true") {
      result.Body?.destroy();
      return res.sendStatus(404);
    }
    res.status(result.ContentRange ? 206 : 200);
    res.set("Content-Type", mediaType(params.Key));
    res.set("X-OHO-Media-Storage", "s3");
    res.set("X-Content-Type-Options", "nosniff");
    res.set("Content-Security-Policy", "sandbox");
    res.set("Accept-Ranges", "bytes");
    res.set("Content-Length", String(result.ContentLength));
    if (params.Key.includes("/site/")) res.set("Cache-Control", "public, max-age=300");
    if (result.ETag) res.set("ETag", result.ETag);
    if (result.LastModified) res.set("Last-Modified", result.LastModified.toUTCString());
    if (result.ContentRange) res.set("Content-Range", result.ContentRange);
    if (!result.Body) return res.end();
    await pipeline(result.Body, res);
  } catch (error) {
    if (res.destroyed || res.headersSent) return;
    if (missing(error)) return res.sendStatus(404);
    if ([304, 416].includes(error.$metadata?.httpStatusCode)) return res.status(error.$metadata.httpStatusCode).end();
    return next(error);
  }
}

async function remove(name) {
  if (!client || !mediaType(name)) return;
  const params = objectParams(name);
  try {
    await client.send(new DeleteObjectCommand(params));
  } catch (error) {
    if (error.name !== "AccessDenied") throw error;
    // Some app roles can replace objects but cannot delete keys. Remove the
    // content in that case and make the existing media link return 404.
    await client.send(new PutObjectCommand({ ...params, Body: Buffer.alloc(0), Metadata: { deleted: "true" } }));
  }
}

module.exports = { enabled: Boolean(client), putFile, uploadName, mediaType, extensionForType, serve, remove, objectParams, publicBannerUrl, client, missing };

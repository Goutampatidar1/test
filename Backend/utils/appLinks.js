const fs = require("node:fs/promises");
const path = require("node:path");

const root = path.resolve(__dirname, "../server");

function appLinks({ assetLinksPath = path.join(root, ".well-known/assetlinks.json") } = {}) {
  return async (req, res, next) => {
    const pathname = (req.url || "/").split("?")[0];
    const association = pathname === "/.well-known/assetlinks.json";
    const opening = pathname.startsWith("/app/");
    if (!association && !opening) return next();
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "no-cache");
    if (!["GET", "HEAD"].includes(req.method)) {
      res.statusCode = 405;
      res.setHeader("Allow", "GET, HEAD");
      return res.end();
    }
    if (opening && !/^\/app\/[a-f\d]{24}\/?$/i.test(pathname)) {
      res.statusCode = 404;
      return res.end("Product link not found.");
    }
    try {
      const file = association ? assetLinksPath : path.join(root, "app/open.html");
      const body = await fs.readFile(file, "utf8");
      if (association) {
        const statements = JSON.parse(body);
        if (!Array.isArray(statements) || !statements.some(statement =>
          statement.relation?.includes("delegate_permission/common.handle_all_urls") &&
          statement.target?.namespace === "android_app" &&
          /^[a-zA-Z]\w*(?:\.[a-zA-Z]\w*)+$/.test(statement.target.package_name || "") &&
          statement.target.sha256_cert_fingerprints?.some(fingerprint => /^(?:[A-F\d]{2}:){31}[A-F\d]{2}$/i.test(fingerprint))
        )) throw new Error("Invalid Android association");
      }
      res.statusCode = 200;
      res.setHeader("Content-Type", association ? "application/json; charset=utf-8" : "text/html; charset=utf-8");
      if (opening) res.setHeader("X-Robots-Tag", "noindex, follow");
      return res.end(req.method === "HEAD" ? undefined : body);
    } catch {
      res.statusCode = 503;
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      return res.end(req.method === "HEAD" ? undefined : JSON.stringify({ message: "Android App Links configuration is pending." }));
    }
  };
}

module.exports = appLinks;

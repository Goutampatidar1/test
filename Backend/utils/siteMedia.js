const media = require("./s3Media");

module.exports = function serveSiteAsset(req, res, next) {
  let name;
  try {
    name = "site" + decodeURIComponent(req.path);
    media.objectParams(name);
  } catch {
    return res.sendStatus(404);
  }
  return media.serve(req, res, next, name);
};

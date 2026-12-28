const multer = require("multer");
const path = require("path");
const fs = require("fs");
const AppError = require("./AppError");
const uploadsRoot = require("./uploadsRoot");
const media = require("./s3Media");

// Keep a staged file while controllers validate and resize it. Multer still
// receives its normal disk metadata and can roll back a partial multipart form.
function s3Storage(disk) {
  return {
    _handleFile(req, file, done) {
      disk._handleFile(req, file, async (err, info) => {
        if (err) return done(err);
        try {
          await media.putFile(media.uploadName(info.path), info.path);
          const cleanup = () => fs.promises.rm(info.path, { force: true }).catch(console.error);
          if (req.res.destroyed) cleanup();
          else req.res.once("close", cleanup);
          done(null, info);
        } catch (error) {
          await fs.promises.rm(info.path, { force: true }).catch(console.error);
          done(error);
        }
      });
    },
    _removeFile(req, file, done) {
      Promise.all([media.remove(media.uploadName(file.path)), fs.promises.rm(file.path, { force: true })])
        .then(() => done(null), done);
    },
  };
}

const allowedTypes = [
  // Images
  "image/jpeg",
  "image/png",
  "image/jpg",
  "image/gif",
  "image/webp",
  "image/svg+xml",
  "image/x-icon",
  "image/vnd.microsoft.icon",
  // Video
  "video/mp4",
  "video/quicktime",
  "video/x-msvideo",
  "video/webm",
  // Audio
  "audio/mpeg",
  "audio/wav",
  "audio/ogg",
  "audio/webm",
  "audio/mp4",
  "audio/aac",
  // Documents
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "text/plain",
  // Archives
  "application/zip",
  "application/x-zip-compressed",
];

function createUploader(folderName = "") {
  const uploadPath = folderName ? path.join(uploadsRoot, folderName) : uploadsRoot;

  // Ensure folder exists
  if (!fs.existsSync(uploadPath)) {
    fs.mkdirSync(uploadPath, { recursive: true });
  }

  const storage = multer.diskStorage({
    destination: function (req, file, cb) {
      cb(null, uploadPath);
    },
    filename: function (req, file, cb) {
      const uniqueSuffix = Date.now() + "-" + Math.round(Math.random() * 1e9);
      const originalExtension = path.extname(file.originalname).toLowerCase();
      const ext = media.mediaType(file.originalname)
        ? originalExtension
        : media.extensionForType(file.mimetype);
      cb(null, file.fieldname.replace("[]", "") + "-" + uniqueSuffix + ext);
    },
  });

  const fileFilter = (req, file, cb) => {
    const ext = path.extname(file.originalname || "").toLowerCase();
    if (allowedTypes.includes(file.mimetype) || ext === ".ico") {
      cb(null, true);
    } else {
      cb(new AppError("Unsupported file type", 400), false);
    }
  };

  return multer({
    storage: media.enabled ? s3Storage(storage) : storage,
    fileFilter,
    limits: {
      fileSize: 50 * 1024 * 1024,
    },
  });
}

module.exports = createUploader;

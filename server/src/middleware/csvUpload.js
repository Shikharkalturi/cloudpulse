import multer from "multer";
import AppError from "../utils/AppError.js";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 1024 * 1024, files: 1, fields: 0, parts: 1 },
  fileFilter(_req, file, callback) {
    if (!file.originalname.toLowerCase().endsWith(".csv")) {
      return callback(new AppError(400, "INVALID_FILE_TYPE", "Upload a .csv file"));
    }
    return callback(null, true);
  },
});

export default function csvUpload(req, res, next) {
  upload.single("file")(req, res, (error) => {
    if (!error) {
      if (!req.file) return next(new AppError(400, "FILE_REQUIRED", "A CSV file is required"));
      return next();
    }

    if (error instanceof multer.MulterError) {
      if (error.code === "LIMIT_FILE_SIZE") {
        return next(new AppError(413, "FILE_TOO_LARGE", "CSV upload must not exceed 1 MiB"));
      }
      return next(new AppError(400, "INVALID_UPLOAD", "CSV upload must contain one file and no extra fields"));
    }
    return next(error);
  });
}

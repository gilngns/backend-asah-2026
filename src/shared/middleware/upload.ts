import multer from "multer";
import { config } from "../../config.js";
import { AppError } from "../errors.js";

const ALLOWED = new Set(["image/jpeg", "image/png", "image/webp"]);

export const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.maxUploadBytes, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED.has(file.mimetype)) return cb(null, true);
    cb(new AppError(415, "unsupported_media_type", "Format gambar harus JPG, PNG, atau WEBP."));
  },
}).single("image");

export function requireFile(file: Express.Multer.File | undefined): Express.Multer.File {
  if (!file || file.size === 0) throw new AppError(400, "invalid_image", "Kirim foto pada field `image`.");
  return file;
}
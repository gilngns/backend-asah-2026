import type { ErrorRequestHandler, RequestHandler } from "express";
import multer from "multer";
import { ZodError } from "zod";
import { AppError } from "../errors.js";
import { config } from "../../config.js";

function send(res: Parameters<ErrorRequestHandler>[2], status: number, code: string, message: string, details = {}) {
  res.status(status).json({ error: { code, message, details } });
}

export const notFoundHandler: RequestHandler = (req, res) => {
  send(res, 404, "not_found", `Endpoint ${req.method} ${req.path} tidak ada.`);
};

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof AppError) return send(res, err.status, err.code, err.message, err.details);

  if (err instanceof ZodError) {
    const fields = err.issues.map((i) => ({ field: i.path.join("."), message: i.message }));
    return send(res, 422, "invalid_request", "Data yang dikirim tidak valid.", { fields });
  }

  if (err instanceof multer.MulterError) {
    if (err.code === "LIMIT_FILE_SIZE") {
      return send(res, 413, "file_too_large", `Ukuran file melebihi batas ${config.maxUploadBytes / 1024 / 1024} MB.`);
    }
    return send(res, 400, "invalid_upload", "Unggahan tidak valid. Kirim satu file pada field `image`.", { reason: err.code });
  }

  if (err?.type === "entity.parse.failed") return send(res, 400, "invalid_json", "Body JSON tidak valid.");

  console.error(err);
  return send(res, 500, "internal_error", "Terjadi kesalahan di server. Coba lagi.");
};

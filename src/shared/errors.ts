export class AppError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

export const badRequest = (message: string, details?: Record<string, unknown>) =>
  new AppError(400, "bad_request", message, details);
export const unauthorized = (message = "Silakan masuk terlebih dahulu.") => new AppError(401, "unauthorized", message);
export const forbidden = (message = "Anda tidak punya akses.") => new AppError(403, "forbidden", message);
export const notFound = (message = "Data tidak ditemukan.") => new AppError(404, "not_found", message);
export const conflict = (message: string) => new AppError(409, "conflict", message);

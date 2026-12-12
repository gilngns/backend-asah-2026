import { z } from "zod";

const email = z.string().trim().toLowerCase().email("Format email tidak valid.");
const password = z.string().min(8, "Kata sandi minimal 8 karakter.").max(72, "Kata sandi maksimal 72 karakter.");

export const phone = z
  .string()
  .transform((v) => v.replace(/\D/g, "").replace(/^62/, "0").replace(/^8/, "08"))
  .pipe(z.string().regex(/^0\d{8,14}$/, "Nomor WhatsApp tidak valid."));

export const registerBody = z.object({
  email,
  password,
  name: z.string().trim().max(100).optional(),
  phone: phone.optional(),
});
export type RegisterBody = z.infer<typeof registerBody>;

export const loginBody = z.object({ email, password: z.string().min(1) });
export type LoginBody = z.infer<typeof loginBody>;

export const updateProfileBody = z.object({
  name: z.string().trim().min(1, "Nama wajib diisi.").max(100).optional(),
  phone: phone.optional(),
});
export type UpdateProfileBody = z.infer<typeof updateProfileBody>;

export const forgotPasswordBody = z.object({ email });

export const verifyOtpBody = z.object({
  email,
  otp: z.string().trim().regex(/^\d{6}$/, "Kode OTP terdiri dari 6 angka."),
});

export const resetPasswordBody = z.object({ token: z.string().min(1), password });

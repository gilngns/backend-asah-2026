import { z } from "zod";

const email = z.string().trim().toLowerCase().email("Format email tidak valid.");
const password = z.string().min(8, "Kata sandi minimal 8 karakter.").max(72, "Kata sandi maksimal 72 karakter.");

export const registerBody = z.object({ email, password, name: z.string().trim().max(100).optional() });
export type RegisterBody = z.infer<typeof registerBody>;

export const loginBody = z.object({ email, password: z.string().min(1) });
export type LoginBody = z.infer<typeof loginBody>;

export const forgotPasswordBody = z.object({ email });

export const verifyOtpBody = z.object({
  email,
  otp: z.string().trim().regex(/^\d{6}$/, "Kode OTP terdiri dari 6 angka."),
});

export const resetPasswordBody = z.object({ token: z.string().min(1), password });

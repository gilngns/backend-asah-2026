import { createHash, randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import type { User } from "../../generated/prisma/client.js";
import { config } from "../../config.js";
import { prisma } from "../../shared/prisma.js";
import { AppError, conflict, notFound } from "../../shared/errors.js";
import { signToken } from "../../shared/middleware/auth.js";
import type { LoginBody, RegisterBody } from "./auth.schema.js";

const RESET_TOKEN_TTL_MS = 30 * 60_000;
const BCRYPT_ROUNDS = 10;

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

export const publicUser = (u: User) => ({
  id: u.id,
  email: u.email,
  name: u.name,
  role: u.role,
  createdAt: u.createdAt,
});

const session = (u: User) => ({ user: publicUser(u), token: signToken({ id: u.id, role: u.role }) });

export async function register(body: RegisterBody) {
  if (await prisma.user.findUnique({ where: { email: body.email } })) {
    throw conflict("Email sudah terdaftar. Silakan masuk.");
  }
  const user = await prisma.user.create({
    data: {
      email: body.email,
      name: body.name || null,
      passwordHash: await bcrypt.hash(body.password, BCRYPT_ROUNDS),
    },
  });
  return session(user);
}

export async function login(body: LoginBody) {
  const user = await prisma.user.findUnique({ where: { email: body.email } });
  if (!user || !(await bcrypt.compare(body.password, user.passwordHash))) {
    throw new AppError(401, "invalid_credentials", "Email atau kata sandi salah.");
  }
  return session(user);
}

export async function getCurrentUser(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw notFound("Akun tidak ditemukan.");
  return { user: publicUser(user) };
}

export async function requestPasswordReset(email: string) {
  const user = await prisma.user.findUnique({ where: { email } });
  if (user) {
    const token = randomBytes(32).toString("hex");
    await prisma.passwordResetToken.create({
      data: { userId: user.id, tokenHash: sha256(token), expiresAt: new Date(Date.now() + RESET_TOKEN_TTL_MS) },
    });
    if (config.env !== "production") console.log(`[reset kata sandi] ${config.frontendUrl}/reset-password?token=${token}`);
  }
  return { message: "Jika email terdaftar, tautan untuk mengatur ulang kata sandi sudah dikirim." };
}

export async function resetPassword(token: string, password: string) {
  const record = await prisma.passwordResetToken.findUnique({ where: { tokenHash: sha256(token) } });
  if (!record || record.usedAt || record.expiresAt < new Date()) {
    throw new AppError(400, "invalid_token", "Tautan reset tidak valid atau sudah kedaluwarsa.");
  }
  await prisma.$transaction([
    prisma.user.update({
      where: { id: record.userId },
      data: { passwordHash: await bcrypt.hash(password, BCRYPT_ROUNDS) },
    }),
    prisma.passwordResetToken.update({ where: { id: record.id }, data: { usedAt: new Date() } }),
  ]);
  return { message: "Kata sandi berhasil diubah. Silakan masuk." };
}

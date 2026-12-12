import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import bcrypt from "bcryptjs";
import type { User } from "../../generated/prisma/client.js";
import { config } from "../../config.js";
import { isMailConfigured, sendOtpEmail } from "../../integrations/mailer.js";
import { prisma } from "../../shared/prisma.js";
import { AppError, conflict, notFound } from "../../shared/errors.js";
import { signToken } from "../../shared/middleware/auth.js";
import type { LoginBody, RegisterBody, UpdateProfileBody } from "./auth.schema.js";

const RESET_TOKEN_TTL_MS = 15 * 60_000;
const OTP_TTL_MINUTES = 10;
const OTP_MAX_ATTEMPTS = 5;
const OTP_COOLDOWN_MS = 60_000;
const OTP_MAX_PER_HOUR = 5;
const BCRYPT_ROUNDS = 10;

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const hashOtp = (userId: string, code: string) =>
  createHmac("sha256", config.jwtSecret).update(`reset-otp:${userId}:${code}`).digest("hex");

export const publicUser = (u: User) => ({
  id: u.id,
  email: u.email,
  name: u.name,
  phone: u.phone,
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
      phone: body.phone ?? null,
      passwordHash: await bcrypt.hash(body.password, BCRYPT_ROUNDS),
    },
  });
  return session(user);
}

export async function login(body: LoginBody) {
  const user = await prisma.user.findUnique({ where: { email: body.email } });
  if (!user?.passwordHash || !(await bcrypt.compare(body.password, user.passwordHash))) {
    throw new AppError(401, "invalid_credentials", "Email atau kata sandi salah.");
  }
  return session(user);
}

export async function getCurrentUser(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw notFound("Akun tidak ditemukan.");
  return { user: publicUser(user) };
}

export async function updateProfile(userId: string, data: UpdateProfileBody) {
  const exists = await prisma.user.findUnique({ where: { id: userId } });
  if (!exists) throw notFound("Akun tidak ditemukan.");
  return { user: publicUser(await prisma.user.update({ where: { id: userId }, data })) };
}

export async function requestPasswordReset(email: string) {
  if (!isMailConfigured() && config.env === "production") {
    throw new AppError(503, "email_unavailable", "Reset kata sandi lewat email sedang tidak tersedia.");
  }
  const user = await prisma.user.findUnique({ where: { email } });
  if (user) {
    const recent = await prisma.passwordResetOtp.findMany({
      where: { userId: user.id, createdAt: { gt: new Date(Date.now() - 60 * 60_000) } },
      orderBy: { createdAt: "desc" },
    });
    const coolingDown = recent[0] && Date.now() - recent[0].createdAt.getTime() < OTP_COOLDOWN_MS;
    if (!coolingDown && recent.length < OTP_MAX_PER_HOUR) {
      const code = randomInt(1_000_000).toString().padStart(6, "0");
      await prisma.passwordResetOtp.create({
        data: {
          userId: user.id,
          codeHash: hashOtp(user.id, code),
          expiresAt: new Date(Date.now() + OTP_TTL_MINUTES * 60_000),
        },
      });
      if (isMailConfigured()) {
        sendOtpEmail(email, code, OTP_TTL_MINUTES).catch((e: unknown) =>
          console.error("[email] OTP gagal dikirim:", e instanceof Error ? e.message : e),
        );
      } else {
        console.log(`[reset kata sandi] OTP untuk ${email}: ${code}`);
      }
    }
  }
  return { message: "Jika email terdaftar, kode OTP sudah dikirim. Periksa juga folder spam." };
}

export async function verifyResetOtp(email: string, code: string) {
  const invalid = () => new AppError(400, "invalid_otp", "Kode OTP salah atau sudah kedaluwarsa.");
  const record = await prisma.passwordResetOtp.findFirst({
    where: { user: { email } },
    orderBy: { createdAt: "desc" },
  });
  if (!record) throw invalid();

  const attempt = await prisma.passwordResetOtp.updateMany({
    where: { id: record.id, usedAt: null, expiresAt: { gt: new Date() }, attempts: { lt: OTP_MAX_ATTEMPTS } },
    data: { attempts: { increment: 1 } },
  });
  if (attempt.count === 0) throw invalid();
  if (!timingSafeEqual(Buffer.from(hashOtp(record.userId, code)), Buffer.from(record.codeHash))) throw invalid();

  const token = randomBytes(32).toString("hex");
  await prisma.$transaction(async (tx) => {
    const used = await tx.passwordResetOtp.updateMany({
      where: { id: record.id, usedAt: null },
      data: { usedAt: new Date() },
    });
    if (used.count === 0) throw invalid();
    await tx.passwordResetToken.create({
      data: { userId: record.userId, tokenHash: sha256(token), expiresAt: new Date(Date.now() + RESET_TOKEN_TTL_MS) },
    });
  });
  return { token, expiresInSeconds: RESET_TOKEN_TTL_MS / 1000 };
}

export async function resetPassword(token: string, password: string) {
  const invalid = () => new AppError(400, "invalid_token", "Sesi reset tidak valid atau sudah kedaluwarsa. Minta kode OTP baru.");
  const record = await prisma.passwordResetToken.findUnique({ where: { tokenHash: sha256(token) } });
  if (!record) throw invalid();
  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  await prisma.$transaction(async (tx) => {
    const used = await tx.passwordResetToken.updateMany({
      where: { id: record.id, usedAt: null, expiresAt: { gt: new Date() } },
      data: { usedAt: new Date() },
    });
    if (used.count === 0) throw invalid();
    await tx.user.update({ where: { id: record.userId }, data: { passwordHash } });
  });
  return { message: "Kata sandi berhasil diubah. Silakan masuk." };
}

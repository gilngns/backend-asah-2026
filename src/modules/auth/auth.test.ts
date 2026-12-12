import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { registerUser, useTestApp } from "../../../tests/helpers.js";

const mail = vi.hoisted(() => ({ configured: true, send: vi.fn(async (_to: string, _code: string) => {}) }));
vi.mock("../../integrations/mailer.js", () => ({
  isMailConfigured: () => mail.configured,
  sendOtpEmail: mail.send,
}));

const ctx = useTestApp();
const email = `auth-${Date.now()}@contoh.id`;

const forgot = (to: string) => request(ctx.app).post("/api/auth/forgot-password").send({ email: to });
const verify = (to: string, otp: string) => request(ctx.app).post("/api/auth/verify-otp").send({ email: to, otp });
const reset = (token: string, password: string) =>
  request(ctx.app).post("/api/auth/reset-password").send({ token, password });
const lastCode = () => mail.send.mock.calls.at(-1)![1];
const wrongCode = (code: string) => (code === "000000" ? "111111" : "000000");

beforeEach(() => {
  mail.send.mockClear();
});

describe("auth", () => {
  it("daftar, masuk, me", async () => {
    const reg = await request(ctx.app).post("/api/auth/register").send({ email, password: "rahasia123" });
    expect(reg.status).toBe(201);
    const dup = await request(ctx.app).post("/api/auth/register").send({ email, password: "rahasia123" });
    expect(dup.status).toBe(409);
    const wrong = await request(ctx.app).post("/api/auth/login").send({ email, password: "salah12345" });
    expect(wrong.status).toBe(401);
    const login = await request(ctx.app).post("/api/auth/login").send({ email: email.toUpperCase(), password: "rahasia123" });
    expect(login.status).toBe(200);
    const me = await request(ctx.app).get("/api/auth/me").set({ Authorization: `Bearer ${login.body.token}` });
    expect(me.body.user.email).toBe(email);
    expect(me.body.user).not.toHaveProperty("passwordHash");
  });

  it("tanpa token -> 401", async () => {
    const r = await request(ctx.app).get("/api/orders");
    expect(r.status).toBe(401);
  });

  it("lupa kata sandi selalu membalas sama", async () => {
    const a = await request(ctx.app).post("/api/auth/forgot-password").send({ email });
    const b = await request(ctx.app).post("/api/auth/forgot-password").send({ email: "tidak-ada@contoh.id" });
    expect(a.body).toEqual(b.body);
    expect(mail.send).toHaveBeenCalledTimes(1);
  });

  it("OTP: verifikasi, ganti kata sandi, kode dan token sekali pakai", async () => {
    const user = await registerUser(ctx.app, "otp");
    await forgot(user.email);
    expect(mail.send.mock.calls[0]![0]).toBe(user.email);
    const code = lastCode();
    expect(code).toMatch(/^\d{6}$/);
    expect((await verify(user.email, "12")).status).toBe(422);
    expect((await verify(user.email, wrongCode(code))).body.error.code).toBe("invalid_otp");

    const ok = await verify(user.email, code);
    expect(ok.status).toBe(200);
    expect((await verify(user.email, code)).status).toBe(400);

    expect((await reset(ok.body.token, "katasandibaru")).status).toBe(200);
    expect((await reset(ok.body.token, "katasandilain")).body.error.code).toBe("invalid_token");
    const login = (password: string) => request(ctx.app).post("/api/auth/login").send({ email: user.email, password });
    expect((await login("rahasia123")).status).toBe(401);
    expect((await login("katasandibaru")).status).toBe(200);
  });

  it("OTP: hangus setelah 5 kali salah, kedaluwarsa, dan jeda kirim ulang", async () => {
    const { prisma } = await import("../../shared/prisma.js");
    const user = await registerUser(ctx.app, "otp-batas");
    const age = (ms: number) =>
      prisma.passwordResetOtp.updateMany({
        where: { user: { email: user.email } },
        data: { createdAt: new Date(Date.now() - ms) },
      });

    await forgot(user.email);
    await forgot(user.email);
    expect(mail.send).toHaveBeenCalledTimes(1);
    const code = lastCode();
    for (let i = 0; i < 5; i++) expect((await verify(user.email, wrongCode(code))).status).toBe(400);
    expect((await verify(user.email, code)).status).toBe(400);

    await age(61_000);
    await forgot(user.email);
    expect(mail.send).toHaveBeenCalledTimes(2);
    await prisma.passwordResetOtp.updateMany({
      where: { user: { email: user.email } },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    expect((await verify(user.email, lastCode())).status).toBe(400);

    for (let i = 0; i < 5; i++) {
      await age(61_000);
      await forgot(user.email);
    }
    expect(mail.send).toHaveBeenCalledTimes(5);
  });
});

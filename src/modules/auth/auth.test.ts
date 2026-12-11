import request from "supertest";
import { describe, expect, it } from "vitest";
import { useTestApp } from "../../../tests/helpers.js";

const ctx = useTestApp();
const email = `auth-${Date.now()}@contoh.id`;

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
  });
});

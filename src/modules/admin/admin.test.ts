import request from "supertest";
import { beforeAll, describe, expect, it } from "vitest";
import { registerUser, useTestApp, validPrescription } from "../../../tests/helpers.js";

const ctx = useTestApp();
const FRAME = "kudus-titanium-light";
let admin: Record<string, string> = {};
let buyer: { email: string; auth: Record<string, string> };
const tag = Date.now().toString().slice(-8);
const phoneA = `0812${tag}`;

const get = (path: string) => request(ctx.app).get(`/api/admin${path}`).set(admin);
const post = (path: string, body: object) => request(ctx.app).post(`/api/admin${path}`).set(admin).send(body);
const stage = (id: string, body: object) => request(ctx.app).patch(`/api/admin/orders/${id}/stage`).set(admin).send(body);
const lab = (id: string, body: object) => request(ctx.app).patch(`/api/admin/orders/${id}/lab`).set(admin).send(body);
const stock = async () => {
  const { prisma } = await import("../../shared/prisma.js");
  return (await prisma.frame.findUniqueOrThrow({ where: { id: FRAME } })).stock;
};
const storeOrder = (extra: object = {}) =>
  post("/orders", {
    type: "FRAME_LENS",
    frameId: FRAME,
    lensId: "blue_light",
    customer: { name: `Rina ${tag}`, phone: phoneA },
    prescription: validPrescription,
    pd: { right: 31, left: 31 },
    doctor: "dr. Sari",
    note: "Hati-hati frame tipis",
    ...extra,
  });

beforeAll(async () => {
  const { prisma } = await import("../../shared/prisma.js");
  const { signToken } = await import("../../shared/middleware/auth.js");
  await prisma.frame.update({ where: { id: FRAME }, data: { stock: 20 } });
  const user = await prisma.user.create({ data: { email: `admin-${tag}@contoh.id`, role: "ADMIN" } });
  admin = { Authorization: `Bearer ${signToken({ id: user.id, role: "ADMIN" })}` };
  buyer = await registerUser(ctx.app, "pembeli");
});

describe("admin", () => {
  it("hanya untuk admin", async () => {
    for (const path of ["/summary", "/orders", "/customers"]) {
      expect((await request(ctx.app).get(`/api/admin${path}`)).status).toBe(401);
      expect((await request(ctx.app).get(`/api/admin${path}`).set(buyer.auth)).status).toBe(403);
    }
  });

  it("pesanan toko: dicatat, direvisi, disetujui, dikerjakan lab, diambil", async () => {
    const before = await stock();
    const r = await storeOrder();
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({
      stage: "perlu-dicek",
      customer: { name: `Rina ${tag}`, phone: phoneA, email: null },
      doctor: "dr. Sari",
      adminNote: "Hati-hati frame tipis",
      lab: { table: 1, step: 0, qc: [false, false, false, false] },
    });
    expect(r.body.price.shipping).toBe(0);
    expect(await stock()).toBe(before - 1);
    const id = r.body.id;

    expect((await stage(id, { stage: "selesai" })).body.error.code).toBe("invalid_stage");
    expect((await stage(id, { stage: "revisi" })).status).toBe(422);
    const revision = await stage(id, { stage: "revisi", note: "Foto buram" });
    expect(revision.body).toMatchObject({ stage: "revisi", revisionNote: "Foto buram", adminNote: "Hati-hati frame tipis" });

    const bad = await stage(id, { stage: "sedang-dibuat", pd: { total: 90 } });
    expect(bad.body.error.code).toBe("invalid_prescription");
    expect((await lab(id, { step: 1 })).body.error.code).toBe("not_in_lab");

    const prescription = { ...validPrescription, od: { sph: "-1.25", cyl: "", axis: "", add: "" } };
    const approved = await stage(id, { stage: "sedang-dibuat", prescription, pd: { total: 63 } });
    expect(approved.body).toMatchObject({ stage: "sedang-dibuat", status: "PROCESSING", revisionNote: null });
    expect(approved.body.prescription.od.sph).toBe(-1.25);
    expect(approved.body.pd).toEqual({ right: null, left: null, total: 63 });
    expect((await stage(id, { stage: "sedang-dibuat", pd: { total: 64 } })).body.error.code).toBe("prescription_locked");

    const progress = await lab(id, { table: 2, step: 4, qc: [true, true, true, true] });
    expect(progress.body.lab).toEqual({ table: 2, step: 4, qc: [true, true, true, true] });
    expect((await lab(id, { step: 5 })).status).toBe(422);

    const ready = await stage(id, { stage: "siap" });
    expect(ready.body).toMatchObject({ stage: "siap", status: "PROCESSING" });
    expect(ready.body.readyAt).not.toBeNull();
    expect((await stage(id, { stage: "selesai" })).body).toMatchObject({ stage: "selesai", status: "COMPLETED" });
    expect(await stock()).toBe(before - 1);
  });

  it("pembatalan oleh admin mengembalikan stok satu kali", async () => {
    const before = await stock();
    const r = await storeOrder();
    expect(await stock()).toBe(before - 1);
    expect((await stage(r.body.id, { stage: "dibatalkan" })).body.stage).toBe("dibatalkan");
    expect((await stage(r.body.id, { stage: "perlu-dicek" })).status).toBe(409);
    expect((await stage(r.body.id, { stage: "dibatalkan" })).status).toBe(200);
    expect(await stock()).toBe(before);
  });

  it("lensa saja tanpa ukuran frame boleh di toko; data pembeli wajib", async () => {
    const ok = await storeOrder({ type: "LENS_ONLY", frameId: undefined });
    expect(ok.status).toBe(201);
    expect(ok.body.frame).toBeNull();
    expect((await storeOrder({ customer: undefined })).status).toBe(400);
    expect((await storeOrder({ customer: { name: "A", phone: "123" } })).status).toBe(422);
  });

  it("frame saja di toko langsung siap, tidak masuk lab, bisa dibatalkan", async () => {
    const before = await stock();
    const customer = { name: `Tono ${tag}`, phone: `0815${tag}` };
    const r = await post("/orders", { type: "FRAME_ONLY", frameId: FRAME, customer });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ stage: "siap", lens: null, nextStages: ["dikirim", "selesai", "dibatalkan"] });
    expect((await stage(r.body.id, { stage: "sedang-dibuat" })).body.error.code).toBe("invalid_stage");
    expect(await stock()).toBe(before - 1);
    expect((await get(`/orders?q=${customer.phone}&type=FRAME_ONLY`)).body.items).toHaveLength(1);
    expect((await stage(r.body.id, { stage: "dibatalkan" })).body.stage).toBe("dibatalkan");
    expect(await stock()).toBe(before);
  });

  it("cari dan saring pesanan", async () => {
    const byName = await get(`/orders?q=${encodeURIComponent(`rina ${tag}`)}`);
    expect(byName.body.pagination.total).toBe(3);
    expect((await get(`/orders?q=${phoneA}&stage=selesai`)).body.items).toHaveLength(1);
    expect((await get(`/orders?q=${phoneA}&type=LENS_ONLY`)).body.items).toHaveLength(1);
    expect((await get(`/orders?q=${phoneA}&to=2020-01-01`)).body.items).toHaveLength(0);
    expect(byName.body.counts["perlu-dicek"]).toBeGreaterThan(0);
    expect((await get("/orders?stage=ngawur")).status).toBe(422);
  });

  it("pelanggan: pesanan toko menyatu, akun online tidak tertukar", async () => {
    const list = await get(`/customers?q=${phoneA}`);
    expect(list.body.items).toHaveLength(1);
    expect(list.body.items[0]).toMatchObject({ hasAccount: false, orderCount: 2 });
    expect((await post("/customers", { name: "Lain", phone: `+62 812-${tag}` })).status).toBe(409);

    const phoneB = `0813${tag}`;
    const me = await request(ctx.app)
      .patch("/api/auth/me")
      .set(buyer.auth)
      .send({ name: `Dimas ${tag}`, phone: `+62 813 ${tag}`, role: "ADMIN" });
    expect(me.body.user).toMatchObject({ phone: phoneB, role: "CUSTOMER" });
    await storeOrder({ customer: { name: `Dimas ${tag}`, phone: phoneB } });
    expect((await request(ctx.app).get("/api/orders").set(buyer.auth)).body.items).toHaveLength(0);

    const linked = await storeOrder({ customer: undefined, customerId: me.body.user.id });
    expect(linked.status).toBe(201);
    expect((await request(ctx.app).get("/api/orders").set(buyer.auth)).body.items).toHaveLength(1);
  });

  it("ringkasan beranda: hanya pesanan terbayar yang dihitung", async () => {
    const a = (await get("/summary?chart=7d")).body;
    const unpaid = await request(ctx.app).post("/api/orders").set(buyer.auth).send({
      type: "LENS_ONLY",
      lensId: "blue_light",
      prescription: validPrescription,
      pd: { total: 62 },
      frameWidth: 52,
      consent: true,
    });
    const between = (await get("/summary")).body;
    expect(between.period.orders).toBe(a.period.orders);
    await request(ctx.app).post(`/api/orders/${unpaid.body.id}/pay`).set(buyer.auth);
    const b = (await get("/summary")).body;
    expect(b.period.orders).toBe(a.period.orders + 1);
    expect(b.period.revenue).toBe(a.period.revenue + unpaid.body.price.total);
    expect(b.tasks["sedang-dibuat"]).toBe(a.tasks["sedang-dibuat"] + 1);
    expect(b.chart).toHaveLength(7);
    expect(b.chart[6].lensOnly).toBe(a.chart[6].lensOnly + 1);
    expect(b.chart[6].revenue).toBe(a.chart[6].revenue + unpaid.body.price.total);
    expect((await get("/summary?chart=30d")).body.chart).toHaveLength(30);
    expect((await get("/summary?chart=12m")).body.chart).toHaveLength(12);
    expect((await get("/summary?chart=all")).body.chart.length).toBeGreaterThan(0);
  });
});

import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { image, PNG, registerUser, useTestApp } from "../../../tests/helpers.js";

const ctx = useTestApp();
const tag = Date.now().toString().slice(-8);
let admin: Record<string, string> = {};
let buyer: Record<string, string> = {};

const body = {
  name: `Merapi Uji ${tag}`,
  description: "Frame untuk pengujian",
  category: "Kacamata Baca",
  material: "Titanium Murni",
  faceShapes: ["Oval"],
  size: "52-18-145",
  price: 250000,
  image: "https://contoh.id/frame.png",
  style: "round",
};
const call = (method: "get" | "post" | "patch" | "delete", path: string, data?: object) =>
  request(ctx.app)[method](`/api/admin${path}`).set(admin).send(data);

beforeAll(async () => {
  const { prisma } = await import("../../shared/prisma.js");
  const { signToken } = await import("../../shared/middleware/auth.js");
  const user = await prisma.user.create({ data: { email: `admin-katalog-${tag}@contoh.id`, role: "ADMIN" } });
  admin = { Authorization: `Bearer ${signToken({ id: user.id, role: "ADMIN" })}` };
  buyer = (await registerUser(ctx.app, "katalog")).auth;
});

afterAll(async () => {
  const { prisma } = await import("../../shared/prisma.js");
  const own = { frameId: { startsWith: `merapi-uji-${tag}` } };
  await prisma.order.deleteMany({ where: own });
  await prisma.frame.deleteMany({ where: { id: own.frameId } });
});

describe("admin katalog", () => {
  it("hanya untuk admin", async () => {
    expect((await request(ctx.app).get("/api/admin/frames")).status).toBe(401);
    expect((await request(ctx.app).post("/api/admin/frames").set(buyer).send(body)).status).toBe(403);
    expect((await request(ctx.app).delete("/api/admin/frames/arjuna-classic-black").set(buyer)).status).toBe(403);
    expect((await request(ctx.app).post("/api/admin/images").set(buyer).attach("image", PNG, image())).status).toBe(403);
  });

  it("unggah foto, lalu bisa dibuka dari domain lain", async () => {
    const r = await request(ctx.app).post("/api/admin/images").set(admin).attach("image", PNG, image());
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ mimeType: "image/png", size: PNG.length });
    const shown = await request(ctx.app).get(new URL(r.body.url).pathname);
    expect(shown.status).toBe(200);
    expect(shown.headers["content-type"]).toBe("image/png");
    expect(shown.headers["cross-origin-resource-policy"]).toBe("cross-origin");
    expect(Buffer.compare(shown.body, PNG)).toBe(0);

    const fake = await request(ctx.app).post("/api/admin/images").set(admin).attach("image", Buffer.from("<svg/>"), image());
    expect(fake.status).toBe(415);
    expect((await request(ctx.app).post("/api/admin/images").set(admin)).status).toBe(400);
    expect((await request(ctx.app).get("/api/images/tidak-ada")).status).toBe(404);
  });

  it("buat aset try-on dari foto tampak depan, lalu pasang dan lepas di frame", async () => {
    const generate = (name: string) =>
      request(ctx.app).post("/api/admin/images/try-on").set(admin).attach("image", PNG, image(name));
    expect((await request(ctx.app).post("/api/admin/images/try-on").set(buyer).attach("image", PNG, image())).status).toBe(403);

    const asset = await generate("depan.png");
    expect(asset.status).toBe(201);
    expect(asset.body.mimeType).toBe("image/png");
    const shown = await request(ctx.app).get(new URL(asset.body.url).pathname).set("Origin", "https://lain.id");
    expect(shown.headers["access-control-allow-origin"]).toBe("*");

    const rejected = await generate("samping.png");
    expect(rejected.status).toBe(400);
    expect(rejected.body.error.details.reason).toBe("not_front_view");

    const id = `merapi-uji-${tag}-vto`;
    expect((await call("post", "/frames", { ...body, id, tryOnAsset: asset.body.url })).body.tryOnAsset).toBe(asset.body.url);
    expect((await request(ctx.app).get(`/api/frames/${id}`)).body.tryOnAsset).toBe(asset.body.url);
    expect((await call("patch", `/frames/${id}`, { price: 1 })).body.tryOnAsset).toBe(asset.body.url);
    expect((await call("patch", `/frames/${id}`, { tryOnAsset: null })).body.tryOnAsset).toBeUndefined();

    ctx.ai.mode = "down";
    expect((await generate("depan.png")).status).toBe(503);
    ctx.ai.mode = "ok";
    await call("delete", `/frames/${id}`);
  }, 20_000);

  it("tambah, ubah sebagian, sembunyikan, hapus", async () => {
    const created = await call("post", "/frames", body);
    expect(created.status).toBe(201);
    const id = `merapi-uji-${tag}`;
    expect(created.body).toMatchObject({ id, stock: 10, isActive: true, inStock: true, gallery: [] });
    expect((await call("post", "/frames", body)).body.id).toBe(`${id}-2`);
    expect((await call("post", "/frames", { ...body, id })).status).toBe(409);

    await call("patch", `/frames/${id}`, { stock: 2, isActive: false, color: "Emas" });
    const priced = await call("patch", `/frames/${id}`, { price: 300000 });
    expect(priced.body).toMatchObject({ price: 300000, stock: 2, isActive: false, faceShapes: ["Oval"], color: "Emas" });
    expect((await request(ctx.app).get(`/api/frames/${id}`)).status).toBe(404);
    expect((await call("get", `/frames/${id}`)).status).toBe(200);

    const cleared = await call("patch", `/frames/${id}`, { color: "", isActive: true });
    expect(cleared.body.color).toBeUndefined();
    const low = await call("get", `/frames?q=${tag}&status=low_stock`);
    expect(low.body.items.map((f: { id: string }) => f.id)).toEqual([id]);
    expect(low.body.counts).toEqual({ all: 2, active: 2, inactive: 0, low_stock: 1, out_of_stock: 0 });

    expect((await call("delete", `/frames/${id}-2`)).body.result).toBe("deleted");
    expect((await call("get", `/frames/${id}-2`)).status).toBe(404);
    expect((await call("delete", `/frames/${id}-2`)).status).toBe(404);
  });

  it("frame yang pernah dipesan disembunyikan, riwayat pesanan tetap utuh", async () => {
    const id = `merapi-uji-${tag}`;
    const order = await request(ctx.app).post("/api/orders").set(buyer).send({ type: "FRAME_ONLY", frameId: id });
    expect(order.status).toBe(201);
    expect((await call("delete", `/frames/${id}`)).body.result).toBe("archived");
    expect((await request(ctx.app).get(`/api/frames/${id}`)).status).toBe(404);
    expect((await request(ctx.app).get(`/api/orders/${order.body.id}`).set(buyer)).body.frame.id).toBe(id);
    expect((await call("patch", `/frames/${id}`, { isActive: true })).body.isActive).toBe(true);
    expect((await request(ctx.app).get(`/api/frames/${id}`)).status).toBe(200);
  });

  it("data tidak valid ditolak per kolom, pilihan form tersedia", async () => {
    const bad = await call("post", "/frames", { ...body, size: "besar", style: "aneh", price: -1, image: "javascript:alert(1)" });
    expect(bad.status).toBe(422);
    expect(bad.body.error.details.fields.map((f: { field: string }) => f.field).sort()).toEqual(["image", "price", "size", "style"]);
    const options = await call("get", "/frames/options");
    expect(options.body.faceShapes).toContain("Oval");
    expect(options.body.styles).toContainEqual({ value: "round", label: "Bulat" });
    expect(options.body.categories).toContain("Kacamata Baca");
  });
});

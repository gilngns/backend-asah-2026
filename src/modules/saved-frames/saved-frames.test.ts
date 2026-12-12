import request from "supertest";
import { beforeAll, describe, expect, it } from "vitest";
import { registerUser, useTestApp, validPrescription } from "../../../tests/helpers.js";

const ctx = useTestApp();
const A = "samudra-round-gold";
const B = "arjuna-classic-black";
let auth: Record<string, string> = {};
const ids = (r: request.Response) => r.body.items.map((f: { id: string }) => f.id);

beforeAll(async () => {
  auth = (await registerUser(ctx.app, "simpan")).auth;
});

describe.each(["/api/cart", "/api/favorites"])("%s", (path) => {
  it("wajib masuk", async () => {
    expect((await request(ctx.app).get(path)).status).toBe(401);
  });

  it("tambah, tidak dobel, gabung dari browser, hapus, kosongkan", async () => {
    const add = await request(ctx.app).post(path).set(auth).send({ frameId: A });
    expect(add.status).toBe(201);
    expect(add.body).toMatchObject({ added: true, count: 1 });
    expect(add.body.items[0]).toMatchObject({ id: A, inStock: true });
    expect(add.body.totalPrice).toBe(add.body.items[0].price);

    const again = await request(ctx.app).post(path).set(auth).send({ frameId: A });
    expect(again.status).toBe(200);
    expect(again.body).toMatchObject({ added: false, count: 1 });

    expect((await request(ctx.app).post(path).set(auth).send({ frameId: "tidak-ada" })).status).toBe(404);
    expect((await request(ctx.app).post(path).set(auth).send({})).status).toBe(422);

    const sync = await request(ctx.app).post(`${path}/sync`).set(auth).send({ frameIds: [A, B, B, "tidak-ada"] });
    expect(ids(sync)).toEqual([A, B]);

    const other = (await registerUser(ctx.app, "simpan-lain")).auth;
    expect((await request(ctx.app).get(path).set(other)).body).toEqual({ items: [], count: 0, totalPrice: 0 });

    expect(ids(await request(ctx.app).delete(`${path}/${A}`).set(auth))).toEqual([B]);
    expect((await request(ctx.app).delete(path).set(auth)).body.count).toBe(0);
  });
});

it("frame yang dibayar keluar dari keranjang, favorit tetap", async () => {
  for (const path of ["/api/cart", "/api/favorites"]) {
    await request(ctx.app).post(path).set(auth).send({ frameId: A });
  }
  const order = await request(ctx.app)
    .post("/api/orders")
    .set(auth)
    .send({ type: "FRAME_LENS", frameId: A, lensId: "blue_light", prescription: validPrescription, pd: { total: 62 }, consent: true });
  expect(order.status).toBe(201);
  expect((await request(ctx.app).get("/api/cart").set(auth)).body.count).toBe(1);
  expect((await request(ctx.app).post(`/api/orders/${order.body.id}/pay`).set(auth)).status).toBe(200);
  expect((await request(ctx.app).get("/api/cart").set(auth)).body.count).toBe(0);
  expect((await request(ctx.app).get("/api/favorites").set(auth)).body.count).toBe(1);
});

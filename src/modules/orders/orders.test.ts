import request from "supertest";
import { beforeAll, describe, expect, it } from "vitest";
import { registerUser, useTestApp, validPrescription } from "../../../tests/helpers.js";
import { prisma } from "../../shared/prisma.js";

const ctx = useTestApp();
let auth: Record<string, string> = {};

beforeAll(async () => {
  auth = (await registerUser(ctx.app, "orders")).auth;
});

describe("orders", () => {
  it("lensa saja: harga dari server, diameter dihitung", async () => {
    const r = await request(ctx.app)
      .post("/api/orders")
      .set(auth)
      .send({
        type: "LENS_ONLY",
        lensId: "blue_light",
        prescription: validPrescription,
        pd: { right: 31, left: 31 },
        frameWidth: 52,
        bridgeWidth: 18,
        frameHeight: 38,
        frameType: "full_rim",
        consent: true,
        total: 1,
      });
    expect(r.status).toBe(201);
    expect(r.body.price).toEqual({ frame: 0, lens: 180000, shipping: 20000, total: 200000 });
    expect(r.body.frameSize.lensDiameter).toBe(70);
    expect(r.body.pd.total).toBe(62);
    expect(r.body.prescription.os.sph).toBe(-0.75);

    const detail = await request(ctx.app).get(`/api/orders/${r.body.code}`).set(auth);
    expect(detail.status).toBe(200);
    const cancel = await request(ctx.app).post(`/api/orders/${r.body.id}/cancel`).set(auth);
    expect(cancel.body.status).toBe("CANCELLED");
  });

  it("resep tidak valid ditolak dengan pesan per kolom", async () => {
    const r = await request(ctx.app)
      .post("/api/orders")
      .set(auth)
      .send({
        type: "LENS_ONLY",
        lensId: "single_vision",
        prescription: { od: { sph: "-1.10", cyl: "-0.5", axis: "" }, os: { sph: "", cyl: "" } },
        pd: { total: 90 },
        frameWidth: 50,
        consent: true,
      });
    expect(r.status).toBe(422);
    const fields = r.body.error.details.fields.map((f: { field: string }) => f.field);
    expect(fields).toEqual(
      expect.arrayContaining(["prescription.od.sph", "prescription.od.axis", "prescription.os.sph", "pd.total"]),
    );
  });

  it("frame + lensa: stok berkurang saat dibayar; resep OCR dengan peringatan masuk tinjauan", async () => {
    const before = (await request(ctx.app).get("/api/frames/samudra-round-gold")).body;
    const stock = async () => (await prisma.frame.findUniqueOrThrow({ where: { id: "samudra-round-gold" } })).stock;
    const initial = await stock();
    const r = await request(ctx.app)
      .post("/api/orders")
      .set(auth)
      .send({
        type: "FRAME_LENS",
        frameId: "samudra-round-gold",
        lensId: "photochromic",
        prescription: validPrescription,
        prescriptionSource: "OCR",
        prescriptionWarnings: ["right.axis_missing"],
        pd: { total: 63 },
        consent: true,
      });
    expect(r.status).toBe(201);
    expect(r.body.status).toBe("PENDING_PAYMENT");
    expect(r.body.paidAt).toBeNull();
    expect(r.body.price.total).toBe(before.price + 250000 + 20000);
    expect(r.body.frameSize.width).toBe(49);
    expect(await stock()).toBe(initial);

    const payment = await request(ctx.app).get(`/api/orders/${r.body.code}/payment`).set(auth);
    expect(payment.status).toBe(200);
    expect(payment.body).toMatchObject({ method: "QRIS", simulated: true, amount: r.body.price.total, status: "UNPAID" });
    expect(payment.body.qrString).toContain(r.body.code);

    const paid = await request(ctx.app).post(`/api/orders/${r.body.id}/pay`).set(auth);
    expect(paid.status).toBe(200);
    expect(paid.body.status).toBe("PRESCRIPTION_REVIEW");
    expect(paid.body.paidAt).not.toBeNull();
    expect(await stock()).toBe(initial - 1);

    const again = await request(ctx.app).post(`/api/orders/${r.body.id}/pay`).set(auth);
    expect(again.status).toBe(409);
    expect(await stock()).toBe(initial - 1);

    const list = await request(ctx.app).get("/api/orders").set(auth);
    expect(list.body.items.length).toBe(2);
    await request(ctx.app).post(`/api/orders/${r.body.id}/cancel`).set(auth);
    expect(await stock()).toBe(initial);
  });

  it("resep manual setelah dibayar langsung diproses; pesanan batal tidak bisa dibayar", async () => {
    const body = {
      type: "LENS_ONLY",
      lensId: "blue_light",
      prescription: validPrescription,
      pd: { total: 62 },
      frameWidth: 52,
      consent: true,
    };
    const a = await request(ctx.app).post("/api/orders").set(auth).send(body);
    const paid = await request(ctx.app).post(`/api/orders/${a.body.code}/pay`).set(auth);
    expect(paid.body.status).toBe("PROCESSING");
    expect((await request(ctx.app).get(`/api/orders/${a.body.id}/payment`).set(auth)).body.status).toBe("PAID");

    const b = await request(ctx.app).post("/api/orders").set(auth).send(body);
    await request(ctx.app).post(`/api/orders/${b.body.id}/cancel`).set(auth);
    const late = await request(ctx.app).post(`/api/orders/${b.body.id}/pay`).set(auth);
    expect(late.status).toBe(409);
    expect(late.body.error.code).toBe("cannot_pay");

    const other = (await registerUser(ctx.app, "orders-lain")).auth;
    expect((await request(ctx.app).post(`/api/orders/${a.body.id}/pay`).set(other)).status).toBe(404);
  });

  it("tanpa persetujuan ditolak", async () => {
    const r = await request(ctx.app)
      .post("/api/orders")
      .set(auth)
      .send({ type: "LENS_ONLY", lensId: "blue_light", prescription: validPrescription, pd: { total: 62 }, frameWidth: 52 });
    expect(r.status).toBe(422);
  });

  it("frame saja: tanpa lensa dan resep, siap setelah dibayar", async () => {
    const frameId = "arjuna-classic-black";
    const find = () => prisma.frame.findUniqueOrThrow({ where: { id: frameId } });
    const before = await find();
    const post = (body: object) => request(ctx.app).post("/api/orders").set(auth).send(body);

    const r = await post({ type: "FRAME_ONLY", frameId });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({
      type: "FRAME_ONLY",
      status: "PENDING_PAYMENT",
      frame: { id: frameId },
      lens: null,
      prescription: null,
      pd: { right: null, left: null, total: null },
      price: { frame: before.price, lens: 0, shipping: 20000, total: before.price + 20000 },
    });
    const paid = await request(ctx.app).post(`/api/orders/${r.body.id}/pay`).set(auth);
    expect(paid.body.status).toBe("PROCESSING");
    expect((await find()).stock).toBe(before.stock - 1);
    expect((await request(ctx.app).get("/api/orders").set(auth)).status).toBe(200);

    expect((await post({ type: "FRAME_ONLY" })).body.error.details.fields[0].field).toBe("frameId");
    const incomplete = await post({ type: "FRAME_LENS", frameId });
    expect(incomplete.status).toBe(422);
    expect(incomplete.body.error.details.fields.map((f: { field: string }) => f.field)).toEqual(
      expect.arrayContaining(["lensId", "prescription", "pd", "consent"]),
    );
  });
});

import request from "supertest";
import { beforeAll, describe, expect, it } from "vitest";
import { registerUser, useTestApp, validPrescription } from "../../../tests/helpers.js";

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

  it("frame + lensa mengurangi stok; resep OCR dengan peringatan masuk tinjauan", async () => {
    const before = (await request(ctx.app).get("/api/frames/samudra-round-gold")).body;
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
    expect(r.body.status).toBe("PRESCRIPTION_REVIEW");
    expect(r.body.price.total).toBe(before.price + 250000 + 20000);
    expect(r.body.frameSize.width).toBe(49);
    const list = await request(ctx.app).get("/api/orders").set(auth);
    expect(list.body.items.length).toBe(2);
    await request(ctx.app).post(`/api/orders/${r.body.id}/cancel`).set(auth);
  });

  it("tanpa persetujuan ditolak", async () => {
    const r = await request(ctx.app)
      .post("/api/orders")
      .set(auth)
      .send({ type: "LENS_ONLY", lensId: "blue_light", prescription: validPrescription, pd: { total: 62 }, frameWidth: 52 });
    expect(r.status).toBe(422);
  });
});

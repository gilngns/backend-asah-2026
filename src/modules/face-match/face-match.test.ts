import request from "supertest";
import { describe, expect, it } from "vitest";
import { PNG, image, useTestApp } from "../../../tests/helpers.js";

const ctx = useTestApp();

describe("face match", () => {
  it("memakai katalog toko, bukan katalog contoh AI", async () => {
    const r = await request(ctx.app).post("/api/face-match").attach("image", PNG, image());
    expect(r.status).toBe(200);
    expect(r.body.faceShape.prediction.label).toBe("Bulat");
    const styles = r.body.frames.map((f: { style: string }) => f.style);
    expect(styles).not.toContain("round");
    expect(r.body.frames[0].style).toBe("wayfarer");
    expect(r.body.frames.some((f: { id: string }) => f.id === "FR-002")).toBe(false);
  });

  it("rekomendasi dari bentuk pilihan pembeli (label Indonesia)", async () => {
    const r = await request(ctx.app).post("/api/face-match/recommend").send({ shape: "persegi" });
    expect(r.status).toBe(200);
    expect(r.body.shape).toEqual({ shape: "Square", label: "Persegi" });
    expect((ctx.ai.lastRecommendBody as { max_products: number }).max_products).toBe(0);
    const bad = await request(ctx.app).post("/api/face-match/recommend").send({ shape: "segitiga" });
    expect(bad.status).toBe(422);
  });

  it("validasi unggahan", async () => {
    const none = await request(ctx.app).post("/api/face-match");
    expect(none.status).toBe(400);
    const gif = await request(ctx.app).post("/api/face-match").attach("image", PNG, image("a.gif", "image/gif"));
    expect(gif.status).toBe(415);
  });
});

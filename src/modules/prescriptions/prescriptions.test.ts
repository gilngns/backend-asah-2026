import request from "supertest";
import { describe, expect, it } from "vitest";
import { PNG, image, useTestApp } from "../../../tests/helpers.js";

const ctx = useTestApp();

describe("prescriptions", () => {
  it("OCR resep dipetakan ke format form frontend", async () => {
    const r = await request(ctx.app).post("/api/prescriptions/ocr").attach("image", PNG, image());
    expect(r.status).toBe(200);
    expect(r.body.form.od).toEqual({ sph: "-4.50", cyl: "-0.75", axis: "", add: "" });
    expect(r.body.form.os.sph).toBe("+3.25");
    expect(r.body.warnings[0].field).toBe("od.axis");
    expect(r.body.needsReview).toBe(true);
  });

  it("layanan AI mati -> 503 yang rapi", async () => {
    ctx.ai.mode = "down";
    const r = await request(ctx.app).post("/api/prescriptions/ocr").attach("image", PNG, image());
    ctx.ai.mode = "ok";
    expect(r.status).toBe(503);
    expect(r.body.error.code).toBe("ai_unavailable");
  });
});

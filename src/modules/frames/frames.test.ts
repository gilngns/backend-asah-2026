import request from "supertest";
import { describe, expect, it } from "vitest";
import { useTestApp } from "../../../tests/helpers.js";

const ctx = useTestApp();

describe("frames", () => {
  it("daftar frame + filter", async () => {
    const all = await request(ctx.app).get("/api/frames");
    expect(all.status).toBe(200);
    expect(all.body.items.length).toBeGreaterThan(0);
    const f = all.body.items[0];
    for (const k of ["id", "name", "category", "material", "faceShapes", "size", "price", "image"]) expect(f).toHaveProperty(k);

    const bulat = await request(ctx.app).get("/api/frames?faceShape=Bulat&sort=price_asc");
    expect(bulat.body.items.every((x: { faceShapes: string[] }) => x.faceShapes.includes("Bulat"))).toBe(true);

    const filters = await request(ctx.app).get("/api/frames/filters");
    expect(filters.body.categories.length).toBeGreaterThan(0);
  });

  it("detail frame + 404", async () => {
    const d = await request(ctx.app).get("/api/frames/arjuna-classic-black");
    expect(d.status).toBe(200);
    expect(Array.isArray(d.body.similar)).toBe(true);
    const missing = await request(ctx.app).get("/api/frames/tidak-ada");
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe("not_found");
  });
});

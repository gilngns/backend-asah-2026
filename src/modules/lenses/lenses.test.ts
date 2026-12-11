import request from "supertest";
import { describe, expect, it } from "vitest";
import { useTestApp } from "../../../tests/helpers.js";

const ctx = useTestApp();

describe("lenses", () => {
  it("daftar lensa urut", async () => {
    const r = await request(ctx.app).get("/api/lenses");
    expect(r.body.items.map((l: { id: string }) => l.id)).toEqual(["single_vision", "blue_light", "photochromic"]);
  });
});

import request from "supertest";
import { describe, expect, it } from "vitest";
import { registerUser, useTestApp } from "../../../tests/helpers.js";

const ctx = useTestApp();

describe("reviews", () => {
  it("kirim + ringkasan", async () => {
    const { auth } = await registerUser(ctx.app, "reviews");
    const post = await request(ctx.app)
      .post("/api/reviews")
      .set(auth)
      .send({ frameId: "arjuna-classic-black", rating: 4, quote: "Frame nyaman dan ringan dipakai." });
    expect(post.status).toBe(201);
    expect(post.body.product).toBe("Arjuna Classic Black");
    const list = await request(ctx.app).get("/api/reviews?frameId=arjuna-classic-black");
    expect(list.body.summary.count).toBeGreaterThan(0);
    expect(list.body.summary.distribution).toHaveLength(5);
  });
});

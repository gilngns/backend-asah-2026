import request from "supertest";
import { describe, expect, it } from "vitest";
import { useTestApp } from "../../../tests/helpers.js";

const ctx = useTestApp();
const ask = (body: object) => request(ctx.app).post("/api/chat").send(body);

describe("chat toko", () => {
  it("mengirim katalog, lensa, dan ongkir asli ke layanan AI", async () => {
    const r = await ask({ question: " Arjuna masih ada? ", productId: "samudra-round-gold" });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ answer: "Arjuna tersedia, Kak.", mode: "groq" });
    expect(r.body.sources).toEqual([
      { id: "product:arjuna-classic-black", title: "Arjuna Classic Black", kind: "product" },
      { id: "guide:pengiriman", title: "Pengiriman", kind: "guide" },
    ]);
    expect(r.body.products).toHaveLength(1);
    expect(r.body.products[0]).toMatchObject({ id: "arjuna-classic-black", name: "Arjuna Classic Black" });

    const sent = ctx.ai.lastChatBody as {
      question: string;
      product_id: string;
      shipping_cost: number;
      products: { id: string; price: number; in_stock: boolean }[];
      lenses: { id: string; starting_price: number }[];
    };
    expect(sent).toMatchObject({ question: "Arjuna masih ada?", product_id: "samudra-round-gold" });
    expect(sent.shipping_cost).toBeGreaterThan(0);
    const frame = (await request(ctx.app).get("/api/frames/arjuna-classic-black")).body;
    expect(sent.products).toContainEqual(
      expect.objectContaining({ id: frame.id, price: frame.price, in_stock: frame.inStock }),
    );
    expect(sent.lenses.map((l) => l.id)).toContain("blue_light");
  });

  it("pertanyaan kosong atau terlalu panjang ditolak, AI mati memberi 503", async () => {
    expect((await ask({})).status).toBe(422);
    expect((await ask({ question: "   " })).status).toBe(422);
    expect((await ask({ question: "a".repeat(501) })).status).toBe(422);
    ctx.ai.mode = "down";
    expect((await ask({ question: "halo" })).status).toBe(503);
    ctx.ai.mode = "ok";
  });
});

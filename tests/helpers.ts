import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import type { Express } from "express";
import request from "supertest";
import { afterAll, beforeAll } from "vitest";

export const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==",
  "base64",
);

export const image = (name = "foto.png", contentType = "image/png") => ({ filename: name, contentType });

export const validPrescription = {
  od: { sph: "-1.00", cyl: "-0.50", axis: "175", add: "" },
  os: { sph: "-0,75", cyl: "-0.75", axis: 180, add: null },
};

export const recommendation = (shape: string) => ({
  based_on: { shape },
  recommended_styles: [
    { style: "wayfarer", name: "Wayfarer", score: 2 },
    { style: "cat_eye", name: "Cat-eye", score: 1 },
  ],
  avoid_styles: [{ style: "round", name: "Bulat" }],
  products: [{ id: "FR-002" }],
  reason: "Wajah bulat terlihat lebih tegas dengan frame bersudut.",
  explanation: null,
  explanation_source: null,
  rules_version: "test",
});

const faceMatchResponse = {
  face_shape: {
    status: "ok",
    n_faces: 1,
    prediction: { shape: "Round", confidence: 0.98 },
    top2: [
      { shape: "Round", confidence: 0.98 },
      { shape: "Oval", confidence: 0.01 },
    ],
    probabilities: { Round: 0.98, Oval: 0.01, Heart: 0.01, Oblong: 0, Square: 0 },
    display: "single",
    message: "Bentuk wajah Anda kemungkinan besar Round.",
    warnings: [],
  },
  recommendation: recommendation("Round"),
};

const ocrResponse = {
  right: { sph: -4.5, cyl: -0.75, axis: null, add: null },
  left: { sph: 3.25, cyl: 0, axis: null, add: null },
  pd: 62,
  pd_right: null,
  pd_left: null,
  is_prescription: true,
  status: "ok",
  needs_review: true,
  warnings: ["right.axis_missing"],
  engine: "local",
  fallback_from: null,
  latency_ms: 500,
};

function fakeAiService(state: { mode: "ok" | "down"; lastRecommendBody: unknown; lastChatBody: unknown }) {
  return (req: IncomingMessage, res: ServerResponse) => {
    const send = (status: number, body: unknown) => {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(body));
    };
    let raw = "";
    req.on("data", (chunk) => (raw += chunk));
    req.on("end", () => {
      if (state.mode === "down") return send(503, { error: { code: "ai_unavailable", message: "x", details: {} } });
      const url = req.url ?? "";
      if (url === "/health") return send(200, { status: "ok", models_loaded: true, groq_configured: false });
      if (url.startsWith("/v1/face-match")) return send(200, faceMatchResponse);
      if (url === "/v1/frames/recommend") {
        state.lastRecommendBody = JSON.parse(raw);
        return send(200, recommendation((state.lastRecommendBody as { shape: string }).shape));
      }
      if (url.startsWith("/v1/prescriptions/ocr")) return send(200, ocrResponse);
      if (url === "/v1/chat") {
        state.lastChatBody = JSON.parse(raw);
        return send(200, {
          answer: "Arjuna tersedia, Kak.",
          mode: "groq",
          sources: [
            { id: "product:arjuna-classic-black", title: "Arjuna Classic Black", kind: "product", product_id: "arjuna-classic-black" },
            { id: "guide:pengiriman", title: "Pengiriman", kind: "guide", product_id: null },
          ],
        });
      }
      if (url === "/v1/try-on/asset") {
        if (raw.includes("samping.png")) {
          const details = { reason: "not_front_view" };
          return send(400, { error: { code: "invalid_image", message: "Frame belum terbaca utuh.", details } });
        }
        res.writeHead(200, { "Content-Type": "image/png" });
        return res.end(PNG);
      }
      send(404, { error: { code: "not_found", message: "x", details: {} } });
    });
  };
}

export function useTestApp() {
  const state = { mode: "ok" as "ok" | "down", lastRecommendBody: null as unknown, lastChatBody: null as unknown };
  const server = createServer(fakeAiService(state));
  const ctx = {
    app: undefined as unknown as Express,
    ai: state,
  };

  beforeAll(async () => {
    await new Promise<void>((resolve) => server.listen(0, resolve));
    process.env.AI_SERVICE_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    process.env.NODE_ENV = "test";
    ctx.app = (await import("../src/app.js")).createApp();
  });

  afterAll(async () => {
    server.close();
    const { prisma } = await import("../src/shared/prisma.js");
    await prisma.$disconnect();
  });

  return ctx;
}

export async function registerUser(app: Express, prefix: string) {
  const email = `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@contoh.id`;
  const res = await request(app).post("/api/auth/register").send({ email, password: "rahasia123" });
  return { email, token: res.body.token as string, auth: { Authorization: `Bearer ${res.body.token}` } };
}

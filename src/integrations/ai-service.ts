import { config } from "../config.js";
import { AppError } from "../shared/errors.js";

export type ShapeScore = { shape: string; confidence: number };

export type FaceShapeResult = {
  status: "ok" | "no_face";
  n_faces: number;
  prediction: ShapeScore | null;
  top2: ShapeScore[];
  probabilities: Record<string, number> | null;
  display: "single" | "top2" | "retake";
  message: string;
  warnings: string[];
};

export type StyleItem = { style: string; name: string; score?: number | null };

export type Recommendation = {
  based_on: Record<string, unknown>;
  recommended_styles: StyleItem[];
  avoid_styles: StyleItem[];
  products: unknown[];
  reason: string;
  explanation: string | null;
  explanation_source: "groq" | "template" | null;
  rules_version: string;
};

export type FaceMatchResult = { face_shape: FaceShapeResult; recommendation: Recommendation | null };

export type EyeRx = { sph: number | null; cyl: number | null; axis: number | null; add: number | null };

export type PrescriptionResult = {
  right: EyeRx;
  left: EyeRx;
  pd: number | null;
  pd_right: number | null;
  pd_left: number | null;
  is_prescription: boolean;
  status: string;
  needs_review: boolean;
  warnings: string[];
  engine: string;
  fallback_from: string | null;
  latency_ms: number | null;
};

export type ChatRequest = {
  question: string;
  product_id: string | null;
  products: {
    id: string;
    name: string;
    style: string;
    price: number;
    material: string;
    category: string;
    description: string;
    color: string | null;
    size: string;
    weight: string | null;
    face_shapes: string[];
    in_stock: boolean;
  }[];
  lenses: {
    id: string;
    name: string;
    description: string;
    suitable: string | null;
    price: number;
    starting_price: number | null;
  }[];
  shipping_cost: number;
};

export type ChatResult = {
  answer: string;
  sources: { id: string; title: string; kind: "guide" | "product" | "lens"; product_id: string | null }[];
  mode: "groq" | "knowledge" | "clarification";
};

export type UploadedImage = { buffer: Buffer; mimetype: string; originalname: string };

async function send(path: string, init: RequestInit): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(config.aiServiceUrl + path, { ...init, signal: AbortSignal.timeout(config.aiTimeoutMs) });
  } catch (e) {
    const timeout = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
    throw timeout
      ? new AppError(504, "ai_timeout", "Layanan AI terlalu lama merespons. Coba lagi.")
      : new AppError(503, "ai_unavailable", "Layanan AI sedang tidak bisa dihubungi. Coba lagi nanti.");
  }

  if (res.ok) return res;

  const body = await res.json().catch(() => null);
  const err = body?.error;
  if (err?.code && res.status < 500) throw new AppError(res.status, err.code, err.message, err.details ?? {});
  if (err?.code === "ai_unavailable" || err?.code === "ai_timeout") {
    throw new AppError(res.status, err.code, err.message, err.details ?? {});
  }
  console.error(`Layanan AI ${path} -> ${res.status}`, err?.code ?? "");
  throw new AppError(502, "ai_error", "Layanan AI mengalami gangguan. Coba lagi.");
}

async function call<T>(path: string, init: RequestInit): Promise<T> {
  const res = await send(path, init);
  return (await res.json().catch(() => null)) as T;
}

function imageForm(file: UploadedImage): FormData {
  const form = new FormData();
  form.append("image", new Blob([new Uint8Array(file.buffer)], { type: file.mimetype }), file.originalname || "foto.jpg");
  return form;
}

export const ai = {
  health: () => call<{ status: string; models_loaded: boolean; groq_configured: boolean }>("/health", { method: "GET" }),

  faceMatch: (file: UploadedImage, explain: boolean) =>
    call<FaceMatchResult>(`/v1/face-match?explain=${explain}`, { method: "POST", body: imageForm(file) }),

  recommend: (body: { shape?: string; probabilities?: Record<string, number>; explain?: boolean; top_k_styles?: number }) =>
    call<Recommendation>("/v1/frames/recommend", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ top_k_styles: 4, ...body, max_products: 0 }),
    }),

  prescriptionOcr: (file: UploadedImage, engine = config.aiOcrEngine) =>
    call<PrescriptionResult>(`/v1/prescriptions/ocr?engine=${engine}`, { method: "POST", body: imageForm(file) }),

  chat: (body: ChatRequest) =>
    call<ChatResult>("/v1/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),

  tryOnAsset: async (file: UploadedImage) => {
    const res = await send("/v1/try-on/asset", { method: "POST", body: imageForm(file) });
    return Buffer.from(await res.arrayBuffer());
  },
};

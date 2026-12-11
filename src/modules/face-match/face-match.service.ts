import { AppError } from "../../shared/errors.js";
import { ai, type FaceShapeResult, type Recommendation, type UploadedImage } from "../../integrations/ai-service.js";
import { listActiveFrames, serializeFrame } from "../frames/frames.service.js";
import { AI_SHAPES, toAiShape, toLabel } from "./face-shapes.js";

const MAX_FRAMES = 6;

function serializeFaceShape(f: FaceShapeResult) {
  const score = (s: { shape: string; confidence: number }) => ({
    shape: s.shape,
    label: toLabel(s.shape),
    confidence: s.confidence,
  });
  return {
    status: f.status,
    display: f.display,
    message: f.message,
    prediction: f.prediction ? score(f.prediction) : null,
    top2: f.top2.map(score),
    warnings: f.warnings,
    choices: AI_SHAPES.map((s) => ({ shape: s, label: toLabel(s) })),
  };
}

function serializeRecommendation(rec: Recommendation) {
  return {
    styles: rec.recommended_styles.map((s) => ({ style: s.style, name: s.name, score: s.score ?? null })),
    avoidStyles: rec.avoid_styles.map((s) => ({ style: s.style, name: s.name })),
    reason: rec.reason,
    explanation: rec.explanation,
    explanationSource: rec.explanation_source,
  };
}

export async function matchFrames(rec: Recommendation, shapes: string[], limit = MAX_FRAMES) {
  const styleScore = new Map(rec.recommended_styles.map((s, i) => [s.style, s.score ?? 2 - i * 0.25]));
  const avoid = new Set(rec.avoid_styles.map((s) => s.style));
  const labels = shapes.map(toLabel);

  const frames = await listActiveFrames();
  return frames
    .filter((f) => !avoid.has(f.style))
    .map((f) => {
      const fromStyle = styleScore.get(f.style) ?? 0;
      const fromShape = f.faceShapes.some((s) => labels.includes(s)) ? 0.5 : 0;
      return { frame: f, score: fromStyle + fromShape, matchedStyle: styleScore.has(f.style) };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.frame.price - b.frame.price)
    .slice(0, limit)
    .map(({ frame, score, matchedStyle }) => ({
      ...serializeFrame(frame),
      match: { score: Math.round(score * 100) / 100, matchedStyle },
    }));
}

export async function analyzeFace(file: UploadedImage, explain: boolean) {
  const result = await ai.faceMatch(file, explain);
  const faceShape = serializeFaceShape(result.face_shape);
  if (!result.recommendation) return { faceShape, recommendation: null, frames: [] };

  const shapes =
    result.face_shape.display === "top2"
      ? result.face_shape.top2.map((s) => s.shape)
      : [result.face_shape.prediction!.shape];
  return {
    faceShape,
    recommendation: serializeRecommendation(result.recommendation),
    frames: await matchFrames(result.recommendation, shapes),
  };
}

export async function recommendForShape(input: string, explain: boolean) {
  const shape = toAiShape(input);
  if (!shape) {
    throw new AppError(422, "invalid_request", "Bentuk wajah tidak dikenal.", {
      allowed: AI_SHAPES.map((s) => toLabel(s)),
    });
  }
  const rec = await ai.recommend({ shape, explain });
  return {
    shape: { shape, label: toLabel(shape) },
    recommendation: serializeRecommendation(rec),
    frames: await matchFrames(rec, [shape]),
  };
}

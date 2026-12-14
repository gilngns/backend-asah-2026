export const AI_SHAPES = ["Heart", "Oblong", "Oval", "Round", "Square"] as const;
export type AiShape = (typeof AI_SHAPES)[number];

export const SHAPE_LABEL: Record<AiShape, string> = {
  Heart: "Hati",
  Oblong: "Lonjong",
  Oval: "Oval",
  Round: "Bulat",
  Square: "Persegi",
};
export const SHAPE_LABELS = AI_SHAPES.map((s) => SHAPE_LABEL[s]);

const FROM_LABEL: Record<string, AiShape> = Object.fromEntries(
  Object.entries(SHAPE_LABEL).map(([en, id]) => [id.toLowerCase(), en as AiShape]),
);

export function toAiShape(input: string): AiShape | null {
  const v = input.trim().toLowerCase();
  const en = AI_SHAPES.find((s) => s.toLowerCase() === v);
  return en ?? FROM_LABEL[v] ?? null;
}

export function toLabel(shape: string): string {
  return SHAPE_LABEL[shape as AiShape] ?? shape;
}

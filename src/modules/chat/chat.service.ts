import { config } from "../../config.js";
import { ai } from "../../integrations/ai-service.js";
import { listActiveFrames, serializeFrame } from "../frames/frames.service.js";
import { listLenses } from "../lenses/lenses.service.js";
import type { ChatBody } from "./chat.schema.js";

const MAX_PRODUCTS = 500;

export async function askShop({ question, productId }: ChatBody) {
  const [frames, lenses] = await Promise.all([listActiveFrames(), listLenses()]);
  const result = await ai.chat({
    question,
    product_id: productId ?? null,
    products: frames.slice(0, MAX_PRODUCTS).map((f) => ({
      id: f.id,
      name: f.name,
      style: f.style,
      price: f.price,
      material: f.material,
      category: f.category,
      description: f.description,
      color: f.color,
      size: f.size,
      weight: f.weight,
      face_shapes: f.faceShapes,
      in_stock: f.stock > 0,
    })),
    lenses: lenses.items.map((l) => ({
      id: l.id,
      name: l.name,
      description: l.description,
      suitable: l.suitable,
      price: l.price,
      starting_price: l.startingPrice,
    })),
    shipping_cost: config.shippingCost,
  });

  const byId = new Map(frames.map((f) => [f.id, f]));
  return {
    answer: result.answer,
    mode: result.mode,
    sources: result.sources.map((s) => ({ id: s.id, title: s.title, kind: s.kind })),
    products: result.sources.flatMap((s) => {
      const frame = s.product_id ? byId.get(s.product_id) : undefined;
      return frame ? [serializeFrame(frame)] : [];
    }),
  };
}

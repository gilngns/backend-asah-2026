import { z } from "zod";
import { prescriptionSchema } from "../prescriptions/prescriptions.schema.js";

const optionalNumber = z.preprocess(
  (v) => (v === "" || v === null || v === undefined ? null : Number(v)),
  z.number().finite().nullable(),
);
const optionalInt = z.preprocess(
  (v) => (v === "" || v === null || v === undefined ? null : Number(v)),
  z.number().int().positive().nullable(),
);

export const ORDER_STATUSES = [
  "PENDING_PAYMENT",
  "PRESCRIPTION_REVIEW",
  "PROCESSING",
  "SHIPPED",
  "COMPLETED",
  "CANCELLED",
] as const;

export const ORDER_TYPES = ["LENS_ONLY", "FRAME_LENS", "FRAME_ONLY"] as const;

export const createOrderBody = z.object({
  type: z.enum(ORDER_TYPES),
  frameId: z.string().optional(),
  lensId: z.string().optional(),
  prescription: prescriptionSchema.optional(),
  prescriptionSource: z.enum(["MANUAL", "OCR"]).default("MANUAL"),
  prescriptionWarnings: z.array(z.string()).max(20).default([]),
  pd: z.object({
    right: optionalNumber.default(null),
    left: optionalNumber.default(null),
    total: optionalNumber.default(null),
  }).optional(),
  frameWidth: optionalInt.default(null),
  bridgeWidth: optionalInt.default(null),
  frameHeight: optionalInt.default(null),
  frameType: z.enum(["full_rim", "semi_rimless", "rimless"]).nullable().default(null),
  notes: z.string().trim().max(500).optional(),
  consent: z.boolean().optional(),
});
export type CreateOrderBody = z.infer<typeof createOrderBody>;

export const listOrdersQuery = z.object({
  all: z
    .string()
    .optional()
    .transform((v) => v === "true"),
});

export const updateStatusBody = z.object({ status: z.enum(ORDER_STATUSES) });

import { z } from "zod";
import { phone } from "../auth/auth.schema.js";
import { createOrderBody, ORDER_TYPES } from "../orders/orders.schema.js";
import { prescriptionSchema } from "../prescriptions/prescriptions.schema.js";

export const STAGES = [
  "menunggu-bayar",
  "perlu-dicek",
  "revisi",
  "sedang-dibuat",
  "siap",
  "dikirim",
  "selesai",
  "dibatalkan",
] as const;
export type Stage = (typeof STAGES)[number];

const date = z.iso.date("Format tanggal harus YYYY-MM-DD.");
const period = {
  from: date.optional().transform((v) => (v ? new Date(`${v}T00:00:00+07:00`) : undefined)),
  to: date.optional().transform((v) => (v ? new Date(`${v}T23:59:59.999+07:00`) : undefined)),
};
const paging = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(20),
};
const search = z.string().trim().max(100).optional();
const note = z.string().trim().max(500);
const name = z.string().trim().min(1, "Nama wajib diisi.").max(100);

export const listAdminOrdersQuery = z.object({
  q: search,
  stage: z.enum(STAGES).optional(),
  type: z.enum(ORDER_TYPES).optional(),
  customerId: z.string().optional(),
  ...period,
  ...paging,
});
export type ListAdminOrdersQuery = z.infer<typeof listAdminOrdersQuery>;

export const createStoreOrderBody = createOrderBody.omit({ consent: true, notes: true }).extend({
  customerId: z.string().optional(),
  customer: z.object({ name, phone }).optional(),
  doctor: z.string().trim().max(100).optional(),
  note: note.optional(),
});
export type CreateStoreOrderBody = z.infer<typeof createStoreOrderBody>;

export const updateStageBody = z.object({
  stage: z.enum(STAGES),
  note: note.optional(),
  prescription: prescriptionSchema.optional(),
  pd: createOrderBody.shape.pd,
});
export type UpdateStageBody = z.infer<typeof updateStageBody>;

export const updateLabBody = z.object({
  table: z.union([z.literal(1), z.literal(2)]).optional(),
  step: z.number().int().min(0).max(4).optional(),
  qc: z.array(z.boolean()).length(4).optional(),
});
export type UpdateLabBody = z.infer<typeof updateLabBody>;

export const listCustomersQuery = z.object({ q: search, ...paging });
export type ListCustomersQuery = z.infer<typeof listCustomersQuery>;

export const createCustomerBody = z.object({ name, phone });
export type CreateCustomerBody = z.infer<typeof createCustomerBody>;

export const summaryQuery = z.object({ ...period, chart: z.enum(["7d", "30d", "12m", "all"]).default("7d") });
export type SummaryQuery = z.infer<typeof summaryQuery>;

export const listAdminFramesQuery = z.object({
  q: z.string().trim().optional(),
  status: z.enum(["all", "active", "inactive", "low_stock", "out_of_stock"]).default("all"),
  category: z.string().trim().optional(),
  sort: z.enum(["newest", "name", "price_asc", "price_desc", "stock_asc"]).default("newest"),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type ListAdminFramesQuery = z.infer<typeof listAdminFramesQuery>;

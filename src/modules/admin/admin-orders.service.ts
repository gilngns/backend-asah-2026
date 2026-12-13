import type { Order, Prisma, User } from "../../generated/prisma/client.js";
import { prisma } from "../../shared/prisma.js";
import { AppError, notFound } from "../../shared/errors.js";
import { pageInfo } from "../../shared/query.js";
import { createOrder, serializeOrder, type FullOrder } from "../orders/orders.service.js";
import { pdErrors, prescriptionErrors, type PrescriptionInput } from "../prescriptions/prescriptions.schema.js";
import { resolveStoreCustomer, searchDigits } from "./admin-customers.service.js";
import {
  STAGES,
  type CreateStoreOrderBody,
  type ListAdminOrdersQuery,
  type Stage,
  type UpdateLabBody,
  type UpdateStageBody,
} from "./admin.schema.js";

const include = { frame: true, lens: true, user: true } as const;

const STAGE_WHERE = {
  "menunggu-bayar": { status: "PENDING_PAYMENT" },
  "perlu-dicek": { status: "PRESCRIPTION_REVIEW", revisionNote: null },
  revisi: { status: "PRESCRIPTION_REVIEW", revisionNote: { not: null } },
  "sedang-dibuat": { status: "PROCESSING", readyAt: null },
  siap: { status: "PROCESSING", readyAt: { not: null } },
  dikirim: { status: "SHIPPED" },
  selesai: { status: "COMPLETED" },
  dibatalkan: { status: "CANCELLED" },
} satisfies Record<Stage, Prisma.OrderWhereInput>;

const NEXT_STAGES: Record<Stage, Stage[]> = {
  "menunggu-bayar": ["dibatalkan"],
  "perlu-dicek": ["sedang-dibuat", "revisi", "dibatalkan"],
  revisi: ["sedang-dibuat", "perlu-dicek", "dibatalkan"],
  "sedang-dibuat": ["siap", "perlu-dicek", "revisi", "dibatalkan"],
  siap: ["dikirim", "selesai", "sedang-dibuat"],
  dikirim: ["selesai", "siap"],
  selesai: ["siap"],
  dibatalkan: [],
};

const NEXT_STAGES_FRAME_ONLY: Partial<Record<Stage, Stage[]>> = { siap: ["dikirim", "selesai", "dibatalkan"] };

const nextStages = (o: Order, stage: Stage) =>
  (o.type === "FRAME_ONLY" && NEXT_STAGES_FRAME_ONLY[stage]) || NEXT_STAGES[stage];

const LAB_RESET = { labStep: 0, labQc: [false, false, false, false] };

function stageOf(o: Order): Stage {
  switch (o.status) {
    case "PENDING_PAYMENT":
      return "menunggu-bayar";
    case "PRESCRIPTION_REVIEW":
      return o.revisionNote ? "revisi" : "perlu-dicek";
    case "PROCESSING":
      return o.readyAt ? "siap" : "sedang-dibuat";
    case "SHIPPED":
      return "dikirim";
    case "COMPLETED":
      return "selesai";
    case "CANCELLED":
      return "dibatalkan";
  }
}

function serializeAdminOrder(o: FullOrder & { user: User }) {
  const stage = stageOf(o);
  return {
    ...serializeOrder(o),
    stage,
    nextStages: nextStages(o, stage),
    customer: { id: o.user.id, name: o.user.name ?? o.user.email, phone: o.user.phone, email: o.user.email },
    doctor: o.doctor,
    adminNote: o.adminNote,
    revisionNote: o.revisionNote,
    lab: { table: o.labTable, step: o.labStep, qc: o.labQc },
    readyAt: o.readyAt,
  };
}

export async function countByStage(where: Prisma.OrderWhereInput = {}) {
  const counts = await prisma.$transaction(
    STAGES.map((stage) => prisma.order.count({ where: { AND: [where, STAGE_WHERE[stage]] } })),
  );
  return Object.fromEntries(STAGES.map((stage, i) => [stage, counts[i]!])) as Record<Stage, number>;
}

export async function listAdminOrders(q: ListAdminOrdersQuery) {
  const period: Prisma.OrderWhereInput = { createdAt: { gte: q.from, lte: q.to } };
  const text = q.q && ({ contains: q.q, mode: "insensitive" } as const);
  const digits = searchDigits(q.q);
  const where: Prisma.OrderWhereInput = {
    AND: [
      period,
      q.stage ? STAGE_WHERE[q.stage] : {},
      { type: q.type, userId: q.customerId },
      text
        ? {
            OR: [
              { code: text },
              { user: { name: text } },
              { user: { email: text } },
              { frame: { name: text } },
              { lens: { name: text } },
              ...(digits ? [{ user: { phone: { contains: digits } } }] : []),
            ],
          }
        : {},
    ],
  };
  const [items, total, counts] = await Promise.all([
    prisma.order.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      skip: (q.page - 1) * q.limit,
      take: q.limit,
      include,
    }),
    prisma.order.count({ where }),
    countByStage(period),
  ]);
  return { items: items.map(serializeAdminOrder), counts, pagination: pageInfo(q.page, q.limit, total) };
}

async function findOrder(idOrCode: string) {
  const order = await prisma.order.findFirst({ where: { OR: [{ id: idOrCode }, { code: idOrCode }] }, include });
  if (!order) throw notFound("Pesanan tidak ditemukan.");
  return order;
}

export async function getAdminOrder(idOrCode: string) {
  return serializeAdminOrder(await findOrder(idOrCode));
}

export async function createStoreOrder({ customerId, customer, doctor, note, ...body }: CreateStoreOrderBody) {
  const userId = await resolveStoreCustomer(customerId, customer);
  const order = await createOrder(userId, body, { doctor: doctor || null, adminNote: note || null });
  return getAdminOrder(order.id);
}

async function saveOrder(order: Order, data: Prisma.OrderUpdateManyMutationInput, restoreStock = false) {
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.order.updateMany({ where: { id: order.id, updatedAt: order.updatedAt }, data });
    if (count === 0) throw new AppError(409, "order_changed", "Pesanan baru saja diubah. Muat ulang lalu coba lagi.");
    if (restoreStock && order.frameId && order.paidAt) {
      await tx.frame.update({ where: { id: order.frameId }, data: { stock: { increment: 1 } } });
    }
  });
  return getAdminOrder(order.id);
}

function prescriptionUpdate(order: Order, body: UpdateStageBody) {
  const prescription = body.prescription ?? (order.prescription as PrescriptionInput);
  const pd = body.pd ?? { right: order.pdRight, left: order.pdLeft, total: order.pdTotal };
  const checked = pdErrors(pd);
  const fields = [...prescriptionErrors(prescription), ...checked.errors];
  if (fields.length) throw new AppError(422, "invalid_prescription", "Ukuran resep belum lengkap atau tidak valid.", { fields });
  return { prescription, pdRight: pd.right, pdLeft: pd.left, pdTotal: checked.total! };
}

export async function updateStage(idOrCode: string, body: UpdateStageBody) {
  const order = await findOrder(idOrCode);
  const current = stageOf(order);
  const reviewing = current === "perlu-dicek" || current === "revisi";
  const editsPrescription = Boolean(body.prescription || body.pd);

  if (body.stage !== current && !nextStages(order, current).includes(body.stage)) {
    throw new AppError(409, "invalid_stage", `Pesanan "${current}" tidak bisa diubah ke "${body.stage}".`, {
      nextStages: nextStages(order, current),
    });
  }
  if (editsPrescription && !reviewing) {
    throw new AppError(409, "prescription_locked", "Resep yang sudah disetujui tidak bisa diubah. Kembalikan ke perlu-dicek dulu.");
  }
  if (body.stage === "revisi" && !body.note) {
    throw new AppError(422, "invalid_request", "Alasan revisi wajib diisi.", {
      fields: [{ field: "note", message: "Alasan revisi wajib diisi." }],
    });
  }

  const data: Prisma.OrderUpdateManyMutationInput = {};
  if (editsPrescription || (reviewing && body.stage === "sedang-dibuat")) Object.assign(data, prescriptionUpdate(order, body));
  if (body.stage === "revisi") data.revisionNote = body.note;
  else if (body.note !== undefined) data.adminNote = body.note || null;

  if (body.stage !== current) {
    switch (body.stage) {
      case "perlu-dicek":
        Object.assign(data, LAB_RESET, { status: "PRESCRIPTION_REVIEW", revisionNote: null });
        break;
      case "revisi":
        Object.assign(data, LAB_RESET, { status: "PRESCRIPTION_REVIEW" });
        break;
      case "sedang-dibuat":
        Object.assign(data, { status: "PROCESSING", revisionNote: null, readyAt: null });
        break;
      case "siap":
        Object.assign(data, { status: "PROCESSING", readyAt: order.readyAt ?? new Date() });
        break;
      case "dikirim":
        data.status = "SHIPPED";
        break;
      case "selesai":
        data.status = "COMPLETED";
        break;
      case "dibatalkan":
        data.status = "CANCELLED";
        break;
    }
  }
  return saveOrder(order, data, body.stage === "dibatalkan" && current !== "dibatalkan");
}

export async function updateLab(idOrCode: string, body: UpdateLabBody) {
  const order = await findOrder(idOrCode);
  if (stageOf(order) !== "sedang-dibuat") {
    throw new AppError(409, "not_in_lab", "Progres lab hanya bisa diubah saat pesanan sedang dibuat.");
  }
  return saveOrder(order, { labTable: body.table, labStep: body.step, labQc: body.qc });
}

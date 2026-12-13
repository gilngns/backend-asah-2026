import { randomBytes } from "node:crypto";
import type { Frame, Lens, Order, Prisma } from "../../generated/prisma/client.js";
import { config } from "../../config.js";
import { prisma } from "../../shared/prisma.js";
import { AppError, badRequest, notFound } from "../../shared/errors.js";
import type { AuthUser } from "../../shared/middleware/auth.js";
import { pdErrors, prescriptionErrors, type FieldError } from "../prescriptions/prescriptions.schema.js";
import type { CreateOrderBody, ORDER_STATUSES } from "./orders.schema.js";

const include = { frame: true, lens: true } as const;
const CANCELLABLE: Order["status"][] = ["PENDING_PAYMENT", "PRESCRIPTION_REVIEW"];

export type FullOrder = Order & { frame: Frame | null; lens: Lens | null };

export function lensDiameter(frameWidth: number | null) {
  if (!frameWidth) return null;
  return frameWidth > 56 ? 75 : frameWidth <= 48 ? 65 : 70;
}

function orderCode() {
  const d = new Date();
  const ymd =
    `${d.getFullYear() % 100}`.padStart(2, "0") +
    `${d.getMonth() + 1}`.padStart(2, "0") +
    `${d.getDate()}`.padStart(2, "0");
  return `OPT-${ymd}-${randomBytes(3).toString("hex").toUpperCase()}`;
}

export function serializeOrder(o: FullOrder) {
  return {
    id: o.id,
    code: o.code,
    type: o.type,
    status: o.status,
    createdAt: o.createdAt,
    frame: o.frame && { id: o.frame.id, name: o.frame.name, image: o.frame.image, size: o.frame.size },
    lens: o.lens && { id: o.lens.id, name: o.lens.name },
    prescription: o.prescription,
    prescriptionSource: o.prescriptionSource,
    prescriptionWarnings: o.prescriptionWarnings,
    pd: { right: o.pdRight, left: o.pdLeft, total: o.pdTotal },
    frameSize: {
      width: o.frameWidth,
      bridge: o.bridgeWidth,
      height: o.frameHeight,
      type: o.frameType,
      lensDiameter: o.lensDiameter,
    },
    notes: o.notes,
    price: { frame: o.framePrice, lens: o.lensPrice, shipping: o.shippingCost, total: o.total },
    paidAt: o.paidAt,
  };
}

function needsReview(o: Pick<Order, "prescriptionSource" | "prescriptionWarnings">) {
  return o.prescriptionSource === "OCR" && o.prescriptionWarnings.some((w) => w !== "pd_missing");
}

const OUT_OF_STOCK = () => new AppError(409, "out_of_stock", "Maaf, stok frame ini sedang habis.");

async function takeStock(tx: Prisma.TransactionClient, frameId: string) {
  const { count } = await tx.frame.updateMany({
    where: { id: frameId, stock: { gt: 0 } },
    data: { stock: { decrement: 1 } },
  });
  if (count === 0) throw OUT_OF_STOCK();
}

type StoreOrder = { doctor: string | null; adminNote: string | null };

function validateOrder(body: CreateOrderBody, inStore: boolean) {
  const errors: FieldError[] = [];
  if (body.type !== "LENS_ONLY" && !body.frameId) errors.push({ field: "frameId", message: "Pilih frame terlebih dahulu." });

  let lensData = null;
  if (body.type !== "FRAME_ONLY") {
    const pd = body.pd ?? { right: null, left: null, total: null };
    const checked = pdErrors(pd);
    errors.push(...checked.errors);
    if (body.prescription) errors.push(...prescriptionErrors(body.prescription));
    else errors.push({ field: "prescription", message: "Isi ukuran resep terlebih dahulu." });
    if (!body.lensId) errors.push({ field: "lensId", message: "Pilih jenis lensa terlebih dahulu." });
    if (!inStore && !body.consent) {
      errors.push({ field: "consent", message: "Centang persetujuan bahwa data resep sudah benar." });
    }
    lensData = {
      lensId: body.lensId,
      prescription: body.prescription,
      prescriptionSource: body.prescriptionSource,
      prescriptionWarnings: body.prescriptionWarnings,
      pdRight: pd.right,
      pdLeft: pd.left,
      pdTotal: checked.total,
    };
  }
  if (body.type === "LENS_ONLY" && !body.frameWidth && !inStore) errors.push({ field: "frameWidth", message: "Isi lebar lensa frame tujuan." });
  if (errors.length) {
    throw new AppError(422, "invalid_request", "Data pesanan belum lengkap atau tidak valid.", { fields: errors });
  }
  return lensData;
}

export async function createOrder(userId: string, body: CreateOrderBody, store?: StoreOrder) {
  const lensData = validateOrder(body, Boolean(store));
  const frameOnly = body.type === "FRAME_ONLY";

  const lens = lensData && (await prisma.lens.findFirst({ where: { id: lensData.lensId, isActive: true } }));
  if (lensData && !lens) throw badRequest("Jenis lensa tidak ditemukan.");

  const order = await prisma.$transaction(async (tx) => {
    let frame: Frame | null = null;
    if (body.type !== "LENS_ONLY") {
      frame = await tx.frame.findFirst({ where: { id: body.frameId, isActive: true } });
      if (!frame) throw badRequest("Frame tidak ditemukan.");
      if (frame.stock <= 0) throw OUT_OF_STOCK();
      if (store) await takeStock(tx, frame.id);
    }
    const framePrice = frame?.price ?? 0;
    const lensPrice = lens?.price ?? 0;
    const shippingCost = store ? 0 : config.shippingCost;
    const width = body.frameWidth ?? (frame ? Number(frame.size.split("-")[0]) || null : null);

    return tx.order.create({
      data: {
        code: orderCode(),
        userId,
        type: body.type,
        status: !store ? "PENDING_PAYMENT" : frameOnly ? "PROCESSING" : "PRESCRIPTION_REVIEW",
        paidAt: store ? new Date() : null,
        readyAt: store && frameOnly ? new Date() : null,
        ...store,
        ...lensData,
        frameId: frame?.id ?? null,
        frameWidth: width,
        bridgeWidth: body.bridgeWidth,
        frameHeight: body.frameHeight,
        frameType: body.frameType,
        lensDiameter: frameOnly ? null : lensDiameter(width),
        notes: body.notes || null,
        framePrice,
        lensPrice,
        shippingCost,
        total: framePrice + lensPrice + shippingCost,
      },
      include,
    });
  });

  return serializeOrder(order);
}

export async function listOrders(user: AuthUser, all: boolean) {
  const everyone = user.role === "ADMIN" && all;
  const orders = await prisma.order.findMany({
    where: everyone ? {} : { userId: user.id },
    orderBy: { createdAt: "desc" },
    include,
    take: 100,
  });
  return { items: orders.map(serializeOrder) };
}

async function findAccessibleOrder(idOrCode: string, user: AuthUser) {
  const order = await prisma.order.findFirst({ where: { OR: [{ id: idOrCode }, { code: idOrCode }] }, include });
  if (!order || (order.userId !== user.id && user.role !== "ADMIN")) throw notFound("Pesanan tidak ditemukan.");
  return order;
}

export async function getOrder(idOrCode: string, user: AuthUser) {
  return serializeOrder(await findAccessibleOrder(idOrCode, user));
}

export async function cancelOrder(idOrCode: string, user: AuthUser) {
  const order = await findAccessibleOrder(idOrCode, user);
  if (!CANCELLABLE.includes(order.status)) {
    throw new AppError(409, "cannot_cancel", "Pesanan yang sudah diproses tidak bisa dibatalkan.");
  }
  const updated = await prisma.$transaction(async (tx) => {
    const changed = await tx.order.updateMany({
      where: { id: order.id, status: { in: CANCELLABLE } },
      data: { status: "CANCELLED" },
    });
    if (changed.count === 0) throw new AppError(409, "cannot_cancel", "Pesanan yang sudah diproses tidak bisa dibatalkan.");
    if (order.frameId && order.paidAt) {
      await tx.frame.update({ where: { id: order.frameId }, data: { stock: { increment: 1 } } });
    }
    return tx.order.findUniqueOrThrow({ where: { id: order.id }, include });
  });
  return serializeOrder(updated);
}

export async function getPayment(idOrCode: string, user: AuthUser) {
  const order = await findAccessibleOrder(idOrCode, user);
  return {
    orderId: order.id,
    code: order.code,
    method: "QRIS",
    simulated: true,
    amount: order.total,
    status: order.paidAt ? "PAID" : order.status === "CANCELLED" ? "CANCELLED" : "UNPAID",
    qrString: `OPTIK-QRIS-SIMULASI|${order.code}|${order.total}`,
    paidAt: order.paidAt,
  };
}

export async function payOrder(idOrCode: string, user: AuthUser) {
  const order = await findAccessibleOrder(idOrCode, user);
  if (order.status !== "PENDING_PAYMENT") {
    throw new AppError(409, "cannot_pay", "Pesanan ini sudah dibayar atau dibatalkan.");
  }
  const updated = await prisma.$transaction(async (tx) => {
    const changed = await tx.order.updateMany({
      where: { id: order.id, status: "PENDING_PAYMENT" },
      data: {
        status: needsReview(order) ? "PRESCRIPTION_REVIEW" : "PROCESSING",
        paidAt: new Date(),
        readyAt: order.type === "FRAME_ONLY" ? new Date() : null,
      },
    });
    if (changed.count === 0) throw new AppError(409, "cannot_pay", "Pesanan ini sudah dibayar atau dibatalkan.");
    if (order.frameId) {
      await takeStock(tx, order.frameId);
      await tx.savedFrame.deleteMany({ where: { userId: order.userId, kind: "CART", frameId: order.frameId } });
    }
    return tx.order.findUniqueOrThrow({ where: { id: order.id }, include });
  });
  return serializeOrder(updated);
}

export async function updateOrderStatus(idOrCode: string, user: AuthUser, status: (typeof ORDER_STATUSES)[number]) {
  const order = await findAccessibleOrder(idOrCode, user);
  return serializeOrder(await prisma.order.update({ where: { id: order.id }, data: { status }, include }));
}

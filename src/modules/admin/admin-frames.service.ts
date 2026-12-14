import type { Frame, Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../shared/prisma.js";
import { notFound } from "../../shared/errors.js";
import { pageInfo } from "../../shared/query.js";
import { SHAPE_LABELS } from "../face-match/face-shapes.js";
import { FRAME_STYLES, type CreateFrameBody, type UpdateFrameBody } from "../frames/frames.schema.js";
import { createFrame, serializeFrame, updateFrame } from "../frames/frames.service.js";
import type { ListAdminFramesQuery } from "./admin.schema.js";

const LOW_STOCK = 3;

const serializeAdminFrame = (f: Frame) => ({
  ...serializeFrame(f),
  stock: f.stock,
  isActive: f.isActive,
  createdAt: f.createdAt,
  updatedAt: f.updatedAt,
});

const STATUS: Record<ListAdminFramesQuery["status"], Prisma.FrameWhereInput> = {
  all: {},
  active: { isActive: true },
  inactive: { isActive: false },
  low_stock: { isActive: true, stock: { gt: 0, lte: LOW_STOCK } },
  out_of_stock: { isActive: true, stock: 0 },
};

const ORDER_BY: Record<ListAdminFramesQuery["sort"], Prisma.FrameOrderByWithRelationInput> = {
  newest: { createdAt: "desc" },
  name: { name: "asc" },
  price_asc: { price: "asc" },
  price_desc: { price: "desc" },
  stock_asc: { stock: "asc" },
};

export async function listAdminFrames(q: ListAdminFramesQuery) {
  const search: Prisma.FrameWhereInput = {
    ...(q.category && { category: q.category }),
    ...(q.q && {
      OR: (["name", "id", "color", "material", "category"] as const).map((field) => ({
        [field]: { contains: q.q, mode: "insensitive" },
      })),
    }),
  };
  const where = { AND: [search, STATUS[q.status]] };
  const count = (status: ListAdminFramesQuery["status"]) => prisma.frame.count({ where: { AND: [search, STATUS[status]] } });
  const [items, total, all, active, inactive, lowStock, outOfStock] = await prisma.$transaction([
    prisma.frame.findMany({
      where,
      orderBy: [ORDER_BY[q.sort], { id: "asc" }],
      skip: (q.page - 1) * q.limit,
      take: q.limit,
    }),
    prisma.frame.count({ where }),
    count("all"),
    count("active"),
    count("inactive"),
    count("low_stock"),
    count("out_of_stock"),
  ]);
  return {
    items: items.map(serializeAdminFrame),
    counts: { all, active, inactive, low_stock: lowStock, out_of_stock: outOfStock },
    pagination: pageInfo(q.page, q.limit, total),
  };
}

export async function getFrameOptions() {
  const frames = await prisma.frame.findMany({ select: { category: true, material: true } });
  const unique = (values: string[]) => [...new Set(values)].sort((a, b) => a.localeCompare(b));
  return {
    categories: unique(frames.map((f) => f.category)),
    materials: unique(frames.map((f) => f.material)),
    faceShapes: SHAPE_LABELS,
    styles: Object.entries(FRAME_STYLES).map(([value, label]) => ({ value, label })),
  };
}

export async function getAdminFrame(id: string) {
  const frame = await prisma.frame.findUnique({ where: { id } });
  if (!frame) throw notFound("Frame tidak ditemukan.");
  return serializeAdminFrame(frame);
}

export const createAdminFrame = async (data: CreateFrameBody) => serializeAdminFrame(await createFrame(data));

export const updateAdminFrame = async (id: string, data: UpdateFrameBody) => serializeAdminFrame(await updateFrame(id, data));

export async function deleteAdminFrame(id: string) {
  return prisma.$transaction(async (tx) => {
    const frame = await tx.frame.findUnique({ where: { id }, select: { _count: { select: { orders: true, reviews: true } } } });
    if (!frame) throw notFound("Frame tidak ditemukan.");
    if (frame._count.orders + frame._count.reviews > 0) {
      await tx.frame.update({ where: { id }, data: { isActive: false } });
      return {
        id,
        result: "archived" as const,
        message: "Frame punya riwayat pesanan atau ulasan, jadi disembunyikan dari katalog.",
      };
    }
    await tx.frame.delete({ where: { id } });
    return { id, result: "deleted" as const, message: "Frame dihapus." };
  });
}

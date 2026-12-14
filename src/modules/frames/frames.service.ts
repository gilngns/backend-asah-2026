import { Prisma, type Frame } from "../../generated/prisma/client.js";
import { prisma } from "../../shared/prisma.js";
import { conflict, notFound } from "../../shared/errors.js";
import { pageInfo } from "../../shared/query.js";
import type { CreateFrameBody, ListFramesQuery, UpdateFrameBody } from "./frames.schema.js";

export function serializeFrame(f: Frame) {
  return {
    id: f.id,
    name: f.name,
    description: f.description,
    category: f.category,
    material: f.material,
    faceShapes: f.faceShapes,
    size: f.size,
    price: f.price,
    image: f.image,
    weight: f.weight ?? undefined,
    shape: f.shape ?? undefined,
    style: f.style,
    color: f.color ?? undefined,
    gallery: (f.gallery as { label: string; src: string }[] | null) ?? undefined,
    tryOnAsset: f.tryOnAsset ?? undefined,
    inStock: f.stock > 0,
  };
}

const ORDER_BY: Record<ListFramesQuery["sort"], Prisma.FrameOrderByWithRelationInput> = {
  newest: { createdAt: "desc" },
  price_asc: { price: "asc" },
  price_desc: { price: "desc" },
  name: { name: "asc" },
};

export async function listFrames(q: ListFramesQuery) {
  const where: Prisma.FrameWhereInput = {
    isActive: true,
    ...(q.q && {
      OR: [
        { name: { contains: q.q, mode: "insensitive" } },
        { description: { contains: q.q, mode: "insensitive" } },
        { color: { contains: q.q, mode: "insensitive" } },
      ],
    }),
    ...(q.category.length && { category: { in: q.category } }),
    ...(q.material.length && { material: { in: q.material } }),
    ...(q.faceShape.length && { faceShapes: { hasSome: q.faceShape } }),
    ...((q.minPrice !== undefined || q.maxPrice !== undefined) && { price: { gte: q.minPrice, lte: q.maxPrice } }),
  };
  const [items, total] = await prisma.$transaction([
    prisma.frame.findMany({
      where,
      orderBy: [ORDER_BY[q.sort], { id: "asc" }],
      skip: (q.page - 1) * q.limit,
      take: q.limit,
    }),
    prisma.frame.count({ where }),
  ]);
  return { items: items.map(serializeFrame), pagination: pageInfo(q.page, q.limit, total) };
}

function countValues(values: string[]) {
  const counts = new Map<string, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  return [...counts.entries()]
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => a.value.localeCompare(b.value));
}

export async function getFrameFilters() {
  const frames = await prisma.frame.findMany({
    where: { isActive: true },
    select: { category: true, material: true, faceShapes: true, price: true },
  });
  const prices = frames.map((f) => f.price);
  return {
    categories: countValues(frames.map((f) => f.category)),
    materials: countValues(frames.map((f) => f.material)),
    faceShapes: countValues(frames.flatMap((f) => f.faceShapes)),
    price: { min: prices.length ? Math.min(...prices) : 0, max: prices.length ? Math.max(...prices) : 0 },
  };
}

export async function getFrameDetail(id: string) {
  const frame = await prisma.frame.findFirst({ where: { id, isActive: true } });
  if (!frame) throw notFound("Frame tidak ditemukan.");
  const [similar, rating] = await Promise.all([
    prisma.frame.findMany({
      where: {
        isActive: true,
        id: { not: frame.id },
        OR: [{ category: frame.category }, { style: frame.style }, { faceShapes: { hasSome: frame.faceShapes } }],
      },
      take: 4,
      orderBy: { createdAt: "desc" },
    }),
    prisma.review.aggregate({ where: { frameId: frame.id }, _avg: { rating: true }, _count: true }),
  ]);
  return {
    ...serializeFrame(frame),
    rating: {
      average: rating._avg.rating ? Math.round(rating._avg.rating * 10) / 10 : null,
      count: rating._count,
    },
    similar: similar.map(serializeFrame),
  };
}

async function availableId(name: string) {
  const base =
    name
      .normalize("NFKD")
      .toLowerCase()
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 70)
      .replace(/-+$/, "") || "frame";
  const rows = await prisma.frame.findMany({ where: { id: { startsWith: base } }, select: { id: true } });
  const used = new Set([...rows.map((r) => r.id), "filters", "options"]);
  let id = base;
  for (let n = 2; used.has(id); n += 1) id = `${base}-${n}`;
  return id;
}

export async function createFrame({ id, ...data }: CreateFrameBody): Promise<Frame> {
  try {
    return await prisma.frame.create({ data: { ...data, id: id ?? (await availableId(data.name)) } });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      throw conflict("Kode frame ini sudah dipakai. Gunakan kode lain.");
    }
    throw e;
  }
}

export async function updateFrame(id: string, data: UpdateFrameBody): Promise<Frame> {
  const exists = await prisma.frame.findUnique({ where: { id } });
  if (!exists) throw notFound("Frame tidak ditemukan.");
  return prisma.frame.update({ where: { id }, data });
}

export async function listActiveFrames() {
  return prisma.frame.findMany({ where: { isActive: true } });
}

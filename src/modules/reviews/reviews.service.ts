import type { Prisma, Review } from "../../generated/prisma/client.js";
import { prisma } from "../../shared/prisma.js";
import { badRequest } from "../../shared/errors.js";
import { pageInfo } from "../../shared/query.js";
import type { CreateReviewBody, ListReviewsQuery } from "./reviews.schema.js";

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");

export const serializeReview = (r: Review) => ({
  id: r.id,
  name: r.name,
  initials: initials(r.name),
  city: r.city ?? "",
  product: r.product,
  frameId: r.frameId,
  rating: r.rating,
  quote: r.quote,
  createdAt: r.createdAt.toISOString().slice(0, 10),
});

export async function listReviews(q: ListReviewsQuery) {
  const where: Prisma.ReviewWhereInput = q.frameId ? { frameId: q.frameId } : {};
  const [items, total, groups] = await prisma.$transaction([
    prisma.review.findMany({ where, orderBy: { createdAt: "desc" }, skip: (q.page - 1) * q.limit, take: q.limit }),
    prisma.review.count({ where }),
    prisma.review.groupBy({ by: ["rating"], where, _count: { _all: true }, orderBy: { rating: "desc" } }),
  ]);
  const countOf = (g: (typeof groups)[number]) => (g._count as { _all: number })._all;
  const counts = new Map(groups.map((g) => [g.rating, countOf(g)]));
  const sum = groups.reduce((s, g) => s + g.rating * countOf(g), 0);
  return {
    items: items.map(serializeReview),
    summary: {
      average: total ? Math.round((sum / total) * 10) / 10 : null,
      count: total,
      distribution: [5, 4, 3, 2, 1].map((star) => ({
        star,
        percent: total ? Math.round(((counts.get(star) ?? 0) / total) * 100) : 0,
      })),
    },
    pagination: pageInfo(q.page, q.limit, total),
  };
}

export async function createReview(userId: string, body: CreateReviewBody) {
  let product = body.product;
  if (body.frameId) {
    const frame = await prisma.frame.findUnique({ where: { id: body.frameId } });
    if (!frame) throw badRequest("Frame tidak ditemukan.");
    product = frame.name;
  }
  if (!product) throw badRequest("Isi frameId atau nama produk.");

  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  const review = await prisma.review.create({
    data: {
      userId: user.id,
      frameId: body.frameId ?? null,
      name: user.name || (user.email ?? "Pelanggan").split("@")[0]!,
      city: body.city || null,
      product,
      rating: body.rating,
      quote: body.quote,
    },
  });
  return serializeReview(review);
}

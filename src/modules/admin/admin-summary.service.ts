import { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../shared/prisma.js";
import { countByStage } from "./admin-orders.service.js";
import type { SummaryQuery } from "./admin.schema.js";

const WIB_OFFSET_MS = 7 * 60 * 60_000;
const DAY_MS = 24 * 60 * 60_000;
const FORMAT = { day: "YYYY-MM-DD", month: "YYYY-MM", year: "YYYY" } as const;

type Bucket = { key: string; frameLens: number; lensOnly: number; frameOnly: number; revenue: number };

function chartKeys(range: SummaryQuery["chart"], firstYear: number): { unit: keyof typeof FORMAT; keys: string[] } {
  const now = new Date(Date.now() + WIB_OFFSET_MS);
  const year = now.getUTCFullYear();
  if (range === "12m") {
    const keys = Array.from({ length: 12 }, (_, i) =>
      new Date(Date.UTC(year, now.getUTCMonth() - 11 + i, 1)).toISOString().slice(0, 7),
    );
    return { unit: "month", keys };
  }
  if (range === "all") {
    return { unit: "year", keys: Array.from({ length: year - firstYear + 1 }, (_, i) => String(firstYear + i)) };
  }
  const days = range === "7d" ? 7 : 30;
  const keys = Array.from({ length: days }, (_, i) =>
    new Date(now.getTime() - (days - 1 - i) * DAY_MS).toISOString().slice(0, 10),
  );
  return { unit: "day", keys };
}

async function chart(range: SummaryQuery["chart"]): Promise<Bucket[]> {
  const sold: Prisma.OrderWhereInput = { paidAt: { not: null }, status: { not: "CANCELLED" } };
  const first = await prisma.order.findFirst({ where: sold, orderBy: { createdAt: "asc" }, select: { createdAt: true } });
  const firstYear = new Date((first?.createdAt.getTime() ?? Date.now()) + WIB_OFFSET_MS).getUTCFullYear();
  const { unit, keys } = chartKeys(range, firstYear);
  const rows = await prisma.$queryRaw<Bucket[]>(Prisma.sql`
    SELECT key,
           (COUNT(*) FILTER (WHERE type = 'FRAME_LENS'))::int AS "frameLens",
           (COUNT(*) FILTER (WHERE type = 'LENS_ONLY'))::int AS "lensOnly",
           (COUNT(*) FILTER (WHERE type = 'FRAME_ONLY'))::int AS "frameOnly",
           SUM(total)::float8 AS revenue
    FROM (
      SELECT to_char("createdAt" + interval '7 hours', ${FORMAT[unit]}) AS key, type, total
      FROM "Order"
      WHERE "paidAt" IS NOT NULL AND status <> 'CANCELLED'
    ) sold
    WHERE key >= ${keys[0]!}
    GROUP BY key`);
  const byKey = new Map(rows.map((r) => [r.key, r]));
  return keys.map((key) => byKey.get(key) ?? { key, frameLens: 0, lensOnly: 0, frameOnly: 0, revenue: 0 });
}

export async function getSummary(q: SummaryQuery) {
  const createdAt = { gte: q.from, lte: q.to };
  const [period, allTime, sold, bars] = await Promise.all([
    countByStage({ createdAt }),
    countByStage(),
    prisma.order.aggregate({
      where: { createdAt, paidAt: { not: null }, status: { not: "CANCELLED" } },
      _count: true,
      _sum: { total: true },
    }),
    chart(q.chart),
  ]);
  return {
    period: {
      orders: sold._count,
      revenue: sold._sum.total ?? 0,
      toProcess: period["perlu-dicek"] + period.revisi + period["sedang-dibuat"],
      ready: period.siap,
    },
    tasks: {
      "perlu-dicek": allTime["perlu-dicek"],
      revisi: allTime.revisi,
      "sedang-dibuat": allTime["sedang-dibuat"],
      siap: allTime.siap,
    },
    chart: bars,
  };
}

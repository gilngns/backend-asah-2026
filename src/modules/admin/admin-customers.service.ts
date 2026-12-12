import type { Prisma } from "../../generated/prisma/client.js";
import { badRequest, conflict } from "../../shared/errors.js";
import { prisma } from "../../shared/prisma.js";
import { pageInfo } from "../../shared/query.js";
import type { CreateCustomerBody, ListCustomersQuery } from "./admin.schema.js";

const WIB_OFFSET_MS = 7 * 60 * 60_000;

export function searchDigits(q: string | undefined) {
  if (!q || /[a-z]/i.test(q)) return "";
  const digits = q.replace(/\D/g, "").replace(/^62/, "0");
  return digits.length >= 3 ? digits : "";
}

function startOfMonth() {
  const now = new Date(Date.now() + WIB_OFFSET_MS);
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1) - WIB_OFFSET_MS);
}

export async function listCustomers(q: ListCustomersQuery) {
  const digits = searchDigits(q.q);
  const everyone: Prisma.UserWhereInput = { role: "CUSTOMER" };
  const where: Prisma.UserWhereInput = {
    ...everyone,
    ...(q.q && {
      OR: [
        { name: { contains: q.q, mode: "insensitive" } },
        { email: { contains: q.q, mode: "insensitive" } },
        ...(digits ? [{ phone: { contains: digits } }] : []),
      ],
    }),
  };
  const [users, found, total, activeThisMonth, repeat] = await Promise.all([
    prisma.user.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      skip: (q.page - 1) * q.limit,
      take: q.limit,
    }),
    prisma.user.count({ where }),
    prisma.user.count({ where: everyone }),
    prisma.user.count({
      where: { ...everyone, orders: { some: { createdAt: { gte: startOfMonth() }, status: { not: "CANCELLED" } } } },
    }),
    prisma.order.groupBy({
      by: ["userId"],
      where: { status: { not: "CANCELLED" }, user: everyone },
      having: { userId: { _count: { gt: 1 } } },
    }),
  ]);
  const history = await prisma.order.groupBy({
    by: ["userId"],
    where: { userId: { in: users.map((u) => u.id) }, status: { not: "CANCELLED" } },
    _count: true,
    _max: { createdAt: true },
  });
  const byUser = new Map(history.map((h) => [h.userId, h]));
  return {
    items: users.map((u) => ({
      id: u.id,
      name: u.name ?? u.email,
      phone: u.phone,
      email: u.email,
      hasAccount: u.email !== null,
      orderCount: byUser.get(u.id)?._count ?? 0,
      lastOrderAt: byUser.get(u.id)?._max.createdAt ?? null,
      createdAt: u.createdAt,
    })),
    stats: { total, activeThisMonth, newCustomers: total - repeat.length },
    pagination: pageInfo(q.page, q.limit, found),
  };
}

export async function createCustomer({ name, phone }: CreateCustomerBody) {
  if (await prisma.user.findFirst({ where: { phone, role: "CUSTOMER" } })) throw conflict("Nomor ini sudah terdaftar.");
  const user = await prisma.user.create({ data: { name, phone } });
  return { id: user.id, name, phone, email: null, hasAccount: false, orderCount: 0, lastOrderAt: null, createdAt: user.createdAt };
}

export async function resolveStoreCustomer(customerId?: string, customer?: CreateCustomerBody) {
  if (customerId) {
    const user = await prisma.user.findFirst({ where: { id: customerId, role: "CUSTOMER" } });
    if (!user) throw badRequest("Pelanggan tidak ditemukan.");
    return user.id;
  }
  if (!customer) throw badRequest("Isi data pembeli: `customerId`, atau `customer` berisi nama dan nomor WhatsApp.");
  const known = await prisma.user.findFirst({
    where: { email: null, phone: customer.phone, name: { equals: customer.name, mode: "insensitive" } },
  });
  return known?.id ?? (await prisma.user.create({ data: customer })).id;
}

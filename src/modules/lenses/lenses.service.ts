import { prisma } from "../../shared/prisma.js";

export async function listLenses() {
  const lenses = await prisma.lens.findMany({ where: { isActive: true }, orderBy: { sortOrder: "asc" } });
  return {
    items: lenses.map((l) => ({
      id: l.id,
      name: l.name,
      badge: l.badge,
      description: l.description,
      suitable: l.suitable,
      icon: l.icon,
      tone: l.tone,
      price: l.price,
      startingPrice: l.startingPrice,
    })),
  };
}

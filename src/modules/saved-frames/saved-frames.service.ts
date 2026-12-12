import type { SavedFrame } from "../../generated/prisma/client.js";
import { prisma } from "../../shared/prisma.js";
import { notFound } from "../../shared/errors.js";
import { serializeFrame } from "../frames/frames.service.js";

export type SavedFrameKind = SavedFrame["kind"];

export async function listSavedFrames(userId: string, kind: SavedFrameKind) {
  const rows = await prisma.savedFrame.findMany({
    where: { userId, kind, frame: { isActive: true } },
    orderBy: [{ createdAt: "asc" }, { frameId: "asc" }],
    include: { frame: true },
  });
  const items = rows.map((r) => serializeFrame(r.frame));
  return { items, count: items.length, totalPrice: items.reduce((sum, f) => sum + f.price, 0) };
}

export async function addSavedFrame(userId: string, kind: SavedFrameKind, frameId: string) {
  const frame = await prisma.frame.findFirst({ where: { id: frameId, isActive: true } });
  if (!frame) throw notFound("Frame tidak ditemukan.");
  const { count } = await prisma.savedFrame.createMany({ data: [{ userId, kind, frameId }], skipDuplicates: true });
  return { added: count > 0, ...(await listSavedFrames(userId, kind)) };
}

export async function syncSavedFrames(userId: string, kind: SavedFrameKind, frameIds: string[]) {
  const frames = await prisma.frame.findMany({ where: { id: { in: frameIds }, isActive: true }, select: { id: true } });
  await prisma.savedFrame.createMany({
    data: frames.map((f) => ({ userId, kind, frameId: f.id })),
    skipDuplicates: true,
  });
  return listSavedFrames(userId, kind);
}

export async function removeSavedFrame(userId: string, kind: SavedFrameKind, frameId: string) {
  await prisma.savedFrame.deleteMany({ where: { userId, kind, frameId } });
  return listSavedFrames(userId, kind);
}

export async function clearSavedFrames(userId: string, kind: SavedFrameKind) {
  await prisma.savedFrame.deleteMany({ where: { userId, kind } });
  return listSavedFrames(userId, kind);
}

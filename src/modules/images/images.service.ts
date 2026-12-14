import { ai, type UploadedImage } from "../../integrations/ai-service.js";
import { prisma } from "../../shared/prisma.js";
import { AppError, notFound } from "../../shared/errors.js";

function detectType(b: Buffer) {
  if (b.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return "image/jpeg";
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP") return "image/webp";
  return null;
}

export async function saveImage(buffer: Buffer, origin: string) {
  const mimeType = detectType(buffer);
  if (!mimeType) throw new AppError(415, "unsupported_media_type", "Format gambar harus JPG, PNG, atau WEBP.");
  const image = await prisma.image.create({
    data: { mimeType, size: buffer.length, data: new Uint8Array(buffer) },
    select: { id: true, mimeType: true, size: true },
  });
  return { ...image, url: `${origin}/api/images/${image.id}` };
}

export const createTryOnAsset = async (file: UploadedImage, origin: string) => saveImage(await ai.tryOnAsset(file), origin);

export async function getImage(id: string) {
  const image = await prisma.image.findUnique({ where: { id } });
  if (!image) throw notFound("Gambar tidak ditemukan.");
  return image;
}

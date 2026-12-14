import "dotenv/config";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import bcrypt from "bcryptjs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

type SeedFrame = {
  id: string;
  name: string;
  description: string;
  category: string;
  material: string;
  faceShapes: string[];
  size: string;
  price: number;
  image: string;
  weight?: string;
  shape?: string;
  color?: string;
  gallery?: { label: string; src: string }[];
};

type SeedReview = {
  name: string;
  city: string;
  product: string;
  rating: number;
  quote: string;
  createdAt: string;
};

const STYLE_BY_ID: Record<string, string> = {
  "kalimaya-2210-tortoise": "cat_eye",
  "samudra-round-gold": "round",
  "arjuna-classic-black": "wayfarer",
  "sekar-butterfly-tortoise": "cat_eye",
  "kudus-titanium-light": "rimless",
  "kalimaya-honey-demi": "wayfarer",
};

const LENSES = [
  {
    id: "single_vision",
    name: "Single Vision Standar",
    badge: "DASAR",
    description: "Lensa satu fokus untuk kebutuhan penglihatan harian.",
    suitable: "Jauh / Dekat • Standar CR-39",
    icon: "eye",
    tone: "mint",
    price: 0,
    startingPrice: 150000,
    sortOrder: 1,
  },
  {
    id: "blue_light",
    name: "Anti-Radiasi Blue Light",
    badge: "REKOMENDASI",
    description: "Lensa dengan filter cahaya biru untuk aktivitas digital.",
    suitable: "Layar & Laptop • UV420",
    icon: "devices",
    tone: "mint",
    price: 180000,
    startingPrice: 330000,
    sortOrder: 2,
  },
  {
    id: "photochromic",
    name: "Photochromic",
    badge: "TRANSISI",
    description: "Bening di dalam ruangan dan menggelap saat terkena UV.",
    suitable: "Luar & Dalam Ruang • Adaptif",
    icon: "sun",
    tone: "amber",
    price: 250000,
    startingPrice: 400000,
    sortOrder: 3,
  },
];

function load<T>(name: string): T {
  return JSON.parse(readFileSync(join(import.meta.dirname, "data", name), "utf8")) as T;
}

async function main() {
  const frames = load<SeedFrame[]>("frames.json");
  if ((await prisma.frame.count()) === 0) {
    for (const f of frames) {
      const data = {
        name: f.name,
        description: f.description,
        category: f.category,
        material: f.material,
        faceShapes: f.faceShapes,
        size: f.size,
        price: f.price,
        image: f.image,
        weight: f.weight ?? null,
        shape: f.shape ?? null,
        style: STYLE_BY_ID[f.id] ?? "rectangle",
        color: f.color ?? null,
        gallery: f.gallery ?? [],
      };
      await prisma.frame.create({ data: { id: f.id, ...data } });
    }
  }

  for (const l of LENSES) {
    await prisma.lens.upsert({ where: { id: l.id }, create: l, update: {} });
  }

  if ((await prisma.review.count()) === 0) {
    const reviews = load<SeedReview[]>("reviews.json");
    const saved = await prisma.frame.findMany({ select: { id: true, name: true } });
    const byName = new Map(saved.map((f) => [f.name.toLowerCase(), f.id]));
    await prisma.review.createMany({
      data: reviews.map((r) => ({
        name: r.name,
        city: r.city,
        product: r.product,
        rating: r.rating,
        quote: r.quote,
        createdAt: new Date(r.createdAt),
        frameId: [...byName.entries()].find(([n]) => n.startsWith(r.product.toLowerCase()))?.[1] ?? null,
      })),
    });
  }

  const adminEmail = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
  const adminPassword = process.env.SEED_ADMIN_PASSWORD;
  if (adminEmail && adminPassword) {
    await prisma.user.upsert({
      where: { email: adminEmail },
      create: { email: adminEmail, name: "Admin", role: "ADMIN", passwordHash: await bcrypt.hash(adminPassword, 10) },
      update: { role: "ADMIN" },
    });
  }

  console.log(`Seed selesai: ${await prisma.frame.count()} frame, ${await prisma.lens.count()} lensa.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());

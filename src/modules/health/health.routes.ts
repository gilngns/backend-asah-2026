import { Router } from "express";
import { prisma } from "../../shared/prisma.js";
import { ai } from "../../integrations/ai-service.js";

export const healthRouter = Router();

healthRouter.get("/", async (_req, res) => {
  const [db, aiStatus] = await Promise.allSettled([prisma.$queryRaw`SELECT 1`, ai.health()]);
  res.json({
    status: "ok",
    database: db.status === "fulfilled" ? "ok" : "error",
    ai: aiStatus.status === "fulfilled" ? { ...aiStatus.value, status: "ok" } : { status: "unreachable" },
  });
});

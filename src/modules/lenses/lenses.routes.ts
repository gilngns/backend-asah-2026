import { Router } from "express";
import { listLenses } from "./lenses.service.js";

export const lensesRouter = Router();

lensesRouter.get("/", async (_req, res) => {
  res.json(await listLenses());
});

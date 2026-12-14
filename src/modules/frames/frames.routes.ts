import { Router } from "express";
import { requireAdmin, requireAuth } from "../../shared/middleware/auth.js";
import { createFrameBody, listFramesQuery, updateFrameBody } from "./frames.schema.js";
import { createFrame, getFrameDetail, getFrameFilters, listFrames, serializeFrame, updateFrame } from "./frames.service.js";

export const framesRouter = Router();

framesRouter.get("/", async (req, res) => {
  res.json(await listFrames(listFramesQuery.parse(req.query)));
});

framesRouter.get("/filters", async (_req, res) => {
  res.json(await getFrameFilters());
});

framesRouter.get("/:id", async (req, res) => {
  res.json(await getFrameDetail(req.params.id));
});

framesRouter.post("/", requireAuth, requireAdmin, async (req, res) => {
  res.status(201).json(serializeFrame(await createFrame(createFrameBody.parse(req.body))));
});

framesRouter.patch("/:id", requireAuth, requireAdmin, async (req, res) => {
  res.json(serializeFrame(await updateFrame(req.params.id, updateFrameBody.parse(req.body))));
});

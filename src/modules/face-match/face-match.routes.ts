import { Router } from "express";
import { aiLimiter } from "../../shared/middleware/rate-limit.js";
import { imageUpload, requireFile } from "../../shared/middleware/upload.js";
import { analyzeQuery, recommendBody } from "./face-match.schema.js";
import { analyzeFace, recommendForShape } from "./face-match.service.js";

export const faceMatchRouter = Router();
faceMatchRouter.use(aiLimiter);

faceMatchRouter.post("/", imageUpload, async (req, res) => {
  const file = requireFile(req.file);
  const { explain } = analyzeQuery.parse(req.query);
  res.json(await analyzeFace(file, explain));
});

faceMatchRouter.post("/recommend", async (req, res) => {
  const { shape, explain } = recommendBody.parse(req.body);
  res.json(await recommendForShape(shape, explain));
});

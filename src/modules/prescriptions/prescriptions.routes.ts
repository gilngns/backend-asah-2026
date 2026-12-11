import { Router } from "express";
import { aiLimiter } from "../../shared/middleware/rate-limit.js";
import { imageUpload, requireFile } from "../../shared/middleware/upload.js";
import { readPrescription } from "./prescriptions.service.js";

export const prescriptionsRouter = Router();

prescriptionsRouter.post("/ocr", aiLimiter, imageUpload, async (req, res) => {
  res.json(await readPrescription(requireFile(req.file)));
});

import { Router } from "express";
import { createLimiter } from "../../shared/middleware/rate-limit.js";
import { chatBody } from "./chat.schema.js";
import { askShop } from "./chat.service.js";

const chatLimiter = createLimiter({
  windowMs: 60_000,
  limit: 20,
  message: "Pertanyaannya terlalu cepat. Tunggu sebentar, ya.",
});

export const chatRouter = Router();

chatRouter.post("/", chatLimiter, async (req, res) => {
  res.json(await askShop(chatBody.parse(req.body)));
});

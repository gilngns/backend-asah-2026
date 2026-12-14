import { Router } from "express";
import { getImage } from "./images.service.js";

export const imagesRouter = Router();

imagesRouter.get("/:id", async (req, res) => {
  const image = await getImage(req.params.id);
  res.set({
    "Content-Type": image.mimeType,
    "Cache-Control": "public, max-age=31536000, immutable",
    "Access-Control-Allow-Origin": "*",
    "Cross-Origin-Resource-Policy": "cross-origin",
  });
  res.send(Buffer.from(image.data));
});

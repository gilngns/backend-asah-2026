import { Router } from "express";
import { requireAuth } from "../../shared/middleware/auth.js";
import { addSavedFrameBody, syncSavedFramesBody } from "./saved-frames.schema.js";
import {
  addSavedFrame,
  clearSavedFrames,
  listSavedFrames,
  removeSavedFrame,
  syncSavedFrames,
  type SavedFrameKind,
} from "./saved-frames.service.js";

function createSavedFramesRouter(kind: SavedFrameKind) {
  const router = Router();
  router.use(requireAuth);

  router.get("/", async (req, res) => {
    res.json(await listSavedFrames(req.user!.id, kind));
  });

  router.post("/", async (req, res) => {
    const { frameId } = addSavedFrameBody.parse(req.body);
    const result = await addSavedFrame(req.user!.id, kind, frameId);
    res.status(result.added ? 201 : 200).json(result);
  });

  router.post("/sync", async (req, res) => {
    const { frameIds } = syncSavedFramesBody.parse(req.body);
    res.json(await syncSavedFrames(req.user!.id, kind, frameIds));
  });

  router.delete("/", async (req, res) => {
    res.json(await clearSavedFrames(req.user!.id, kind));
  });

  router.delete("/:frameId", async (req, res) => {
    res.json(await removeSavedFrame(req.user!.id, kind, req.params.frameId));
  });

  return router;
}

export const cartRouter = createSavedFramesRouter("CART");
export const favoritesRouter = createSavedFramesRouter("FAVORITE");

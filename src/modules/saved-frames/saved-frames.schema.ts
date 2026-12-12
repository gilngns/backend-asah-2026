import { z } from "zod";

const frameId = z.string().trim().min(1).max(200);

export const addSavedFrameBody = z.object({ frameId });

export const syncSavedFramesBody = z.object({ frameIds: z.array(frameId).max(100) });

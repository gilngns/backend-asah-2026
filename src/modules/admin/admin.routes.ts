import { Router, type Request } from "express";
import { requireAdmin, requireAuth } from "../../shared/middleware/auth.js";
import { imageUpload, requireFile } from "../../shared/middleware/upload.js";
import { createFrameBody, updateFrameBody } from "../frames/frames.schema.js";
import { createTryOnAsset, saveImage } from "../images/images.service.js";
import { createCustomer, listCustomers } from "./admin-customers.service.js";
import {
  createAdminFrame,
  deleteAdminFrame,
  getAdminFrame,
  getFrameOptions,
  listAdminFrames,
  updateAdminFrame,
} from "./admin-frames.service.js";
import { createStoreOrder, getAdminOrder, listAdminOrders, updateLab, updateStage } from "./admin-orders.service.js";
import { getSummary } from "./admin-summary.service.js";
import {
  createCustomerBody,
  createStoreOrderBody,
  listAdminFramesQuery,
  listAdminOrdersQuery,
  listCustomersQuery,
  summaryQuery,
  updateLabBody,
  updateStageBody,
} from "./admin.schema.js";

export const adminRouter = Router();
adminRouter.use(requireAuth, requireAdmin);

const origin = (req: Request) => `${req.protocol}://${req.get("host")}`;

adminRouter.get("/summary", async (req, res) => {
  res.json(await getSummary(summaryQuery.parse(req.query)));
});

adminRouter.get("/orders", async (req, res) => {
  res.json(await listAdminOrders(listAdminOrdersQuery.parse(req.query)));
});

adminRouter.post("/orders", async (req, res) => {
  res.status(201).json(await createStoreOrder(createStoreOrderBody.parse(req.body)));
});

adminRouter.get("/orders/:id", async (req, res) => {
  res.json(await getAdminOrder(req.params.id));
});

adminRouter.patch("/orders/:id/stage", async (req, res) => {
  res.json(await updateStage(req.params.id, updateStageBody.parse(req.body)));
});

adminRouter.patch("/orders/:id/lab", async (req, res) => {
  res.json(await updateLab(req.params.id, updateLabBody.parse(req.body)));
});

adminRouter.get("/customers", async (req, res) => {
  res.json(await listCustomers(listCustomersQuery.parse(req.query)));
});

adminRouter.post("/customers", async (req, res) => {
  res.status(201).json(await createCustomer(createCustomerBody.parse(req.body)));
});

adminRouter.get("/frames", async (req, res) => {
  res.json(await listAdminFrames(listAdminFramesQuery.parse(req.query)));
});

adminRouter.get("/frames/options", async (_req, res) => {
  res.json(await getFrameOptions());
});

adminRouter.get("/frames/:id", async (req, res) => {
  res.json(await getAdminFrame(req.params.id));
});

adminRouter.post("/frames", async (req, res) => {
  res.status(201).json(await createAdminFrame(createFrameBody.parse(req.body)));
});

adminRouter.patch("/frames/:id", async (req, res) => {
  res.json(await updateAdminFrame(req.params.id, updateFrameBody.parse(req.body)));
});

adminRouter.delete("/frames/:id", async (req, res) => {
  res.json(await deleteAdminFrame(req.params.id));
});

adminRouter.post("/images", imageUpload, async (req, res) => {
  res.status(201).json(await saveImage(requireFile(req.file).buffer, origin(req)));
});

adminRouter.post("/images/try-on", imageUpload, async (req, res) => {
  res.status(201).json(await createTryOnAsset(requireFile(req.file), origin(req)));
});

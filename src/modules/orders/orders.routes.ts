import { Router } from "express";
import { requireAdmin, requireAuth } from "../../shared/middleware/auth.js";
import { createOrderBody, listOrdersQuery, updateStatusBody } from "./orders.schema.js";
import { cancelOrder, createOrder, getOrder, getPayment, listOrders, payOrder, updateOrderStatus } from "./orders.service.js";

export const ordersRouter = Router();
ordersRouter.use(requireAuth);

ordersRouter.post("/", async (req, res) => {
  res.status(201).json(await createOrder(req.user!.id, createOrderBody.parse(req.body)));
});

ordersRouter.get("/", async (req, res) => {
  const { all } = listOrdersQuery.parse(req.query);
  res.json(await listOrders(req.user!, all));
});

ordersRouter.get("/:id", async (req, res) => {
  res.json(await getOrder(req.params.id, req.user!));
});

ordersRouter.get("/:id/payment", async (req, res) => {
  res.json(await getPayment(req.params.id, req.user!));
});

ordersRouter.post("/:id/pay", async (req, res) => {
  res.json(await payOrder(req.params.id, req.user!));
});

ordersRouter.post("/:id/cancel", async (req, res) => {
  res.json(await cancelOrder(req.params.id, req.user!));
});

ordersRouter.patch("/:id/status", requireAdmin, async (req, res) => {
  const { status } = updateStatusBody.parse(req.body);
  res.json(await updateOrderStatus(req.params.id, req.user!, status));
});

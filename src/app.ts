import express from "express";
import cors from "cors";
import helmet from "helmet";
import { config } from "./config.js";
import { errorHandler, notFoundHandler } from "./shared/middleware/error.js";
import { adminRouter } from "./modules/admin/admin.routes.js";
import { authRouter } from "./modules/auth/auth.routes.js";
import { chatRouter } from "./modules/chat/chat.routes.js";
import { faceMatchRouter } from "./modules/face-match/face-match.routes.js";
import { framesRouter } from "./modules/frames/frames.routes.js";
import { healthRouter } from "./modules/health/health.routes.js";
import { imagesRouter } from "./modules/images/images.routes.js";
import { lensesRouter } from "./modules/lenses/lenses.routes.js";
import { ordersRouter } from "./modules/orders/orders.routes.js";
import { prescriptionsRouter } from "./modules/prescriptions/prescriptions.routes.js";
import { reviewsRouter } from "./modules/reviews/reviews.routes.js";
import { cartRouter, favoritesRouter } from "./modules/saved-frames/saved-frames.routes.js";

export function createApp() {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);
  app.use(helmet());
  app.use(cors({ origin: config.corsOrigins, allowedHeaders: ["Content-Type", "Authorization"] }));
  app.use(express.json({ limit: "100kb" }));

  app.use("/api/health", healthRouter);
  app.use("/api/auth", authRouter);
  app.use("/api/admin", adminRouter);
  app.use("/api/frames", framesRouter);
  app.use("/api/images", imagesRouter);
  app.use("/api/lenses", lensesRouter);
  app.use("/api/cart", cartRouter);
  app.use("/api/favorites", favoritesRouter);
  app.use("/api/orders", ordersRouter);
  app.use("/api/reviews", reviewsRouter);
  app.use("/api/face-match", faceMatchRouter);
  app.use("/api/prescriptions", prescriptionsRouter);
  app.use("/api/chat", chatRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
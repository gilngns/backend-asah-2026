import { Router } from "express";
import { requireAuth } from "../../shared/middleware/auth.js";
import { createReviewBody, listReviewsQuery } from "./reviews.schema.js";
import { createReview, listReviews } from "./reviews.service.js";

export const reviewsRouter = Router();

reviewsRouter.get("/", async (req, res) => {
  res.json(await listReviews(listReviewsQuery.parse(req.query)));
});

reviewsRouter.post("/", requireAuth, async (req, res) => {
  res.status(201).json(await createReview(req.user!.id, createReviewBody.parse(req.body)));
});

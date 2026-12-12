import { Router } from "express";
import { config } from "../../config.js";
import { requireAuth } from "../../shared/middleware/auth.js";
import { createLimiter } from "../../shared/middleware/rate-limit.js";
import { forgotPasswordBody, loginBody, registerBody, resetPasswordBody, updateProfileBody, verifyOtpBody } from "./auth.schema.js";
import { getCurrentUser, login, register, requestPasswordReset, resetPassword, updateProfile, verifyResetOtp } from "./auth.service.js";

export const authRouter = Router();

authRouter.use(
  createLimiter({
    windowMs: 15 * 60_000,
    limit: config.env === "test" ? 1000 : 30,
    message: "Terlalu banyak percobaan. Coba lagi nanti.",
    skipGet: true,
  }),
);

authRouter.post("/register", async (req, res) => {
  res.status(201).json(await register(registerBody.parse(req.body)));
});

authRouter.post("/login", async (req, res) => {
  res.json(await login(loginBody.parse(req.body)));
});

authRouter.get("/me", requireAuth, async (req, res) => {
  res.json(await getCurrentUser(req.user!.id));
});

authRouter.patch("/me", requireAuth, async (req, res) => {
  res.json(await updateProfile(req.user!.id, updateProfileBody.parse(req.body)));
});

authRouter.post("/forgot-password", async (req, res) => {
  const { email } = forgotPasswordBody.parse(req.body);
  res.json(await requestPasswordReset(email));
});

authRouter.post("/verify-otp", async (req, res) => {
  const { email, otp } = verifyOtpBody.parse(req.body);
  res.json(await verifyResetOtp(email, otp));
});

authRouter.post("/reset-password", async (req, res) => {
  const { token, password } = resetPasswordBody.parse(req.body);
  res.json(await resetPassword(token, password));
});

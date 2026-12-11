import type { RequestHandler } from "express";
import jwt from "jsonwebtoken";
import { config } from "../../config.js";
import { forbidden, unauthorized } from "../errors.js";

export type AuthUser = { id: string; role: "CUSTOMER" | "ADMIN" };

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export function signToken(user: AuthUser): string {
  return jwt.sign({ role: user.role }, config.jwtSecret, {
    subject: user.id,
    expiresIn: config.jwtExpiresIn as jwt.SignOptions["expiresIn"],
  });
}

function readUser(header: string | undefined): AuthUser | null {
  if (!header?.startsWith("Bearer ")) return null;
  try {
    const payload = jwt.verify(header.slice(7), config.jwtSecret) as jwt.JwtPayload;
    if (!payload.sub) return null;
    return { id: payload.sub, role: payload.role === "ADMIN" ? "ADMIN" : "CUSTOMER" };
  } catch {
    return null;
  }
}

export const requireAuth: RequestHandler = (req, _res, next) => {
  const user = readUser(req.headers.authorization);
  if (!user) return next(unauthorized());
  req.user = user;
  next();
};

export const optionalAuth: RequestHandler = (req, _res, next) => {
  req.user = readUser(req.headers.authorization) ?? undefined;
  next();
};

export const requireAdmin: RequestHandler = (req, _res, next) => {
  if (!req.user) return next(unauthorized());
  if (req.user.role !== "ADMIN") return next(forbidden());
  next();
};

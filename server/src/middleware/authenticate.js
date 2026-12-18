import jwt from "jsonwebtoken";
import { getJwtSecret } from "../config/env.js";
import AppError from "../utils/AppError.js";

export default function authenticate(req, _res, next) {
  const authorization = req.get("authorization");
  const [scheme, token] = authorization?.split(" ") ?? [];

  if (scheme !== "Bearer" || !token) {
    return next(new AppError(401, "UNAUTHORIZED", "Authentication is required"));
  }

  try {
    const payload = jwt.verify(token, getJwtSecret());
    if (
      typeof payload !== "object" ||
      typeof payload.sub !== "string" ||
      !["admin", "member"].includes(payload.role)
    ) {
      throw new Error("Invalid token claims");
    }

    req.user = { id: payload.sub, role: payload.role };
    return next();
  } catch {
    return next(new AppError(401, "UNAUTHORIZED", "The access token is invalid or expired"));
  }
}

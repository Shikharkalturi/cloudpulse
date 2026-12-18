import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import AppError from "../utils/AppError.js";

export default function requireWebhookKey(req, _res, next) {
  const expected = process.env.DEPLOYMENT_WEBHOOK_API_KEY;
  const provided = req.get("x-api-key");

  if (!expected || !z.string().min(32).safeParse(expected).success) {
    return next(new AppError(503, "WEBHOOK_NOT_CONFIGURED", "Deployment webhook is not configured"));
  }

  if (!provided) {
    return next(new AppError(401, "UNAUTHORIZED", "A valid webhook API key is required"));
  }

  const providedBuffer = Buffer.from(provided);
  const expectedBuffer = Buffer.from(expected);
  if (
    providedBuffer.length !== expectedBuffer.length ||
    !timingSafeEqual(providedBuffer, expectedBuffer)
  ) {
    return next(new AppError(401, "UNAUTHORIZED", "A valid webhook API key is required"));
  }

  return next();
}

import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { ZodError } from "zod";
import logger from "../config/logger.js";
import AppError from "../utils/AppError.js";

export function notFoundHandler(req, res, next) {
  next(new AppError(404, "NOT_FOUND", `Route ${req.method} ${req.path} was not found`));
}

export default function errorHandler(error, req, res, _next) {
  let statusCode = error.statusCode || 500;
  let code = error.code || "INTERNAL_SERVER_ERROR";
  let message = statusCode === 500 ? "An unexpected error occurred" : error.message;
  let details = error.details;

  if (error?.type === "entity.parse.failed") {
    statusCode = 400;
    code = "INVALID_JSON";
    message = "Request body contains invalid JSON";
  } else if (error?.type === "entity.too.large") {
    statusCode = 413;
    code = "PAYLOAD_TOO_LARGE";
    message = "Request body exceeds the allowed size";
  } else if (error instanceof ZodError) {
    statusCode = 400;
    code = "VALIDATION_ERROR";
    message = "Request validation failed";
    details = error.issues;
  } else if (error instanceof mongoose.Error.ValidationError || error instanceof mongoose.Error.CastError) {
    statusCode = 400;
    code = "VALIDATION_ERROR";
    message = "Request validation failed";
  } else if (error?.code === 11000) {
    statusCode = 409;
    code = "CONFLICT";
    message = "A record with the provided unique value already exists";
  } else if (!(error instanceof AppError) && statusCode === 500) {
    logger.error({ err: error }, "Unhandled request error");
  }

  const requestId = res.locals.requestId || randomUUID();
  res.status(statusCode).json({
    error: {
      code,
      message,
      ...(details ? { details } : {}),
    },
    requestId,
  });
}

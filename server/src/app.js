import { randomUUID } from "node:crypto";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import pinoHttp from "pino-http";
import mongoose from "mongoose";
import logger from "./config/logger.js";
import authRoutes from "./routes/authRoutes.js";
import serviceRoutes from "./routes/serviceRoutes.js";
import deploymentRoutes from "./routes/deploymentRoutes.js";
import webhookRoutes from "./routes/webhookRoutes.js";
import incidentRoutes from "./routes/incidentRoutes.js";
import costRoutes from "./routes/costRoutes.js";
import metricsRoutes from "./routes/metricsRoutes.js";
import errorHandler, { notFoundHandler } from "./middleware/errorHandler.js";

const app = express();

app.disable("x-powered-by");
app.use((req, res, next) => {
  res.locals.requestId = randomUUID();
  res.setHeader("X-Request-Id", res.locals.requestId);
  next();
});
app.use(
  pinoHttp({
    logger,
    genReqId: (req) => req.res?.locals.requestId || randomUUID(),
    serializers: {
      req: (req) => ({ id: req.id, method: req.method, url: req.url }),
      res: (res) => ({ statusCode: res.statusCode }),
    },
  }),
);
app.use(helmet());
app.use(cors());
app.use(express.json({ limit: "16kb" }));

app.get("/healthz", (_req, res) => {
  const connected = mongoose.connection.readyState === 1;
  res.status(connected ? 200 : 503).json({
    data: { status: connected ? "ok" : "unavailable", database: connected ? "connected" : "disconnected" },
  });
});
app.use("/api/v1/auth", authRoutes);
app.use("/api/v1/services", serviceRoutes);
app.use("/api/v1/deployments", deploymentRoutes);
app.use("/api/v1/webhooks", webhookRoutes);
app.use("/api/v1/incidents", incidentRoutes);
app.use("/api/v1/costs", costRoutes);
app.use("/api/v1/metrics", metricsRoutes);
app.use(notFoundHandler);
app.use(errorHandler);

export default app;

import { z } from "zod";

const configSchema = z.object({
  MONGODB_URI: z.string().min(1, "MONGODB_URI is required"),
  JWT_SECRET: z.string().min(32, "JWT_SECRET must be at least 32 characters"),
  DEPLOYMENT_WEBHOOK_API_KEY: z.string().min(32).optional(),
  COST_ANOMALY_THRESHOLD_PERCENT: z.coerce.number().finite().positive().default(30),
  PORT: z.coerce.number().int().positive().default(3000),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
});

export function loadConfig(env = process.env) {
  return configSchema.parse(env);
}

export function getJwtSecret(env = process.env) {
  return z.string().min(32, "JWT_SECRET must be at least 32 characters").parse(env.JWT_SECRET);
}

export function getCostAnomalyThreshold(env = process.env) {
  return z.coerce.number().finite().positive().default(30).parse(env.COST_ANOMALY_THRESHOLD_PERCENT);
}

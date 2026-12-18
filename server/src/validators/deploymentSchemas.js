import { z } from "zod";

const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, "Invalid ID");
const dateSchema = z.string().datetime({ offset: true }).transform((value) => new Date(value));

export const deploymentIdParamsSchema = z.object({ deploymentId: objectIdSchema }).strict();
export const serviceDeploymentParamsSchema = z.object({ serviceId: objectIdSchema }).strict();

export const createDeploymentSchema = z
  .object({
    environment: z.enum(["dev", "staging", "prod"]),
    version: z.string().trim().min(1).max(200),
    commitSha: z.string().trim().min(1).max(128).optional(),
    externalId: z.string().trim().min(1).max(200).optional(),
    status: z.enum(["started", "succeeded", "failed"]).default("succeeded"),
    startedAt: dateSchema.optional(),
    finishedAt: dateSchema.optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.finishedAt && value.startedAt && value.finishedAt < value.startedAt) {
      context.addIssue({
        code: "custom",
        path: ["finishedAt"],
        message: "finishedAt must be at or after startedAt",
      });
    }
  });

export const createWebhookDeploymentSchema = createDeploymentSchema
  .extend({ serviceId: objectIdSchema })
  .strict();

export const listDeploymentsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    serviceId: objectIdSchema.optional(),
    environment: z.enum(["dev", "staging", "prod"]).optional(),
    status: z.enum(["started", "succeeded", "failed"]).optional(),
    from: dateSchema.optional(),
    to: dateSchema.optional(),
  })
  .strict()
  .refine((value) => !value.from || !value.to || value.from <= value.to, {
    path: ["to"],
    message: "to must be at or after from",
  });

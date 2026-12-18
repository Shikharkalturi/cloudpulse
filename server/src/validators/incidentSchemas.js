import { z } from "zod";

const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, "Invalid ID");
const dateSchema = z.string().datetime({ offset: true }).transform((value) => new Date(value));

export const incidentIdParamsSchema = z.object({ incidentId: objectIdSchema }).strict();

export const createIncidentSchema = z
  .object({
    serviceId: objectIdSchema,
    title: z.string().trim().min(1).max(200),
    description: z.string().trim().max(5000).optional().default(""),
    severity: z.enum(["low", "medium", "high", "critical"]).default("medium"),
  })
  .strict();

export const updateIncidentSchema = z
  .object({
    title: z.string().trim().min(1).max(200).optional(),
    description: z.string().trim().max(5000).optional(),
    severity: z.enum(["low", "medium", "high", "critical"]).optional(),
    status: z.enum(["open", "acknowledged", "resolved"]).optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, "Provide at least one field to update");

export const listIncidentsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    serviceId: objectIdSchema.optional(),
    status: z.enum(["open", "acknowledged", "resolved"]).optional(),
    severity: z.enum(["low", "medium", "high", "critical"]).optional(),
    from: dateSchema.optional(),
    to: dateSchema.optional(),
  })
  .strict()
  .refine((value) => !value.from || !value.to || value.from <= value.to, {
    path: ["to"],
    message: "to must be at or after from",
  });

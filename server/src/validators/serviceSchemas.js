import { z } from "zod";

const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, "Invalid ID");
const repositoryUrlSchema = z
  .string()
  .url()
  .max(2048)
  .refine((value) => ["http:", "https:"].includes(new URL(value).protocol), "Must be an HTTP(S) URL")
  .nullable();

export const serviceIdParamsSchema = z.object({ serviceId: objectIdSchema }).strict();
export const serviceParamsSchema = z.object({ serviceId: objectIdSchema }).strict();

export const createServiceSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    description: z.string().trim().max(2000).optional().default(""),
    repositoryUrl: repositoryUrlSchema.optional().default(null),
  })
  .strict();

export const updateServiceSchema = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    description: z.string().trim().max(2000).optional(),
    repositoryUrl: repositoryUrlSchema.optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, "Provide at least one field to update");

const pagination = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
};

export const listServicesQuerySchema = z
  .object({
    ...pagination,
    active: z.enum(["true", "false"]).optional().transform((value) => value === undefined ? undefined : value === "true"),
    search: z.string().trim().min(1).max(100).optional(),
  })
  .strict();

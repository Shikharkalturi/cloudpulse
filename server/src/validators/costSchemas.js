import { z } from "zod";

const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, "Invalid ID");
const amountSchema = z.coerce
  .number()
  .finite()
  .min(0)
  .refine((value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-8, "Amount may have at most two decimal places");
const costFields = {
  year: z.coerce.number().int().min(2000).max(9999),
  month: z.coerce.number().int().min(1).max(12),
  amount: amountSchema,
  currency: z.string().trim().regex(/^[A-Za-z]{3}$/).transform((value) => value.toUpperCase()),
  category: z.enum(["compute", "storage", "network", "database", "other"]),
};

export const costIdParamsSchema = z.object({ costId: objectIdSchema }).strict();

export const createCostSchema = z
  .object({ serviceId: objectIdSchema, ...costFields })
  .strict();

export const updateCostSchema = z
  .object({
    ...costFields,
    year: costFields.year.optional(),
    month: costFields.month.optional(),
    amount: costFields.amount.optional(),
    currency: costFields.currency.optional(),
    category: costFields.category.optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, "Provide at least one field to update");

const pagination = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
};

export const listCostsQuerySchema = z
  .object({
    ...pagination,
    serviceId: objectIdSchema.optional(),
    year: z.coerce.number().int().min(2000).max(9999).optional(),
    month: z.coerce.number().int().min(1).max(12).optional(),
    currency: z.string().trim().regex(/^[A-Za-z]{3}$/).transform((value) => value.toUpperCase()).optional(),
    category: costFields.category.optional(),
  })
  .strict();

export const monthlyCostsQuerySchema = z
  .object({
    year: z.coerce.number().int().min(2000).max(9999),
    serviceId: objectIdSchema.optional(),
  })
  .strict();

export const costAnomaliesQuerySchema = z
  .object({
    year: z.coerce.number().int().min(2000).max(9999),
    month: z.coerce.number().int().min(1).max(12),
    serviceId: objectIdSchema.optional(),
  })
  .strict();

export const csvCostRowSchema = z
  .object({
    serviceId: objectIdSchema,
    year: costFields.year,
    month: costFields.month,
    amount: amountSchema,
    currency: z.string().trim().regex(/^[A-Za-z]{3}$/).transform((value) => value.toUpperCase()),
    category: costFields.category,
  })
  .strict();

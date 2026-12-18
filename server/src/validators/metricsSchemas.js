import { z } from "zod";

export const doraQuerySchema = z
  .object({
    from: z.string().datetime({ offset: true }).transform((value) => new Date(value)),
    to: z.string().datetime({ offset: true }).transform((value) => new Date(value)),
    serviceId: z.string().regex(/^[a-f\d]{24}$/i, "Invalid ID").optional(),
  })
  .strict()
  .refine((value) => value.from < value.to, {
    path: ["to"],
    message: "to must be after from",
  });

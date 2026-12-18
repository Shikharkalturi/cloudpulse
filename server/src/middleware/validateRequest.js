import AppError from "../utils/AppError.js";

export default function validateRequest(schema, property = "body") {
  return (req, res, next) => {
    const result = schema.safeParse(req[property]);

    if (!result.success) {
      return next(
        new AppError(400, "VALIDATION_ERROR", "Request validation failed", result.error.issues),
      );
    }

    res.locals.validated ??= {};
    res.locals.validated[property] = result.data;
    return next();
  };
}

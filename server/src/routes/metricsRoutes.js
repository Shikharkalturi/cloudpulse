import { Router } from "express";
import * as metricsController from "../controllers/metricsController.js";
import authenticate from "../middleware/authenticate.js";
import validateRequest from "../middleware/validateRequest.js";
import asyncHandler from "../utils/asyncHandler.js";
import { doraQuerySchema } from "../validators/metricsSchemas.js";

const router = Router();

router.use(authenticate);
router.get(
  "/dora",
  validateRequest(doraQuerySchema, "query"),
  asyncHandler(metricsController.dora),
);

export default router;

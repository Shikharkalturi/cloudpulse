import { Router } from "express";
import * as costController from "../controllers/costController.js";
import authenticate from "../middleware/authenticate.js";
import csvUpload from "../middleware/csvUpload.js";
import validateRequest from "../middleware/validateRequest.js";
import asyncHandler from "../utils/asyncHandler.js";
import {
  costAnomaliesQuerySchema,
  costIdParamsSchema,
  createCostSchema,
  listCostsQuerySchema,
  monthlyCostsQuerySchema,
  updateCostSchema,
} from "../validators/costSchemas.js";

const router = Router();

router.use(authenticate);
router.post("/", validateRequest(createCostSchema), asyncHandler(costController.create));
router.get("/", validateRequest(listCostsQuerySchema, "query"), asyncHandler(costController.list));
router.post("/import", csvUpload, asyncHandler(costController.importCsv));
router.get(
  "/monthly",
  validateRequest(monthlyCostsQuerySchema, "query"),
  asyncHandler(costController.monthly),
);
router.get(
  "/anomalies",
  validateRequest(costAnomaliesQuerySchema, "query"),
  asyncHandler(costController.anomalies),
);
router.patch(
  "/:costId",
  validateRequest(costIdParamsSchema, "params"),
  validateRequest(updateCostSchema),
  asyncHandler(costController.update),
);

export default router;

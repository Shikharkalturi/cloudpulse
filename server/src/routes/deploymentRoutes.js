import { Router } from "express";
import * as deploymentController from "../controllers/deploymentController.js";
import authenticate from "../middleware/authenticate.js";
import validateRequest from "../middleware/validateRequest.js";
import asyncHandler from "../utils/asyncHandler.js";
import {
  deploymentIdParamsSchema,
  listDeploymentsQuerySchema,
} from "../validators/deploymentSchemas.js";

const router = Router();

router.use(authenticate);
router.get("/", validateRequest(listDeploymentsQuerySchema, "query"), asyncHandler(deploymentController.list));
router.get(
  "/:deploymentId",
  validateRequest(deploymentIdParamsSchema, "params"),
  asyncHandler(deploymentController.get),
);

export default router;

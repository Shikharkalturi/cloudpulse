import { Router } from "express";
import * as deploymentController from "../controllers/deploymentController.js";
import * as serviceController from "../controllers/serviceController.js";
import authenticate from "../middleware/authenticate.js";
import validateRequest from "../middleware/validateRequest.js";
import asyncHandler from "../utils/asyncHandler.js";
import {
  createServiceSchema,
  listServicesQuerySchema,
  serviceParamsSchema,
  updateServiceSchema,
} from "../validators/serviceSchemas.js";
import { createDeploymentSchema } from "../validators/deploymentSchemas.js";

const router = Router();

router.use(authenticate);
router.post("/", validateRequest(createServiceSchema), asyncHandler(serviceController.create));
router.get("/", validateRequest(listServicesQuerySchema, "query"), asyncHandler(serviceController.list));
router.post(
  "/:serviceId/deployments",
  validateRequest(serviceParamsSchema, "params"),
  validateRequest(createDeploymentSchema),
  asyncHandler(deploymentController.createForService),
);
router.get(
  "/:serviceId",
  validateRequest(serviceParamsSchema, "params"),
  asyncHandler(serviceController.get),
);
router.patch(
  "/:serviceId",
  validateRequest(serviceParamsSchema, "params"),
  validateRequest(updateServiceSchema),
  asyncHandler(serviceController.update),
);
router.delete(
  "/:serviceId",
  validateRequest(serviceParamsSchema, "params"),
  asyncHandler(serviceController.remove),
);

export default router;

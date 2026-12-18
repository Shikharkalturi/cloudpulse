import { Router } from "express";
import * as deploymentController from "../controllers/deploymentController.js";
import requireWebhookKey from "../middleware/requireWebhookKey.js";
import validateRequest from "../middleware/validateRequest.js";
import asyncHandler from "../utils/asyncHandler.js";
import { createWebhookDeploymentSchema } from "../validators/deploymentSchemas.js";

const router = Router();

router.post(
  "/deployments",
  requireWebhookKey,
  validateRequest(createWebhookDeploymentSchema),
  asyncHandler(deploymentController.createFromWebhook),
);

export default router;

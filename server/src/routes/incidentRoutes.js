import { Router } from "express";
import * as incidentController from "../controllers/incidentController.js";
import authenticate from "../middleware/authenticate.js";
import validateRequest from "../middleware/validateRequest.js";
import asyncHandler from "../utils/asyncHandler.js";
import {
  createIncidentSchema,
  incidentIdParamsSchema,
  listIncidentsQuerySchema,
  updateIncidentSchema,
} from "../validators/incidentSchemas.js";

const router = Router();

router.use(authenticate);
router.post("/", validateRequest(createIncidentSchema), asyncHandler(incidentController.create));
router.get("/", validateRequest(listIncidentsQuerySchema, "query"), asyncHandler(incidentController.list));
router.get(
  "/:incidentId",
  validateRequest(incidentIdParamsSchema, "params"),
  asyncHandler(incidentController.get),
);
router.patch(
  "/:incidentId",
  validateRequest(incidentIdParamsSchema, "params"),
  validateRequest(updateIncidentSchema),
  asyncHandler(incidentController.update),
);

export default router;

import mongoose from "mongoose";
import Deployment from "../models/Deployment.js";
import Incident from "../models/Incident.js";
import Service from "../models/Service.js";
import AppError from "../utils/AppError.js";

const DAY_IN_MS = 24 * 60 * 60 * 1000;

function average(values) {
  if (values.length === 0) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function rounded(value, places = 2) {
  const scale = 10 ** places;
  return Math.round((value + Number.EPSILON) * scale) / scale;
}

async function getVisibleServiceIds(user, serviceId) {
  const filter = {};
  if (user.role !== "admin") filter.owner = user.id;
  if (serviceId) filter._id = serviceId;
  const services = await Service.find(filter).select("_id");

  if (serviceId && services.length === 0) {
    throw new AppError(404, "NOT_FOUND", "Service was not found");
  }
  return services.map(({ _id }) => _id);
}

export async function getDoraMetrics({ from, to, serviceId }, user) {
  if (!(from instanceof Date) || !(to instanceof Date) || from >= to) {
    throw new AppError(400, "VALIDATION_ERROR", "A valid positive date range is required");
  }

  const visibleServiceIds = await getVisibleServiceIds(user, serviceId);
  const range = { $gte: from, $lte: to };
  const deploymentFilter = {
    service: { $in: visibleServiceIds },
    finishedAt: range,
    status: { $in: ["succeeded", "failed"] },
  };
  const incidentFilter = {
    service: { $in: visibleServiceIds },
    status: "resolved",
    $or: [
      { resolvedAt: range },
      { resolvedAt: null, createdAt: range },
    ],
  };

  const [deployments, incidents] = await Promise.all([
    Deployment.find(deploymentFilter).select("status startedAt finishedAt"),
    Incident.find(incidentFilter).select("createdAt resolvedAt"),
  ]);

  const successful = deployments.filter(({ status }) => status === "succeeded");
  const failed = deployments.filter(({ status }) => status === "failed");
  const deploymentDurationsMs = deployments
    .filter(({ startedAt, finishedAt }) =>
      startedAt instanceof Date &&
      finishedAt instanceof Date &&
      Number.isFinite(startedAt.getTime()) &&
      Number.isFinite(finishedAt.getTime()) &&
      finishedAt >= startedAt,
    )
    .map(({ startedAt, finishedAt }) => finishedAt.getTime() - startedAt.getTime());
  const skippedDeploymentDurations = deployments.length - deploymentDurationsMs.length;

  const restoreDurationsMs = incidents
    .filter(({ createdAt, resolvedAt }) =>
      createdAt instanceof Date &&
      resolvedAt instanceof Date &&
      Number.isFinite(createdAt.getTime()) &&
      Number.isFinite(resolvedAt.getTime()) &&
      resolvedAt >= createdAt,
    )
    .map(({ createdAt, resolvedAt }) => resolvedAt.getTime() - createdAt.getTime());
  const skippedRestoreDurations = incidents.length - restoreDurationsMs.length;
  const completedCount = deployments.length;
  const rangeDays = (to.getTime() - from.getTime()) / DAY_IN_MS;
  const leadTimeMs = average(deploymentDurationsMs);
  const mttrMs = average(restoreDurationsMs);

  return {
    period: { from: from.toISOString(), to: to.toISOString(), durationDays: rounded(rangeDays, 4) },
    deploymentFrequency: {
      value: rounded(successful.length / rangeDays, 4),
      unit: "successful_deployments_per_day",
      successfulDeployments: successful.length,
    },
    leadTimeForChanges: {
      valueSeconds: rounded(leadTimeMs / 1000, 2),
      valueMinutes: rounded(leadTimeMs / 60_000, 2),
      unit: "deployment_duration_proxy",
      description: "Average startedAt-to-finishedAt duration; commit timestamp is not stored.",
      includedDeployments: deploymentDurationsMs.length,
      skippedDeployments: skippedDeploymentDurations,
      completedDeployments: completedCount,
    },
    changeFailureRate: {
      valuePercent: completedCount === 0 ? 0 : rounded((failed.length / completedCount) * 100, 2),
      failedDeployments: failed.length,
      completedDeployments: completedCount,
    },
    meanTimeToRestore: {
      valueSeconds: rounded(mttrMs / 1000, 2),
      valueMinutes: rounded(mttrMs / 60_000, 2),
      unit: "incident_resolution_duration",
      includedIncidents: restoreDurationsMs.length,
      skippedIncidents: skippedRestoreDurations,
      resolvedIncidents: incidents.length,
    },
  };
}

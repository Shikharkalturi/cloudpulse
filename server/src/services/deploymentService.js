import mongoose from "mongoose";
import Deployment from "../models/Deployment.js";
import Service from "../models/Service.js";
import AppError from "../utils/AppError.js";
import { requireActiveService, requireWebhookService } from "./serviceService.js";

function pagination(page, limit, total) {
  return { page, limit, total, totalPages: Math.ceil(total / limit) };
}

function deploymentTimes(data) {
  const startedAt = data.startedAt ?? new Date();
  return {
    startedAt,
    finishedAt: data.finishedAt ?? (data.status === "started" ? null : new Date()),
  };
}

function duplicateDeployment(error) {
  if (error?.code === 11000) {
    throw new AppError(409, "DEPLOYMENT_EXISTS", "A deployment with this external ID already exists");
  }
  throw error;
}

export async function createDeployment(serviceId, data, user) {
  const service = await requireActiveService(serviceId, user);
  try {
    return await Deployment.create({
      ...data,
      ...deploymentTimes(data),
      service: service._id,
      createdBy: user.id,
      source: "manual",
    });
  } catch (error) {
    duplicateDeployment(error);
  }
}

export async function createWebhookDeployment({ serviceId, ...data }) {
  const service = await requireWebhookService(serviceId);
  try {
    return await Deployment.create({
      ...data,
      ...deploymentTimes(data),
      service: service._id,
      source: "webhook",
    });
  } catch (error) {
    duplicateDeployment(error);
  }
}

export async function listDeployments(filters, user) {
  const { page, limit, serviceId, environment, status, from, to } = filters;
  const serviceFilter = {};
  if (user.role !== "admin") serviceFilter.owner = user.id;
  if (serviceId) serviceFilter._id = serviceId;
  const services = await Service.find(serviceFilter).select("_id");

  if (serviceId && services.length === 0) {
    throw new AppError(404, "NOT_FOUND", "Service was not found");
  }

  const filter = { service: { $in: services.map((service) => service._id) } };
  if (environment) filter.environment = environment;
  if (status) filter.status = status;
  if (from || to) {
    filter.startedAt = {};
    if (from) filter.startedAt.$gte = from;
    if (to) filter.startedAt.$lte = to;
  }

  const [items, total] = await Promise.all([
    Deployment.find(filter).sort({ startedAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit),
    Deployment.countDocuments(filter),
  ]);
  return { items, pagination: pagination(page, limit, total) };
}

export async function getDeploymentById(id, user) {
  if (!mongoose.isValidObjectId(id)) throw new AppError(404, "NOT_FOUND", "Deployment was not found");
  const deployment = await Deployment.findById(id);
  if (!deployment) throw new AppError(404, "NOT_FOUND", "Deployment was not found");
  const service = await Service.findById(deployment.service);
  if (!service || (user.role !== "admin" && service.owner.toString() !== user.id)) {
    throw new AppError(404, "NOT_FOUND", "Deployment was not found");
  }
  return deployment;
}

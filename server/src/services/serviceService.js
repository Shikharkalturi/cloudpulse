import mongoose from "mongoose";
import Service from "../models/Service.js";
import AppError from "../utils/AppError.js";

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function accessFilter(user) {
  return user.role === "admin" ? {} : { owner: user.id };
}

export async function createService(data, user) {
  return Service.create({ ...data, owner: user.id });
}

export async function listServices({ page, limit, active, search }, user) {
  const filter = { ...accessFilter(user) };
  if (active !== undefined) filter.isActive = active;
  if (search) filter.name = { $regex: escapeRegex(search), $options: "i" };

  const [items, total] = await Promise.all([
    Service.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit),
    Service.countDocuments(filter),
  ]);
  return { items, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
}

export async function getServiceById(id, user, { includeInactive = false } = {}) {
  if (!mongoose.isValidObjectId(id)) throw new AppError(404, "NOT_FOUND", "Service was not found");
  const filter = { _id: id, ...accessFilter(user) };
  if (!includeInactive) filter.isActive = true;
  const service = await Service.findOne(filter);
  if (!service) throw new AppError(404, "NOT_FOUND", "Service was not found");
  return service;
}

export async function updateService(id, data, user) {
  const service = await getServiceById(id, user);
  Object.assign(service, data);
  await service.save();
  return service;
}

export async function deactivateService(id, user) {
  const service = await getServiceById(id, user);
  service.isActive = false;
  await service.save();
  return service;
}

export async function requireActiveService(id, user) {
  return getServiceById(id, user);
}

export async function requireWebhookService(id) {
  if (!mongoose.isValidObjectId(id)) throw new AppError(404, "NOT_FOUND", "Service was not found");
  const service = await Service.findOne({ _id: id, isActive: true });
  if (!service) throw new AppError(404, "NOT_FOUND", "Service was not found");
  return service;
}

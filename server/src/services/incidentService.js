import mongoose from "mongoose";
import Incident from "../models/Incident.js";
import Service from "../models/Service.js";
import AppError from "../utils/AppError.js";
import { getServiceById } from "./serviceService.js";

const TRANSITIONS = {
  open: ["acknowledged"],
  acknowledged: ["resolved"],
  resolved: [],
};

function assertTransition(currentStatus, nextStatus) {
  if (!TRANSITIONS[currentStatus]?.includes(nextStatus)) {
    throw new AppError(
      409,
      "INVALID_INCIDENT_TRANSITION",
      `Incident cannot transition from ${currentStatus} to ${nextStatus}`,
    );
  }
}

function pagination(page, limit, total) {
  return { page, limit, total, totalPages: Math.ceil(total / limit) };
}

async function findIncidentForUser(id, user) {
  if (!mongoose.isValidObjectId(id)) {
    throw new AppError(404, "NOT_FOUND", "Incident was not found");
  }

  const incident = await Incident.findById(id);
  if (!incident) throw new AppError(404, "NOT_FOUND", "Incident was not found");

  try {
    await getServiceById(incident.service.toString(), user, { includeInactive: true });
  } catch (error) {
    if (error.statusCode === 404) throw new AppError(404, "NOT_FOUND", "Incident was not found");
    throw error;
  }

  return incident;
}

export async function createIncident(data, user) {
  const service = await getServiceById(data.serviceId, user);
  const now = new Date();
  return Incident.create({
    service: service._id,
    title: data.title,
    description: data.description,
    severity: data.severity,
    status: "open",
    createdBy: user.id,
    statusHistory: [{ status: "open", changedAt: now, changedBy: user.id }],
  });
}

export async function listIncidents(filters, user) {
  const { page, limit, serviceId, status, severity, from, to } = filters;
  const serviceFilter = {};
  if (user.role !== "admin") serviceFilter.owner = user.id;
  if (serviceId) serviceFilter._id = serviceId;
  const services = await Service.find(serviceFilter).select("_id");

  if (serviceId && services.length === 0) {
    throw new AppError(404, "NOT_FOUND", "Service was not found");
  }

  const filter = { service: { $in: services.map((service) => service._id) } };
  if (status) filter.status = status;
  if (severity) filter.severity = severity;
  if (from || to) {
    filter.createdAt = {};
    if (from) filter.createdAt.$gte = from;
    if (to) filter.createdAt.$lte = to;
  }

  const [items, total] = await Promise.all([
    Incident.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit),
    Incident.countDocuments(filter),
  ]);
  return { items, pagination: pagination(page, limit, total) };
}

export async function getIncident(id, user) {
  return findIncidentForUser(id, user);
}

export async function updateIncident(id, data, user) {
  const incident = await findIncidentForUser(id, user);
  const { status, ...fields } = data;
  Object.assign(incident, fields);

  if (status !== undefined) {
    assertTransition(incident.status, status);
    const changedAt = new Date();
    incident.status = status;
    incident.statusHistory.push({ status, changedAt, changedBy: user.id });
    if (status === "acknowledged") {
      incident.acknowledgedAt = changedAt;
      incident.acknowledgedBy = user.id;
    } else {
      incident.resolvedAt = changedAt;
      incident.resolvedBy = user.id;
    }

    const updated = await Incident.findOneAndUpdate(
      { _id: incident._id, status: status === "acknowledged" ? "open" : "acknowledged" },
      {
        $set: {
          ...fields,
          status,
          ...(status === "acknowledged"
            ? { acknowledgedAt: changedAt, acknowledgedBy: user.id }
            : { resolvedAt: changedAt, resolvedBy: user.id }),
        },
        $push: { statusHistory: { status, changedAt, changedBy: user.id } },
      },
      { returnDocument: "after", runValidators: true },
    );

    if (!updated) {
      throw new AppError(409, "INVALID_INCIDENT_TRANSITION", "Incident status changed; reload and retry");
    }
    return updated;
  }

  if (Object.keys(fields).length === 0) {
    throw new AppError(409, "INVALID_INCIDENT_TRANSITION", "An incident update must change a field or status");
  }

  await incident.save();
  return incident;
}

import { parse } from "csv-parse/sync";
import mongoose from "mongoose";
import CostRecord from "../models/CostRecord.js";
import Service from "../models/Service.js";
import AppError from "../utils/AppError.js";
import { getServiceById } from "./serviceService.js";
import { csvCostRowSchema } from "../validators/costSchemas.js";

const CSV_HEADERS = ["serviceId", "year", "month", "amount", "currency", "category"];
const MAX_CSV_ROWS = 1000;

function pagination(page, limit, total) {
  return { page, limit, total, totalPages: Math.ceil(total / limit) };
}

function roundMoney(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function accessServiceFilter(user) {
  return user.role === "admin" ? {} : { owner: user.id };
}

async function validateServiceAccess(serviceId, user) {
  try {
    return await getServiceById(serviceId, user);
  } catch (error) {
    if (error.statusCode === 404) throw new AppError(404, "NOT_FOUND", "Service was not found");
    throw error;
  }
}

async function costFilterForUser(user, filters = {}) {
  const serviceFilter = { ...accessServiceFilter(user) };
  if (filters.serviceId) serviceFilter._id = filters.serviceId;
  const services = await Service.find(serviceFilter).select("_id");
  if (filters.serviceId && services.length === 0) {
    throw new AppError(404, "NOT_FOUND", "Service was not found");
  }
  return { service: { $in: services.map(({ _id }) => _id) } };
}

export async function createCost(data, user) {
  const service = await validateServiceAccess(data.serviceId, user);
  const { serviceId, ...fields } = data;
  return CostRecord.create({ ...fields, service: service._id, enteredBy: user.id });
}

export async function listCosts(filters, user) {
  const filter = await costFilterForUser(user, filters);
  for (const field of ["year", "month", "currency", "category"]) {
    if (filters[field] !== undefined) filter[field] = filters[field];
  }
  const [items, total] = await Promise.all([
    CostRecord.find(filter).sort({ year: -1, month: -1, createdAt: -1 }).skip((filters.page - 1) * filters.limit).limit(filters.limit),
    CostRecord.countDocuments(filter),
  ]);
  return { items, pagination: pagination(filters.page, filters.limit, total) };
}

export async function updateCost(id, data, user) {
  if (!mongoose.isValidObjectId(id)) throw new AppError(404, "NOT_FOUND", "Cost record was not found");
  const serviceFilter = await costFilterForUser(user);
  const record = await CostRecord.findOne({ _id: id, ...serviceFilter });
  if (!record) throw new AppError(404, "NOT_FOUND", "Cost record was not found");
  Object.assign(record, data);
  await record.save();
  return record;
}

function parseCsv(buffer) {
  let rows;
  try {
    rows = parse(buffer, {
      bom: true,
      columns: (headers) => {
        if (headers.length !== CSV_HEADERS.length || headers.some((header, index) => header.trim() !== CSV_HEADERS[index])) {
          throw new AppError(400, "INVALID_CSV_HEADERS", `CSV headers must be: ${CSV_HEADERS.join(",")}`);
        }
        return headers.map((header) => header.trim());
      },
      skip_empty_lines: true,
      trim: true,
      max_record_size: 16 * 1024,
    });
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(400, "INVALID_CSV", "CSV file could not be parsed");
  }

  if (rows.length > MAX_CSV_ROWS) {
    throw new AppError(400, "TOO_MANY_CSV_ROWS", `CSV may contain at most ${MAX_CSV_ROWS} data rows`);
  }
  return rows;
}

export async function importCosts(buffer, user) {
  const rows = parseCsv(buffer);
  const errors = [];
  const accepted = [];

  for (const [index, row] of rows.entries()) {
    const rowNumber = index + 2;
    const parsed = csvCostRowSchema.safeParse(row);
    if (!parsed.success) {
      errors.push({
        row: rowNumber,
        errors: parsed.error.issues.map(({ path, message }) => ({ field: path.join("."), message })),
      });
      continue;
    }

    let service;
    try {
      service = await validateServiceAccess(parsed.data.serviceId, user);
    } catch (error) {
      if (error.statusCode === 404) {
        errors.push({ row: rowNumber, errors: [{ field: "serviceId", message: "Service is unavailable" }] });
        continue;
      }
      throw error;
    }

    const { serviceId, ...fields } = parsed.data;
    accepted.push({ ...fields, service: service._id, enteredBy: user.id });
  }

  const created = accepted.length ? await CostRecord.insertMany(accepted, { ordered: false }) : [];
  return {
    createdCount: created.length,
    rejectedCount: errors.length,
    errors,
  };
}

export async function monthlyCosts({ year, serviceId }, user) {
  const filter = await costFilterForUser(user, { serviceId });
  filter.year = year;
  return CostRecord.aggregate([
    { $match: filter },
    {
      $group: {
        _id: { month: "$month", currency: "$currency", category: "$category" },
        total: { $sum: "$amount" },
        recordCount: { $sum: 1 },
      },
    },
    { $sort: { "_id.month": 1, "_id.currency": 1, "_id.category": 1 } },
    {
      $project: {
        _id: 0,
        month: "$_id.month",
        currency: "$_id.currency",
        category: "$_id.category",
        total: { $round: ["$total", 2] },
        recordCount: 1,
      },
    },
  ]);
}

export async function detectCostAnomalies({ year, month, serviceId }, user, threshold) {
  const filter = await costFilterForUser(user, { serviceId });
  const currentMonth = month === 1 ? 12 : month - 1;
  const currentYear = month === 1 ? year - 1 : year;

  const rows = await CostRecord.aggregate([
    {
      $match: {
        ...filter,
        $or: [
          { year, month },
          { year: currentYear, month: currentMonth },
        ],
      },
    },
    {
      $group: {
        _id: { service: "$service", year: "$year", month: "$month", currency: "$currency" },
        total: { $sum: "$amount" },
      },
    },
  ]);

  const totals = new Map(
    rows.map(({ _id, total }) => [
      `${_id.service}:${_id.year}:${_id.month}:${_id.currency}`,
      roundMoney(total),
    ]),
  );
  return rows
    .filter(({ _id }) => _id.year === year && _id.month === month)
    .map(({ _id, total }) => {
      const previousTotal = totals.get(`${_id.service}:${currentYear}:${currentMonth}:${_id.currency}`);
      if (previousTotal === undefined) {
        return {
          serviceId: _id.service,
          currency: _id.currency,
          year,
          month,
          currentTotal: roundMoney(total),
          previousTotal: null,
          percentageChange: null,
          isAnomaly: false,
          reason: "no_previous_month",
        };
      }

      if (previousTotal === 0) {
        return {
          serviceId: _id.service,
          currency: _id.currency,
          year,
          month,
          currentTotal: roundMoney(total),
          previousTotal,
          percentageChange: null,
          isAnomaly: total > 0,
          reason: total > 0 ? "previous_month_zero" : null,
        };
      }

      const percentageChange = ((total - previousTotal) / previousTotal) * 100;
      return {
        serviceId: _id.service,
        currency: _id.currency,
        year,
        month,
        currentTotal: roundMoney(total),
        previousTotal,
        percentageChange: roundMoney(percentageChange),
        isAnomaly: percentageChange >= threshold,
        reason: percentageChange >= threshold ? "threshold_exceeded" : null,
      };
    });
}

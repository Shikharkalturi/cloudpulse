import { getCostAnomalyThreshold } from "../config/env.js";
import * as costService from "../services/costService.js";

export async function create(req, res) {
  const cost = await costService.createCost(res.locals.validated.body, req.user);
  res.status(201).json({ data: cost });
}

export async function list(req, res) {
  const result = await costService.listCosts(res.locals.validated.query, req.user);
  res.status(200).json({ data: result.items, pagination: result.pagination });
}

export async function update(req, res) {
  const cost = await costService.updateCost(
    res.locals.validated.params.costId,
    res.locals.validated.body,
    req.user,
  );
  res.status(200).json({ data: cost });
}

export async function importCsv(req, res) {
  const result = await costService.importCosts(req.file.buffer, req.user);
  res.status(200).json({ data: result });
}

export async function monthly(req, res) {
  const result = await costService.monthlyCosts(res.locals.validated.query, req.user);
  res.status(200).json({ data: result });
}

export async function anomalies(req, res) {
  const thresholdPercent = getCostAnomalyThreshold();
  const result = await costService.detectCostAnomalies(
    res.locals.validated.query,
    req.user,
    thresholdPercent,
  );
  res.status(200).json({
    data: result,
    thresholdPercent,
  });
}

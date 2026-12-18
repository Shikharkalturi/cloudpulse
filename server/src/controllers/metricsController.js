import * as metricsService from "../services/metricsService.js";

export async function dora(req, res) {
  const metrics = await metricsService.getDoraMetrics(res.locals.validated.query, req.user);
  res.status(200).json({ data: metrics });
}

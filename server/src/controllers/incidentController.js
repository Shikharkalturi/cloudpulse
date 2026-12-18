import * as incidentService from "../services/incidentService.js";

export async function create(req, res) {
  const incident = await incidentService.createIncident(res.locals.validated.body, req.user);
  res.status(201).json({ data: incident });
}

export async function list(req, res) {
  const result = await incidentService.listIncidents(res.locals.validated.query, req.user);
  res.status(200).json({ data: result.items, pagination: result.pagination });
}

export async function get(req, res) {
  const incident = await incidentService.getIncident(res.locals.validated.params.incidentId, req.user);
  res.status(200).json({ data: incident });
}

export async function update(req, res) {
  const incident = await incidentService.updateIncident(
    res.locals.validated.params.incidentId,
    res.locals.validated.body,
    req.user,
  );
  res.status(200).json({ data: incident });
}

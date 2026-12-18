import * as serviceService from "../services/serviceService.js";

export async function create(req, res) {
  const service = await serviceService.createService(res.locals.validated.body, req.user);
  res.status(201).json({ data: service });
}

export async function list(req, res) {
  const result = await serviceService.listServices(res.locals.validated.query, req.user);
  res.status(200).json({ data: result.items, pagination: result.pagination });
}

export async function get(req, res) {
  const service = await serviceService.getServiceById(res.locals.validated.params.serviceId, req.user);
  res.status(200).json({ data: service });
}

export async function update(req, res) {
  const service = await serviceService.updateService(
    res.locals.validated.params.serviceId,
    res.locals.validated.body,
    req.user,
  );
  res.status(200).json({ data: service });
}

export async function remove(req, res) {
  const service = await serviceService.deactivateService(res.locals.validated.params.serviceId, req.user);
  res.status(200).json({ data: service });
}

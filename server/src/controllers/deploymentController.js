import * as deploymentService from "../services/deploymentService.js";

export async function createForService(req, res) {
  const deployment = await deploymentService.createDeployment(
    res.locals.validated.params.serviceId,
    res.locals.validated.body,
    req.user,
  );
  res.status(201).json({ data: deployment });
}

export async function list(req, res) {
  const result = await deploymentService.listDeployments(res.locals.validated.query, req.user);
  res.status(200).json({ data: result.items, pagination: result.pagination });
}

export async function get(req, res) {
  const deployment = await deploymentService.getDeploymentById(
    res.locals.validated.params.deploymentId,
    req.user,
  );
  res.status(200).json({ data: deployment });
}

export async function createFromWebhook(req, res) {
  const deployment = await deploymentService.createWebhookDeployment(res.locals.validated.body);
  res.status(201).json({ data: deployment });
}

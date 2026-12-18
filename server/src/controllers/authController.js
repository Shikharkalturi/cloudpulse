import * as authService from "../services/authService.js";

export async function register(req, res) {
  const result = await authService.register(res.locals.validated.body);
  res.status(201).json({ data: result });
}

export async function login(req, res) {
  const result = await authService.login(res.locals.validated.body);
  res.status(200).json({ data: result });
}

export async function me(req, res) {
  const user = await authService.getCurrentUser(req.user.id);
  res.status(200).json({ data: { user } });
}

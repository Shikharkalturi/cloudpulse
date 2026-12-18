import api from "./client";

export const authApi = {
  login: (credentials) => api.post("/auth/login", credentials).then(({ data }) => data.data),
  register: (details) => api.post("/auth/register", details).then(({ data }) => data.data),
  me: () => api.get("/auth/me").then(({ data }) => data.data.user),
};

export const servicesApi = {
  list: (params) => api.get("/services", { params }).then(({ data }) => data),
  create: (body) => api.post("/services", body).then(({ data }) => data.data),
  update: (id, body) => api.patch(`/services/${id}`, body).then(({ data }) => data.data),
  remove: (id) => api.delete(`/services/${id}`).then(({ data }) => data.data),
};

export const deploymentsApi = {
  list: (params) => api.get("/deployments", { params }).then(({ data }) => data),
  get: (id) => api.get(`/deployments/${id}`).then(({ data }) => data.data),
  create: (serviceId, body) => api.post(`/services/${serviceId}/deployments`, body).then(({ data }) => data.data),
};

export const incidentsApi = {
  list: (params) => api.get("/incidents", { params }).then(({ data }) => data),
  create: (body) => api.post("/incidents", body).then(({ data }) => data.data),
  get: (id) => api.get(`/incidents/${id}`).then(({ data }) => data.data),
  update: (id, body) => api.patch(`/incidents/${id}`, body).then(({ data }) => data.data),
};

export const costsApi = {
  list: (params) => api.get("/costs", { params }).then(({ data }) => data),
  create: (body) => api.post("/costs", body).then(({ data }) => data.data),
  update: (id, body) => api.patch(`/costs/${id}`, body).then(({ data }) => data.data),
  monthly: (params) => api.get("/costs/monthly", { params }).then(({ data }) => data.data),
  anomalies: (params) => api.get("/costs/anomalies", { params }).then(({ data }) => data),
  importCsv: (file) => {
    const formData = new FormData();
    formData.append("file", file);
    return api
      .post("/costs/import", formData, { headers: { "Content-Type": "multipart/form-data" } })
      .then(({ data }) => data.data);
  },
};

export const metricsApi = {
  dora: (params) => api.get("/metrics/dora", { params }).then(({ data }) => data.data),
};

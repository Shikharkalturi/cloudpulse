import axios from "axios";

export const TOKEN_KEY = "cloudpulse_token";

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "/api/v1",
  headers: { "Content-Type": "application/json" },
});

api.interceptors.request.use((config) => {
  const token = window.localStorage.getItem(TOKEN_KEY);
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const body = error.response?.data;
    const apiError = new Error(body?.error?.message || error.message || "Request failed");
    apiError.code = body?.error?.code;
    apiError.details = body?.error?.details;
    apiError.requestId = body?.requestId;
    apiError.status = error.response?.status;
    return Promise.reject(apiError);
  },
);

export default api;

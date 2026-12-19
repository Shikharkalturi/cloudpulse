import { afterEach, describe, expect, it, vi } from "vitest";
import api from "./client";
import {
  authApi,
  costsApi,
  deploymentsApi,
  incidentsApi,
  metricsApi,
  servicesApi,
} from "./endpoints";

describe("frontend API response contracts", () => {
  afterEach(() => {
    delete api.defaults.adapter;
  });

  it("unwraps detail responses and preserves list and aggregate envelopes", async () => {
    const adapter = vi.fn(async (config) => {
      const { method, url } = config;
      let data;
      if (url === "/auth/login") data = { data: { accessToken: "test-token", user: { role: "member" } } };
      else if (url === "/auth/register") data = { data: { user: { role: "member" } } };
      else if (url === "/auth/me") data = { data: { user: { role: "member" } } };
      else if (url.includes("/services") && method === "get") data = { data: [{ _id: "service-1" }], pagination: { page: 1, total: 1 } };
      else if (url.includes("/services") && method === "post") data = { data: { _id: "service-1" } };
      else if (url.includes("/services") && method === "patch") data = { data: { _id: "service-1" } };
      else if (url.includes("/services") && method === "delete") data = { data: { isActive: false } };
      else if (url === "/deployments") data = { data: [{ _id: "deployment-1" }], pagination: { page: 1 } };
      else if (url.startsWith("/deployments/")) data = { data: { _id: "deployment-1" } };
      else if (url === "/incidents" && method === "get") data = { data: [{ _id: "incident-1" }], pagination: { page: 1 } };
      else if (url.startsWith("/incidents/")) data = { data: { _id: "incident-1" } };
      else if (url === "/costs" && method === "get") data = { data: [{ _id: "cost-1" }], pagination: { page: 1 } };
      else if (url === "/costs/monthly") data = { data: [{ month: 1, currency: "USD", total: 12 }] };
      else if (url === "/costs/anomalies") data = { data: [{ isAnomaly: true }], thresholdPercent: 25 };
      else if (url === "/costs/import") data = { data: { createdCount: 1, rejectedCount: 0, errors: [] } };
      else if (url === "/metrics/dora") data = { data: { deploymentFrequency: { value: 1 } } };
      else if ((url === "/incidents" || url === "/costs") && method === "post") data = { data: { id: "created" } };
      else data = { data: { id: "created" } };

      return { data, status: method === "post" ? 201 : 200, statusText: "OK", headers: {}, config };
    });
    api.defaults.adapter = adapter;

    expect(await authApi.login({ email: "member@example.com" })).toMatchObject({ accessToken: "test-token" });
    expect(await authApi.register({ email: "member@example.com" })).toMatchObject({ user: { role: "member" } });
    expect(await authApi.me()).toMatchObject({ role: "member" });
    expect(await servicesApi.list({ page: 1 })).toMatchObject({ data: [{ _id: "service-1" }], pagination: { total: 1 } });
    expect(await servicesApi.create({ name: "api" })).toEqual({ _id: "service-1" });
    expect(await servicesApi.update("service-1", { name: "api-v2" })).toEqual({ _id: "service-1" });
    expect(await servicesApi.remove("service-1")).toEqual({ isActive: false });
    expect(await deploymentsApi.list({})).toMatchObject({ data: [{ _id: "deployment-1" }], pagination: { page: 1 } });
    expect(await deploymentsApi.get("deployment-1")).toEqual({ _id: "deployment-1" });
    expect(await incidentsApi.list({})).toMatchObject({ data: [{ _id: "incident-1" }], pagination: { page: 1 } });
    expect(await incidentsApi.create({ title: "outage" })).toEqual({ id: "created" });
    expect(await incidentsApi.get("incident-1")).toEqual({ _id: "incident-1" });
    expect(await incidentsApi.update("incident-1", { status: "resolved" })).toEqual({ _id: "incident-1" });
    expect(await costsApi.list({})).toMatchObject({ data: [{ _id: "cost-1" }], pagination: { page: 1 } });
    expect(await costsApi.create({ amount: 1 })).toEqual({ id: "created" });
    expect(await costsApi.update("cost-1", { amount: 2 })).toEqual({ id: "created" });
    expect(await costsApi.monthly({ year: 2026 })).toEqual([{ month: 1, currency: "USD", total: 12 }]);
    expect(await costsApi.anomalies({ year: 2026, month: 1 })).toMatchObject({ data: [{ isAnomaly: true }], thresholdPercent: 25 });
    expect(await costsApi.importCsv(new File(["csv"], "costs.csv"))).toEqual({ createdCount: 1, rejectedCount: 0, errors: [] });
    expect(await metricsApi.dora({ from: "2026-01-01", to: "2026-02-01" })).toEqual({ deploymentFrequency: { value: 1 } });
  });
});

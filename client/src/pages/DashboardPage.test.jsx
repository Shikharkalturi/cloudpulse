import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import DashboardPage from "./DashboardPage";
import { costsApi, deploymentsApi, incidentsApi, metricsApi, servicesApi } from "../api/endpoints";

vi.mock("../api/endpoints", () => ({
  costsApi: { monthly: vi.fn(), anomalies: vi.fn() },
  deploymentsApi: { list: vi.fn() },
  incidentsApi: { list: vi.fn() },
  metricsApi: { dora: vi.fn() },
  servicesApi: { list: vi.fn() },
}));

const emptyResult = {
  period: { from: "2025-01-01T00:00:00.000Z", to: "2025-02-01T00:00:00.000Z" },
  deploymentFrequency: { value: 0, successfulDeployments: 0 },
  changeFailureRate: { valuePercent: 0, failedDeployments: 0, completedDeployments: 0 },
  leadTimeForChanges: { valueMinutes: 0 },
  meanTimeToRestore: { valueMinutes: 0, includedIncidents: 0 },
};

function renderDashboard() {
  return render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><DashboardPage /></MemoryRouter>);
}

describe("dashboard API states", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    metricsApi.dora.mockResolvedValue(emptyResult);
    deploymentsApi.list.mockResolvedValue({ data: [] });
    incidentsApi.list.mockResolvedValue({ data: [] });
    servicesApi.list.mockResolvedValue({ data: [], pagination: { total: 0 } });
    costsApi.monthly.mockResolvedValue([]);
    costsApi.anomalies.mockResolvedValue({ data: [], thresholdPercent: 30 });
  });

  it("shows loading state while the dashboard request is pending", () => {
    metricsApi.dora.mockReturnValue(new Promise(() => {}));
    renderDashboard();
    expect(screen.getByRole("status")).toHaveTextContent("Loading workspace metrics");
  });

  it("shows empty states when the APIs return no business data", async () => {
    renderDashboard();
    expect(await screen.findByText("No cost data yet")).toBeInTheDocument();
    expect(screen.getByText("No deployments recorded")).toBeInTheDocument();
    expect(screen.getByText("Open incidents")).toBeInTheDocument();
  });

  it("renders anomaly counts from the backend anomalies response envelope", async () => {
    costsApi.anomalies.mockResolvedValue({
      data: [
        { serviceId: "service-1", currency: "USD", isAnomaly: true },
        { serviceId: "service-2", currency: "USD", isAnomaly: false },
      ],
      thresholdPercent: 30,
    });

    renderDashboard();

    const anomalyRow = await screen.findByText("Cost anomalies");
    expect(within(anomalyRow.closest(".health-row")).getByText("1")).toBeInTheDocument();
  });

  it("surfaces API errors and offers retry", async () => {
    metricsApi.dora.mockRejectedValue(new Error("Metrics unavailable"));
    renderDashboard();
    expect(await screen.findByRole("alert")).toHaveTextContent("Metrics unavailable");
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });
});

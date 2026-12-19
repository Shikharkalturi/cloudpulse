import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import DeploymentsPage from "./DeploymentsPage";
import { deploymentsApi, servicesApi } from "../api/endpoints";

vi.mock("../api/endpoints", () => ({
  deploymentsApi: { list: vi.fn(), get: vi.fn() },
  servicesApi: { list: vi.fn() },
}));

const deployment = {
  _id: "deployment-1",
  service: "service-1",
  environment: "prod",
  version: "2.4.0",
  commitSha: "abc12345",
  status: "failed",
  source: "webhook",
  startedAt: "2026-03-01T10:00:00.000Z",
  finishedAt: "2026-03-01T10:05:00.000Z",
};

describe("deployments page integration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    deploymentsApi.list.mockResolvedValue({ data: [deployment], pagination: { page: 1, limit: 100, total: 1, totalPages: 1 } });
    deploymentsApi.get.mockResolvedValue(deployment);
    servicesApi.list.mockResolvedValue({ data: [{ _id: "service-1", name: "payments" }], pagination: { page: 1, limit: 100, total: 1, totalPages: 1 } });
  });

  it("shows filtered deployment data and fetches its detail record", async () => {
    render(<DeploymentsPage />);
    expect(await screen.findByRole("cell", { name: "payments" })).toBeInTheDocument();
    expect(screen.getByText("2.4.0")).toBeInTheDocument();
    expect(screen.getByText("failed")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Environment"), { target: { value: "prod" } });
    await waitFor(() => expect(deploymentsApi.list).toHaveBeenLastCalledWith({
      environment: "prod",
      limit: 100,
    }));

    fireEvent.click(screen.getByRole("button", { name: "Details" }));
    expect(await screen.findByRole("dialog")).toHaveTextContent("DEPLOYMENT RECORD");
    expect(screen.getByRole("dialog")).toHaveTextContent("webhook");
    expect(deploymentsApi.get).toHaveBeenCalledWith("deployment-1");
  });
});

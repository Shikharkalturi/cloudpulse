import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import IncidentsPage from "./IncidentsPage";
import { incidentsApi, servicesApi } from "../api/endpoints";

vi.mock("../api/endpoints", () => ({
  incidentsApi: { list: vi.fn(), create: vi.fn(), get: vi.fn(), update: vi.fn() },
  servicesApi: { list: vi.fn() },
}));

const incident = {
  _id: "incident-1",
  service: "service-1",
  title: "Elevated error rate",
  description: "5xx responses increasing",
  severity: "high",
  status: "open",
  createdAt: "2026-03-01T10:00:00.000Z",
};
const acknowledged = { ...incident, status: "acknowledged" };
const resolved = { ...acknowledged, status: "resolved" };

describe("incident lifecycle page integration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    incidentsApi.list
      .mockResolvedValueOnce({ data: [incident] })
      .mockResolvedValueOnce({ data: [acknowledged] })
      .mockResolvedValue({ data: [resolved] });
    incidentsApi.update.mockResolvedValue({});
    incidentsApi.create.mockResolvedValue(incident);
    servicesApi.list.mockResolvedValue({ data: [{ _id: "service-1", name: "payments" }] });
  });

  it("exposes only the next lifecycle action and advances after successful API updates", async () => {
    render(<IncidentsPage />);
    expect(await screen.findByText("Elevated error rate")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Acknowledge" }));
    await waitFor(() => expect(incidentsApi.update).toHaveBeenLastCalledWith("incident-1", { status: "acknowledged" }));
    expect(await screen.findByRole("button", { name: "Resolve" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Resolve" }));
    await waitFor(() => expect(incidentsApi.update).toHaveBeenLastCalledWith("incident-1", { status: "resolved" }));
    expect(await screen.findByText("resolved")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Resolve" })).not.toBeInTheDocument();
  });
});

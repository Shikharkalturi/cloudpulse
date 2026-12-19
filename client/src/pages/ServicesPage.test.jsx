import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ServicesPage from "./ServicesPage";
import { servicesApi } from "../api/endpoints";

vi.mock("../api/endpoints", () => ({
  servicesApi: {
    list: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
  },
}));

const service = {
  _id: "service-1",
  name: "payments",
  description: "Payment API",
  repositoryUrl: null,
  isActive: true,
};

describe("services page integration", () => {
  afterEach(() => vi.restoreAllMocks());

  beforeEach(() => {
    vi.clearAllMocks();
    servicesApi.list.mockResolvedValue({
      data: [service],
      pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
    });
    servicesApi.create.mockResolvedValue({ ...service, _id: "service-2" });
    servicesApi.update.mockResolvedValue({ ...service, name: "payments-v2" });
    servicesApi.remove.mockResolvedValue({ ...service, isActive: false });
    vi.spyOn(window, "confirm").mockReturnValue(true);
  });

  it("creates, edits and deactivates using the service API contract", async () => {
    render(<ServicesPage />);
    expect(await screen.findByText("payments")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Service name"), { target: { value: "search-api" } });
    fireEvent.change(screen.getByLabelText("Description"), { target: { value: "Search service" } });
    fireEvent.click(screen.getByRole("button", { name: "Create service" }));
    await waitFor(() => expect(servicesApi.create).toHaveBeenCalledWith({
      name: "search-api",
      description: "Search service",
      repositoryUrl: null,
    }));
    expect(await screen.findByRole("status")).toHaveTextContent("Service created.");

    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Service name"), { target: { value: "payments-v2" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(servicesApi.update).toHaveBeenCalledWith("service-1", {
      name: "payments-v2",
      description: "Payment API",
      repositoryUrl: null,
    }));

    fireEvent.click(screen.getByRole("button", { name: "Deactivate" }));
    await waitFor(() => expect(servicesApi.remove).toHaveBeenCalledWith("service-1"));
    expect(window.confirm).toHaveBeenCalledWith("Deactivate payments?");
  });
});

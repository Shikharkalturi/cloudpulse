import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import CostsPage from "./CostsPage";
import { costsApi, servicesApi } from "../api/endpoints";

vi.mock("../api/endpoints", () => ({
  costsApi: {
    list: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    monthly: vi.fn(),
    anomalies: vi.fn(),
    importCsv: vi.fn(),
  },
  servicesApi: { list: vi.fn() },
}));

describe("cloud cost page integration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    costsApi.list.mockResolvedValue({ data: [], pagination: { page: 1, limit: 100, total: 0, totalPages: 0 } });
    costsApi.monthly.mockResolvedValue([]);
    costsApi.anomalies.mockResolvedValue({ data: [] });
    costsApi.importCsv.mockResolvedValue({
      createdCount: 1,
      rejectedCount: 1,
      errors: [{ row: 3, errors: [{ field: "amount", message: "Invalid amount" }] }],
    });
    servicesApi.list.mockResolvedValue({ data: [{ _id: "service-1", name: "payments" }] });
  });

  it("submits a CSV and displays the returned row-level errors", async () => {
    render(<CostsPage />);
    expect(await screen.findByText("No cost data for this year")).toBeInTheDocument();

    const file = new File(["serviceId,year,month,amount,currency,category"], "costs.csv", { type: "text/csv" });
    fireEvent.change(screen.getByLabelText(/CSV files only/), { target: { files: [file] } });

    await waitFor(() => expect(costsApi.importCsv).toHaveBeenCalledWith(file));
    expect(await screen.findByRole("status")).toHaveTextContent("Imported 1 rows; 1 rejected.");
    expect(screen.getByRole("region", { name: "CSV row errors" })).toHaveTextContent("Row 3");
    expect(screen.getByRole("region", { name: "CSV row errors" })).toHaveTextContent("amount: Invalid amount");
  });
});

import { afterEach, describe, expect, it, vi } from "vitest";
import api, { TOKEN_KEY } from "./client";

describe("API client authentication", () => {
  afterEach(() => {
    window.localStorage.removeItem(TOKEN_KEY);
    delete api.defaults.adapter;
  });

  it("adds the saved JWT to API requests", async () => {
    window.localStorage.setItem(TOKEN_KEY, "signed-token");
    const adapter = vi.fn(async (config) => ({
      data: { ok: true },
      status: 200,
      statusText: "OK",
      headers: {},
      config,
    }));
    api.defaults.adapter = adapter;

    await api.get("/services");

    expect(adapter).toHaveBeenCalledOnce();
    expect(adapter.mock.calls[0][0].headers.Authorization).toBe("Bearer signed-token");
  });
});

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AuthPage from "../pages/AuthPage";
import ProtectedRoute from "../components/ProtectedRoute";
import { AuthProvider } from "./AuthContext";
import { TOKEN_KEY } from "../api/client";
import { authApi } from "../api/endpoints";

vi.mock("../api/endpoints", () => ({
  authApi: {
    login: vi.fn(),
    register: vi.fn(),
    me: vi.fn(),
  },
}));

function renderRoutes(initialEntry = "/login") {
  return render(
    <MemoryRouter initialEntries={[initialEntry]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<AuthPage mode="login" />} />
          <Route path="/register" element={<AuthPage mode="register" />} />
          <Route path="/" element={<p>Workspace home</p>} />
          <Route element={<ProtectedRoute />}>
            <Route path="/private" element={<p>Private workspace</p>} />
          </Route>
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe("authentication and protected routes", () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.clearAllMocks();
  });

  it("stores the JWT returned by login", async () => {
    authApi.login.mockResolvedValue({ accessToken: "jwt-test", user: { email: "member@example.com" } });
    renderRoutes();
    fireEvent.change(screen.getByLabelText("Email address"), { target: { value: "member@example.com" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "password123" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(window.localStorage.getItem(TOKEN_KEY)).toBe("jwt-test"));
  });

  it("registers and then signs in through the established API contract", async () => {
    authApi.register.mockResolvedValue({ user: { email: "new@example.com" } });
    authApi.login.mockResolvedValue({ accessToken: "new-jwt", user: { email: "new@example.com" } });
    renderRoutes("/register");
    fireEvent.change(screen.getByLabelText("Email address"), { target: { value: "new@example.com" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "password123" } });
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    await waitFor(() => expect(window.localStorage.getItem(TOKEN_KEY)).toBe("new-jwt"));
    expect(authApi.register).toHaveBeenCalledWith({ email: "new@example.com", password: "password123" });
    expect(authApi.login).toHaveBeenCalledWith({ email: "new@example.com", password: "password123" });
  });

  it("redirects an unauthenticated visitor away from a protected page", async () => {
    renderRoutes("/private");
    expect(await screen.findByRole("heading", { name: "Welcome back" })).toBeInTheDocument();
  });

  it("renders API login errors for the user", async () => {
    authApi.login.mockRejectedValue(new Error("Invalid credentials"));
    renderRoutes();
    fireEvent.change(screen.getByLabelText("Email address"), { target: { value: "member@example.com" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "password123" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Invalid credentials");
  });
});

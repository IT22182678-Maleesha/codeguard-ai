import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { LoginPage } from "./AuthPages";

vi.mock("../store/auth", () => ({
  useAuthStore: (selector: (state: { user: null; signIn: () => Promise<void> }) => unknown) => selector({ user: null, signIn: async () => undefined }),
}));

describe("login page", () => {
  it("renders the accessible sign-in form", () => {
    render(<MemoryRouter><LoginPage /></MemoryRouter>);
    expect(screen.getByRole("heading", { name: "Welcome back" })).toBeTruthy();
    expect(screen.getByLabelText("Email address")).toBeTruthy();
    expect(screen.getByLabelText("Password")).toBeTruthy();
  });

  it("shows field validation without sending invalid credentials", async () => {
    render(<MemoryRouter><LoginPage /></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: /sign in/i }));
    await waitFor(() => expect(screen.getByText("Enter a valid email address.")).toBeTruthy());
    expect(screen.getByText("Use at least 12 characters.")).toBeTruthy();
  });
});

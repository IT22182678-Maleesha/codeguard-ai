import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../lib/api";
import { WorkspacesPage } from "./Workspaces";

vi.mock("../lib/api", () => ({ api: { get: vi.fn(), post: vi.fn() } }));

describe("workspaces page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.get).mockImplementation(async (path) => path === "/workspaces"
      ? { data: { data: { workspaces: [] } } } as never
      : { data: { data: { workspace: { id: "workspace-1", name: "Platform team", ownerId: "user-1", owner: { id: "user-1", displayName: "Developer" }, _count: { members: 1, repos: 0 }, members: [{ userId: "user-1", role: "OWNER", joinedAt: "2026-12-31", user: { displayName: "Developer" } }], repos: [] } } } } as never);
    vi.mocked(api.post).mockResolvedValue({ data: { data: { workspace: { id: "workspace-1", name: "Platform team" } } } } as never);
  });

  it("creates a workspace and loads its membership details", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={client}><WorkspacesPage /></QueryClientProvider>);
    fireEvent.change(await screen.findByLabelText("Create workspace"), { target: { value: "Platform team" } });
    fireEvent.click(screen.getByRole("button", { name: "Create" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/workspaces", { name: "Platform team" }));
    expect(await screen.findByText("Owned by Developer")).toBeTruthy();
    expect(screen.getByText("OWNER")).toBeTruthy();
  });
});

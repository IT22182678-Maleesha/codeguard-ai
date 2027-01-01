import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../lib/api";
import { WorkspaceInvitationAcceptPage, WorkspacesPage } from "./Workspaces";

vi.mock("../lib/api", () => ({ api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));
vi.mock("../store/auth", () => ({ useAuthStore: (selector: (state: { user: { id: string }; status: string; bootstrap: () => Promise<void> }) => unknown) => selector({ user: { id: "user-1" }, status: "signedIn", bootstrap: async () => undefined }) }));

describe("workspaces page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.get).mockImplementation(async (path) => path === "/workspaces"
      ? { data: { data: { workspaces: [] } } } as never
      : path === "/workspaces/workspace-1/invitations"
        ? { data: { data: { invitations: [] } } } as never
        : { data: { data: { workspace: { id: "workspace-1", name: "Platform team", ownerId: "user-1", owner: { id: "user-1", displayName: "Developer" }, _count: { members: 2, repos: 0 }, members: [{ userId: "user-1", role: "OWNER", joinedAt: "2026-12-31", user: { displayName: "Developer" } }, { userId: "user-2", role: "VIEWER", joinedAt: "2026-12-31", user: { displayName: "Teammate" } }], repos: [] } } } } as never);
    vi.mocked(api.post).mockImplementation(async (path) => path === "/workspaces"
      ? { data: { data: { workspace: { id: "workspace-1", name: "Platform team" } } } } as never
      : { data: { data: { invitation: { id: "inv-1", email: "teammate@example.test", role: "MEMBER", expiresAt: "2027-01-07T00:00:00.000Z" }, delivery: "manual", inviteUrl: "http://localhost:5173/workspaces/accept?token=test-token" } } } as never);
    vi.mocked(api.patch).mockResolvedValue({ data: { data: { member: { userId: "user-2", role: "MEMBER" } } } } as never);
    vi.mocked(api.delete).mockResolvedValue({ status: 204 } as never);
  });

  it("creates a workspace and loads its membership details", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={client}><WorkspacesPage /></QueryClientProvider>);
    fireEvent.change(await screen.findByLabelText("Create workspace"), { target: { value: "Platform team" } });
    fireEvent.click(screen.getByRole("button", { name: "Create" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/workspaces", { name: "Platform team" }));
    expect(await screen.findByText("Owned by Developer")).toBeTruthy();
    expect(screen.getByText("OWNER")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Invite email"), { target: { value: "teammate@example.test" } });
    fireEvent.click(screen.getByRole("button", { name: "Invite" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/workspaces/workspace-1/invitations", { email: "teammate@example.test", role: "MEMBER" }));
    expect(await screen.findByLabelText("Manual invitation link")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Role for Teammate"), { target: { value: "MEMBER" } });
    await waitFor(() => expect(api.patch).toHaveBeenCalledWith("/workspaces/workspace-1/members/user-2", { role: "MEMBER" }));
    vi.spyOn(window, "confirm").mockReturnValue(true);
    fireEvent.click(screen.getByRole("button", { name: "Remove Teammate" }));
    await waitFor(() => expect(api.delete).toHaveBeenCalledWith("/workspaces/workspace-1/members/user-2"));
  });

  it("accepts a one-time invitation for the signed-in user", async () => {
    vi.mocked(api.post).mockResolvedValue({ data: { data: { membership: { workspaceId: "workspace-1", role: "VIEWER" } } } } as never);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={client}><MemoryRouter initialEntries={["/workspaces/accept?token=one-time-token"]}><WorkspaceInvitationAcceptPage /></MemoryRouter></QueryClientProvider>);
    fireEvent.click(await screen.findByRole("button", { name: "Accept invitation" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/workspaces/invitations/accept", { token: "one-time-token" }));
  });
});

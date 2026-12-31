import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../lib/api";
import { IssuesPage } from "./Issues";

vi.mock("../lib/api", () => ({ api: { get: vi.fn(), patch: vi.fn() } }));

describe("issues page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.get).mockResolvedValue({ data: { data: { total: 1, issues: [{ id: "issue-1", title: "Unsafe command", category: "security", severity: "HIGH", description: "Shell execution is enabled.", status: "OPEN", startLine: 4, file: { path: "src/task.ts" }, review: { id: "review-1", title: "task.ts", language: "typescript" } }] } } } as never);
    vi.mocked(api.patch).mockResolvedValue({ data: { data: { issue: { id: "issue-1", status: "RESOLVED" } } } } as never);
  });

  it("loads owned findings and saves a status transition", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={client}><IssuesPage /></QueryClientProvider>);

    expect(await screen.findByText("Unsafe command")).toBeTruthy();
    const select = screen.getByRole("combobox", { name: "Status for Unsafe command" });
    fireEvent.change(select, { target: { value: "RESOLVED" } });
    await waitFor(() => expect(api.patch).toHaveBeenCalledWith("/issues/issue-1/status", { status: "RESOLVED" }));
  });
});

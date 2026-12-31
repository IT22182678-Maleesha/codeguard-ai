import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, CircleAlert, LoaderCircle, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { api } from "../lib/api";
import { Card } from "../components/ui/card";
import { useAuthStore } from "../store/auth";

interface WorkspaceSummary {
  id: string;
  name: string;
  ownerId: string;
  owner: { id: string; displayName: string };
  _count: { members: number; repos: number };
}
interface WorkspaceDetail extends WorkspaceSummary {
  members: { userId: string; role: string; joinedAt: string; user: { displayName: string } }[];
  repos: { id: string; fullName: string; private: boolean; defaultBranch: string | null }[];
}

export function WorkspacesPage() {
  const client = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const [name, setName] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const list = useQuery({ queryKey: ["workspaces"], queryFn: async () => (await api.get<{ data: { workspaces: WorkspaceSummary[] } }>("/workspaces")).data.data.workspaces });
  const detail = useQuery({ queryKey: ["workspace", selectedId], enabled: Boolean(selectedId), queryFn: async () => (await api.get<{ data: { workspace: WorkspaceDetail } }>(`/workspaces/${selectedId}`)).data.data.workspace });
  const create = useMutation({ mutationFn: async () => (await api.post<{ data: { workspace: WorkspaceSummary } }>("/workspaces", { name })).data.data.workspace, onSuccess: async (workspace) => { setName(""); setSelectedId(workspace.id); await client.invalidateQueries({ queryKey: ["workspaces"] }); } });

  return <div className="mx-auto max-w-7xl px-5 py-8 sm:px-8">
    <div className="mb-7"><p className="mb-2 text-xs font-semibold uppercase tracking-[0.2em] text-indigo-300">Team collaboration</p><h1 className="text-3xl font-semibold tracking-tight text-white">Workspaces</h1><p className="mt-2 text-sm text-slate-400">Create team boundaries and inspect their current members and linked repositories.</p></div>
    <div className="grid gap-5 xl:grid-cols-[0.8fr_1.2fr]">
      <Card className="overflow-hidden"><div className="border-b border-white/[0.06] px-5 py-4"><h2 className="font-semibold text-white">Your workspaces</h2><p className="mt-1 text-xs text-slate-500">You can see workspaces you own or have joined.</p></div>{list.isPending ? <p className="p-6 text-sm text-slate-500">Loading workspaces…</p> : list.isError ? <p role="alert" className="p-5 text-sm text-rose-200">Workspaces could not be loaded.</p> : list.data.length === 0 ? <p className="p-6 text-sm text-slate-500">No workspaces yet. Create one below.</p> : <ul className="divide-y divide-white/[0.06]">{list.data.map((workspace) => <li key={workspace.id}><button onClick={() => setSelectedId(workspace.id)} aria-pressed={selectedId === workspace.id} className={`w-full px-5 py-4 text-left transition hover:bg-white/[0.03] ${selectedId === workspace.id ? "bg-indigo-400/[0.06]" : ""}`}><p className="text-sm font-medium text-slate-100">{workspace.name}</p><p className="mt-1 text-[11px] text-slate-500">Owner: {workspace.owner.displayName} · {workspace._count.members} members · {workspace._count.repos} repositories</p></button></li>)}</ul>}
        <form onSubmit={(event) => { event.preventDefault(); create.mutate(); }} className="border-t border-white/[0.06] p-4"><label htmlFor="workspace-name" className="mb-2 block text-xs font-medium text-slate-400">Create workspace</label><div className="flex gap-2"><input id="workspace-name" value={name} onChange={(event) => setName(event.target.value)} minLength={2} maxLength={80} required placeholder="e.g. Platform team" className="min-w-0 flex-1 rounded-md border border-white/10 bg-[#090c14] px-3 py-2 text-sm text-white outline-none focus:border-indigo-400/50" /><button type="submit" disabled={create.isPending || name.trim().length < 2} className="inline-flex items-center gap-2 rounded-md bg-indigo-500 px-3 py-2 text-xs font-medium text-white disabled:opacity-50">{create.isPending ? <LoaderCircle size={14} className="animate-spin" /> : <Plus size={14} />}Create</button></div>{create.isError && <p role="alert" className="mt-2 text-xs text-rose-300">Workspace could not be created.</p>}</form>
      </Card>
      <Card className="min-h-64 overflow-hidden">{!selectedId ? <div className="grid min-h-64 place-items-center p-8 text-center"><div><Building2 className="mx-auto mb-3 text-slate-600" size={25} /><p className="text-sm text-slate-300">Select a workspace</p><p className="mt-1 text-xs text-slate-500">Member access is checked by the API.</p></div></div> : detail.isPending ? <p className="p-6 text-sm text-slate-500">Loading workspace…</p> : detail.isError || !detail.data ? <p role="alert" className="flex items-center gap-2 p-6 text-sm text-rose-200"><CircleAlert size={16} />Workspace details are unavailable.</p> : <><div className="border-b border-white/[0.06] px-5 py-4"><p className="text-xs text-indigo-300">Workspace</p><h2 className="mt-1 text-lg font-semibold text-white">{detail.data.name}</h2><p className="mt-1 text-xs text-slate-500">Owned by {detail.data.owner.displayName}</p></div><div className="grid gap-5 p-5 sm:grid-cols-2"><section><h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-400">Members</h3>{detail.data.members.length ? <ul className="space-y-2">{detail.data.members.map((member) => <li key={member.userId} className="flex items-center justify-between gap-3 text-sm"><span className="text-slate-200">{member.user.displayName}</span><span className="text-[10px] uppercase text-slate-500">{member.role}</span></li>)}</ul> : <p className="text-xs text-slate-500">No members yet.</p>}</section><section><h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-400">Linked repositories</h3>{detail.data.repos.length ? <ul className="space-y-2">{detail.data.repos.map((repo) => <li key={repo.id} className="text-sm text-slate-200">{repo.fullName}<p className="mt-0.5 text-[10px] text-slate-500">{repo.private ? "Private" : "Public"} · {repo.defaultBranch ?? "No default branch"}</p></li>)}</ul> : <p className="text-xs text-slate-500">No repositories linked.</p>}</section></div>{detail.data.ownerId === user?.id && <WorkspaceInvitationsPanel workspaceId={detail.data.id} />}</>}</Card>
    </div>
  </div>;
}

interface WorkspaceInvitation { id: string; email: string; role: "MEMBER" | "VIEWER"; expiresAt: string }
interface InviteResponse { invitation: WorkspaceInvitation; delivery: "sent" | "manual"; inviteUrl?: string }

function WorkspaceInvitationsPanel({ workspaceId }: { workspaceId: string }) {
  const client = useQueryClient();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"MEMBER" | "VIEWER">("MEMBER");
  const [manualUrl, setManualUrl] = useState<string | null>(null);
  const invitations = useQuery({ queryKey: ["workspace-invitations", workspaceId], queryFn: async () => (await api.get<{ data: { invitations: WorkspaceInvitation[] } }>(`/workspaces/${workspaceId}/invitations`)).data.data.invitations });
  const invite = useMutation({ mutationFn: async () => (await api.post<{ data: InviteResponse }>(`/workspaces/${workspaceId}/invitations`, { email, role })).data.data, onSuccess: async (result) => { setEmail(""); setManualUrl(result.inviteUrl ?? null); await client.invalidateQueries({ queryKey: ["workspace-invitations", workspaceId] }); } });
  const revoke = useMutation({ mutationFn: (id: string) => api.delete(`/workspaces/${workspaceId}/invitations/${id}`), onSuccess: () => client.invalidateQueries({ queryKey: ["workspace-invitations", workspaceId] }) });
  return <section className="border-t border-white/[0.06] p-5"><h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400">Invitations</h3><form onSubmit={(event) => { event.preventDefault(); invite.mutate(); }} className="mt-3 flex flex-wrap gap-2"><label htmlFor="invite-email" className="sr-only">Invite email</label><input id="invite-email" type="email" required maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} placeholder="teammate@example.com" className="min-w-48 flex-1 rounded-md border border-white/10 bg-[#090c14] px-3 py-2 text-sm text-white outline-none focus:border-indigo-400/50" /><label htmlFor="invite-role" className="sr-only">Invitation role</label><select id="invite-role" value={role} onChange={(event) => setRole(event.target.value as "MEMBER" | "VIEWER")} className="rounded-md border border-white/10 bg-[#090c14] px-2.5 py-2 text-xs text-slate-300"><option value="MEMBER">Member</option><option value="VIEWER">Viewer</option></select><button type="submit" disabled={invite.isPending} className="rounded-md bg-indigo-500 px-3 py-2 text-xs font-medium text-white disabled:opacity-50">{invite.isPending ? "Sending…" : "Invite"}</button></form>{invite.isError && <p role="alert" className="mt-2 text-xs text-rose-300">Invitation could not be created. Check the email and workspace access.</p>}{manualUrl && <div className="mt-3 rounded-lg border border-indigo-400/20 bg-indigo-400/[0.05] p-3"><p className="text-xs text-indigo-200">Email delivery is not configured. Share this one-time link securely:</p><input aria-label="Manual invitation link" readOnly value={manualUrl} onFocus={(event) => event.currentTarget.select()} className="mt-2 w-full rounded border border-white/10 bg-[#090c14] px-2 py-1.5 text-[11px] text-slate-300" /></div>}{invitations.isPending ? <p className="mt-4 text-xs text-slate-500">Loading pending invitations…</p> : invitations.isError ? <p role="alert" className="mt-3 text-xs text-rose-300">Pending invitations are unavailable.</p> : invitations.data.length ? <ul className="mt-4 space-y-2">{invitations.data.map((item) => <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-white/[0.06] px-3 py-2 text-xs"><span className="text-slate-300">{item.email} · {item.role} · expires {new Date(item.expiresAt).toLocaleDateString()}</span><button onClick={() => revoke.mutate(item.id)} disabled={revoke.isPending} className="text-rose-300 hover:text-rose-200 disabled:opacity-50">Revoke</button></li>)}</ul> : <p className="mt-3 text-xs text-slate-500">No pending invitations.</p>}</section>;
}

export function WorkspaceInvitationAcceptPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const status = useAuthStore((state) => state.status);
  const bootstrap = useAuthStore((state) => state.bootstrap);
  const token = params.get("token");
  const accept = useMutation({ mutationFn: async () => api.post("/workspaces/invitations/accept", { token }), onSuccess: () => navigate("/workspaces", { replace: true }) });
  useEffect(() => { if (status === "loading") void bootstrap(); }, [status, bootstrap]);
  return <div className="mx-auto grid min-h-[70vh] max-w-xl place-items-center px-5"><Card className="w-full p-6">{status === "loading" ? <p className="text-sm text-slate-400">Checking your session…</p> : !token ? <p role="alert" className="text-sm text-rose-200">This invitation link is missing its token.</p> : status === "signedOut" ? <><h1 className="text-xl font-semibold text-white">Accept workspace invitation</h1><p className="mt-2 text-sm text-slate-400">Sign in with the invited email address to continue.</p><Link to="/login" state={{ from: { pathname: "/workspaces/accept", search: `?token=${encodeURIComponent(token)}` } }} className="mt-5 inline-flex rounded-md bg-indigo-500 px-4 py-2 text-sm font-medium text-white">Sign in</Link></> : <><h1 className="text-xl font-semibold text-white">Accept workspace invitation</h1><p className="mt-2 text-sm text-slate-400">This link grants membership to the account email it was sent to.</p><button onClick={() => accept.mutate()} disabled={accept.isPending} className="mt-5 rounded-md bg-indigo-500 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">{accept.isPending ? "Accepting…" : "Accept invitation"}</button>{accept.isError && <p role="alert" className="mt-3 text-xs text-rose-300">Invitation is invalid, expired, or addressed to a different account.</p>}</>}</Card></div>;
}

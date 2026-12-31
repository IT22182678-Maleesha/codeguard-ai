import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, KeyRound, Laptop2, Save, ShieldCheck, X } from "lucide-react";
import { useState } from "react";
import { api } from "../lib/api";
import { useAuthStore } from "../store/auth";
import { Card } from "../components/ui/card";

interface UserProfile { id: string; email: string; displayName: string; platformRole: string; emailVerifiedAt: string | null; createdAt: string }
interface Session { id: string; createdAt: string; expiresAt: string }

export function SettingsPage() {
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const updateName = useAuthStore((state) => state.updateDisplayName);
  const signOut = useAuthStore((state) => state.signOut);
  const [name, setName] = useState(user?.displayName ?? "");
  const profile = useQuery({ queryKey: ["my-profile"], queryFn: async () => (await api.get<{ data: { user: UserProfile } }>("/users/me")).data.data.user });
  const sessions = useQuery({ queryKey: ["my-sessions"], queryFn: async () => (await api.get<{ data: { sessions: Session[]; currentSessionId: string } }>("/auth/sessions")).data.data });
  const save = useMutation({ mutationFn: updateName, onSuccess: () => { void queryClient.invalidateQueries({ queryKey: ["my-profile"] }); } });
  const revoke = useMutation({ mutationFn: async (id: string) => api.delete(`/auth/sessions/${id}`), onSuccess: () => { void queryClient.invalidateQueries({ queryKey: ["my-sessions"] }); } });
  const resend = useMutation({ mutationFn: async () => api.post("/auth/resend-verification", { email: user?.email }) });
  const me = sessions.data?.currentSessionId;

  return <div className="mx-auto max-w-4xl px-5 py-8 sm:px-8">
    <p className="mb-2 text-xs font-semibold uppercase tracking-[0.2em] text-indigo-300">Account</p>
    <h1 className="text-3xl font-semibold tracking-tight text-white">Settings</h1>
    <p className="mt-2 text-sm text-slate-400">Manage your profile and active sign-in sessions.</p>
    <div className="mt-7 grid gap-5">
      <Card className="p-6">
        <div className="mb-5 flex items-center gap-3"><span className="grid size-9 place-items-center rounded-lg bg-indigo-400/10 text-indigo-300"><ShieldCheck size={18} /></span><div><h2 className="font-semibold text-white">Profile</h2><p className="text-xs text-slate-500">Your account identity and verification status.</p></div></div>
        {profile.isError && <p role="alert" className="mb-4 text-sm text-rose-300">Profile could not be loaded.</p>}
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="text-xs font-medium text-slate-400">Display name<input value={name} onChange={(event) => setName(event.target.value)} className="mt-2 h-10 w-full rounded-lg border border-white/10 bg-[#0a0e17] px-3 text-sm text-white outline-none focus:border-indigo-400/50" /></label>
          <label className="text-xs font-medium text-slate-400">Email address<input readOnly value={profile.data?.email ?? user?.email ?? ""} className="mt-2 h-10 w-full rounded-lg border border-white/[0.06] bg-white/[0.025] px-3 text-sm text-slate-400 outline-none" /></label>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          {profile.data?.emailVerifiedAt ? <span className="inline-flex items-center gap-1.5 text-xs text-emerald-300"><Check size={14} /> Email verified</span> : <><span className="text-xs text-amber-300">Email not verified</span><button onClick={() => resend.mutate()} className="text-xs text-indigo-300 hover:text-indigo-200">Resend verification</button></>}
          <button disabled={save.isPending || name.trim().length < 2} onClick={() => save.mutate(name.trim())} className="ml-auto inline-flex h-9 items-center gap-2 rounded-lg bg-indigo-500 px-3 text-xs font-semibold text-white hover:bg-indigo-400 disabled:opacity-50"><Save size={14} />{save.isSuccess ? "Saved" : "Save profile"}</button>
        </div>
        {resend.isSuccess && <p role="status" className="mt-3 text-xs text-emerald-300">If this account needs verification, a message has been sent.</p>}
        {save.isError && <p role="alert" className="mt-3 text-xs text-rose-300">Profile could not be saved.</p>}
      </Card>
      <Card className="p-6">
        <div className="mb-5 flex items-center gap-3"><span className="grid size-9 place-items-center rounded-lg bg-indigo-400/10 text-indigo-300"><KeyRound size={18} /></span><div><h2 className="font-semibold text-white">Active sessions</h2><p className="text-xs text-slate-500">Revoke access from a session you no longer use.</p></div></div>
        {sessions.isLoading ? <div className="h-12 animate-pulse rounded-lg bg-white/[0.04]" /> : sessions.isError ? <p role="alert" className="text-sm text-rose-300">Sessions could not be loaded.</p> : sessions.data?.sessions.map((session) => <div key={session.id} className="flex items-center gap-3 border-t border-white/[0.06] py-3 first:border-0"><Laptop2 size={17} className="text-slate-500" /><div className="min-w-0 flex-1"><p className="text-sm text-slate-200">{session.id === me ? "This session" : "Signed-in session"}</p><p className="mt-0.5 text-xs text-slate-500">Started {new Date(session.createdAt).toLocaleString()} · Expires {new Date(session.expiresAt).toLocaleDateString()}</p></div><button disabled={revoke.isPending} aria-label={`Revoke ${session.id === me ? "this" : "session"}`} onClick={() => { if (session.id === me) void signOut(); else revoke.mutate(session.id); }} className="rounded-lg p-2 text-slate-500 hover:bg-rose-400/10 hover:text-rose-300"><X size={16} /></button></div>)}
        {sessions.data?.sessions.length === 0 && <p className="text-sm text-slate-500">No active sessions.</p>}
      </Card>
    </div>
  </div>;
}

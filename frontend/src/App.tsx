import { QueryClient, QueryClientProvider, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, Boxes, ChevronDown, Code2, GitBranch, LayoutDashboard, ListChecks, Menu, Search, Settings2, ShieldCheck, X } from "lucide-react";
import { lazy, Suspense, useEffect, useState } from "react";
import { BrowserRouter, Link, NavLink, Navigate, Route, Routes, useNavigate } from "react-router";
import { useAuthStore } from "./store/auth";
import { api } from "./lib/api";

const LoginPage = lazy(() => import("./pages/AuthPages").then((module) => ({ default: module.LoginPage })));
const RegisterPage = lazy(() => import("./pages/AuthPages").then((module) => ({ default: module.RegisterPage })));
const ForgotPasswordPage = lazy(() => import("./pages/AuthPages").then((module) => ({ default: module.ForgotPasswordPage })));
const VerifyEmailPage = lazy(() => import("./pages/AuthPages").then((module) => ({ default: module.VerifyEmailPage })));
const ResetPasswordPage = lazy(() => import("./pages/AuthPages").then((module) => ({ default: module.ResetPasswordPage })));
const Dashboard = lazy(() => import("./pages/Dashboard").then((module) => ({ default: module.Dashboard })));
const SettingsPage = lazy(() => import("./pages/Settings").then((module) => ({ default: module.SettingsPage })));
const NewReviewPage = lazy(() => import("./pages/ReviewPages").then((module) => ({ default: module.NewReviewPage })));
const ReviewDetailPage = lazy(() => import("./pages/ReviewPages").then((module) => ({ default: module.ReviewDetailPage })));
const ReviewListPage = lazy(() => import("./pages/ReviewPages").then((module) => ({ default: module.ReviewListPage })));
const RepositoriesPage = lazy(() => import("./pages/Repositories").then((module) => ({ default: module.RepositoriesPage })));
const IssuesPage = lazy(() => import("./pages/Issues").then((module) => ({ default: module.IssuesPage })));
const WorkspacesPage = lazy(() => import("./pages/Workspaces").then((module) => ({ default: module.WorkspacesPage })));
const WorkspaceInvitationAcceptPage = lazy(() => import("./pages/Workspaces").then((module) => ({ default: module.WorkspaceInvitationAcceptPage })));

const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000 } } });
const navigation = [
  { label: "Overview", to: "/", icon: LayoutDashboard },
  { label: "Code reviews", to: "/reviews", icon: Code2 },
  { label: "Issues", to: "/issues", icon: ListChecks },
  { label: "Workspaces", to: "/workspaces", icon: Boxes },
  { label: "Repositories", to: "/repositories", icon: GitBranch },
];

interface NotificationItem { id: string; kind: string; payload: unknown; readAt: string | null; createdAt: string }

function NotificationBell() {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const client = useQueryClient();
  const query = useQuery({ queryKey: ["notifications"], enabled: open, queryFn: async () => (await api.get<{ data: { notifications: NotificationItem[]; unreadCount: number } }>("/notifications")).data.data });
  const markAll = useMutation({ mutationFn: () => api.post("/notifications/read-all"), onSuccess: () => client.invalidateQueries({ queryKey: ["notifications"] }) });
  const markRead = useMutation({ mutationFn: (id: string) => api.patch(`/notifications/${id}/read`), onSuccess: () => client.invalidateQueries({ queryKey: ["notifications"] }) });
  return <div className="relative"><button aria-label="Notifications" aria-expanded={open} onClick={() => setOpen((value) => !value)} className="relative rounded-lg p-2 text-slate-500 hover:bg-white/[0.05] hover:text-white"><Bell size={17} />{Boolean(query.data?.unreadCount) && <span className="absolute right-1 top-1 size-2 rounded-full bg-indigo-400" />}</button>{open && <div className="absolute right-0 top-11 z-30 w-80 overflow-hidden rounded-xl border border-white/10 bg-[#111621] shadow-2xl"><div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-3"><p className="text-xs font-semibold text-white">Notifications</p>{Boolean(query.data?.unreadCount) && <button onClick={() => markAll.mutate()} className="text-[10px] text-indigo-300 hover:text-indigo-200">Mark all read</button>}</div>{query.isPending ? <p className="p-4 text-xs text-slate-500">Loading notifications…</p> : query.isError ? <p className="p-4 text-xs text-rose-300">Notifications unavailable.</p> : query.data?.notifications.length ? <ul className="max-h-80 overflow-y-auto">{query.data.notifications.map((item) => { const payload = typeof item.payload === "object" && item.payload !== null ? item.payload as Record<string, unknown> : {}; const reviewId = typeof payload.reviewId === "string" ? payload.reviewId : null; const title = typeof payload.title === "string" ? payload.title : item.kind.replaceAll(".", " "); return <li key={item.id}><button onClick={() => { markRead.mutate(item.id); setOpen(false); if (reviewId) navigate(`/reviews/${reviewId}`); }} className={`w-full border-b border-white/[0.04] px-4 py-3 text-left hover:bg-white/[0.03] ${item.readAt ? "opacity-60" : ""}`}><p className="text-xs font-medium text-slate-200">{title}</p><p className="mt-1 text-[10px] text-slate-500">Review completed · {new Date(item.createdAt).toLocaleString()}</p></button></li>; })}</ul> : <p className="p-4 text-xs text-slate-500">No notifications yet.</p>}</div>}</div>;
}

function Shell() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const user = useAuthStore((state) => state.user);
  const signOut = useAuthStore((state) => state.signOut);
  return (
    <div className="min-h-screen bg-[#090c14] text-slate-100">
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-64 border-r border-white/[0.06] bg-[#0c1019] lg:block">
        <Link to="/" className="flex h-16 items-center gap-3 border-b border-white/[0.06] px-5">
          <span className="grid size-8 place-items-center rounded-lg bg-indigo-500 text-white"><ShieldCheck size={18} /></span>
          <span className="text-sm font-semibold tracking-tight text-white">CodeGuard <span className="text-indigo-300">AI</span></span>
        </Link>
        <div className="px-3 pt-7">
          <p className="mb-3 px-3 text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-600">Workspace</p>
          {navigation.map(({ label, to, icon: Icon }) => <NavLink key={label} to={to} className={({ isActive }) => `mb-1 flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition ${isActive ? "bg-indigo-400/10 font-medium text-indigo-200" : "text-slate-400 hover:bg-white/[0.04] hover:text-slate-200"}`}><Icon size={17} />{label}</NavLink>)}
        </div>
        <div className="absolute inset-x-3 bottom-4 rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
          <div className="flex items-center gap-2"><span className="size-2 rounded-full bg-emerald-400" /><span className="text-xs font-medium text-slate-300">Static analysis ready</span></div>
          <p className="mt-2 text-[11px] leading-relaxed text-slate-500">AI review is optional. Your source stays local unless you enable an external provider.</p>
        </div>
      </aside>
      <div className="lg:pl-64">
        <header className="sticky top-0 z-10 flex h-16 items-center justify-between border-b border-white/[0.06] bg-[#090c14]/90 px-5 backdrop-blur sm:px-8">
          <Link to="/" className="flex items-center gap-2 lg:hidden"><span className="grid size-8 place-items-center rounded-lg bg-indigo-500 text-white"><ShieldCheck size={17} /></span><span className="text-xs font-semibold text-white">CodeGuard <span className="text-indigo-300">AI</span></span></Link>
          <button aria-label={mobileOpen ? "Close navigation" : "Open navigation"} aria-expanded={mobileOpen} onClick={() => setMobileOpen((open) => !open)} className="rounded-lg p-2 text-slate-400 hover:bg-white/[0.05] lg:hidden">{mobileOpen ? <X size={18} /> : <Menu size={18} />}</button>
          {mobileOpen && <nav aria-label="Mobile navigation" className="absolute inset-x-0 top-16 border-b border-white/[0.08] bg-[#0c1019] p-3 shadow-xl lg:hidden">{navigation.map(({ label, to, icon: Icon }) => <NavLink onClick={() => setMobileOpen(false)} key={label} to={to} className={({ isActive }) => `mb-1 flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm ${isActive ? "bg-indigo-400/10 text-indigo-200" : "text-slate-400 hover:bg-white/[0.04]"}`}><Icon size={17} />{label}</NavLink>)}</nav>}
          <div className="relative hidden w-72 sm:block"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" /><input aria-label="Search" placeholder="Search reviews, repositories..." className="h-9 w-full rounded-lg border border-white/[0.07] bg-white/[0.025] pl-9 pr-3 text-xs text-slate-200 outline-none placeholder:text-slate-600 focus:border-indigo-400/40" /></div>
          <div className="flex items-center gap-3 sm:ml-auto"><NotificationBell /><Link aria-label="Settings" to="/settings" className="rounded-lg p-2 text-slate-500 hover:bg-white/[0.05] hover:text-white"><Settings2 size={17} /></Link><div className="ml-1 flex items-center gap-2 border-l border-white/[0.07] pl-4"><span className="grid size-8 place-items-center rounded-full bg-slate-700 text-xs font-semibold text-slate-200">{user?.displayName.slice(0, 1).toUpperCase() ?? "D"}</span><span className="hidden text-xs text-slate-300 md:block">{user?.displayName ?? "Developer"}</span><button onClick={() => void signOut()} className="text-xs text-slate-500 hover:text-slate-200">Sign out</button><ChevronDown size={14} className="text-slate-500" /></div></div>
        </header>
        <main><Suspense fallback={<div className="p-8 text-sm text-slate-500">Loading workspace...</div>}><Routes><Route path="/" element={<Dashboard />} /><Route path="/settings" element={<SettingsPage />} /><Route path="/repositories" element={<RepositoriesPage />} /><Route path="/issues" element={<IssuesPage />} /><Route path="/workspaces" element={<WorkspacesPage />} /><Route path="/reviews" element={<ReviewListPage />} /><Route path="/reviews/new" element={<NewReviewPage />} /><Route path="/reviews/:id" element={<ReviewDetailPage />} /><Route path="*" element={<Dashboard />} /></Routes></Suspense></main>
      </div>
    </div>
  );
}

function ProtectedApp() {
  const status = useAuthStore((state) => state.status);
  const bootstrap = useAuthStore((state) => state.bootstrap);
  useEffect(() => { if (status === "loading") void bootstrap(); }, [status, bootstrap]);
  if (status === "loading") return <div className="grid min-h-screen place-items-center bg-[#090c14] text-sm text-slate-500">Loading your workspace...</div>;
  if (status === "signedOut") return <Navigate to="/login" replace />;
  return <Shell />;
}

export default function App() {
  return <QueryClientProvider client={queryClient}><BrowserRouter><Suspense fallback={<div className="grid min-h-screen place-items-center bg-[#090c14] text-sm text-slate-500">Loading CodeGuard...</div>}><Routes><Route path="/login" element={<LoginPage />} /><Route path="/register" element={<RegisterPage />} /><Route path="/forgot-password" element={<ForgotPasswordPage />} /><Route path="/verify-email" element={<VerifyEmailPage />} /><Route path="/reset-password" element={<ResetPasswordPage />} /><Route path="/workspaces/accept" element={<WorkspaceInvitationAcceptPage />} /><Route path="*" element={<ProtectedApp />} /></Routes></Suspense></BrowserRouter></QueryClientProvider>;
}

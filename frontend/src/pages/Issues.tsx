import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleAlert, ListChecks } from "lucide-react";
import { api } from "../lib/api";
import { Card } from "../components/ui/card";

type IssueStatus = "OPEN" | "IN_PROGRESS" | "RESOLVED" | "FALSE_POSITIVE" | "ACCEPTED_RISK";
interface IssueItem {
  id: string;
  title: string;
  category: string;
  severity: string;
  description: string;
  status: IssueStatus;
  startLine: number | null;
  file: { path: string } | null;
  review: { id: string; title: string; language: string };
}

const statuses: { value: IssueStatus; label: string }[] = [
  { value: "OPEN", label: "Open" },
  { value: "IN_PROGRESS", label: "In progress" },
  { value: "RESOLVED", label: "Resolved" },
  { value: "FALSE_POSITIVE", label: "False positive" },
  { value: "ACCEPTED_RISK", label: "Accepted risk" },
];

export function IssuesPage() {
  const queryClient = useQueryClient();
  const issues = useQuery({ queryKey: ["issues"], queryFn: async () => (await api.get<{ data: { issues: IssueItem[]; total: number } }>("/issues?limit=100")).data.data });
  const updateStatus = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: IssueStatus }) => (await api.patch(`/issues/${id}/status`, { status })).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["issues"] }),
  });

  return <div className="mx-auto max-w-7xl px-5 py-8 sm:px-8">
    <div className="mb-7"><p className="mb-2 text-xs font-semibold uppercase tracking-[0.2em] text-indigo-300">Triage</p><h1 className="text-3xl font-semibold tracking-tight text-white">Issues</h1><p className="mt-2 text-sm text-slate-400">Track findings from your own code reviews and record how you handled them.</p></div>
    {issues.isPending ? <Card className="p-8 text-center text-sm text-slate-500">Loading issues…</Card> : issues.isError ? <Card className="flex items-center gap-3 p-5 text-sm text-rose-200"><CircleAlert size={17} />Issues could not be loaded. Check the API and database connection.</Card> : issues.data.issues.length === 0 ? <Card className="p-12 text-center"><ListChecks className="mx-auto mb-3 text-slate-600" size={24} /><p className="text-sm text-slate-300">No findings to triage</p><p className="mt-1 text-xs text-slate-500">Completed reviews with findings appear here.</p></Card> : <Card className="overflow-hidden"><div className="flex items-center justify-between border-b border-white/[0.06] px-5 py-3 text-xs text-slate-500"><span>{issues.data.total} findings</span><span>Only reviews you own are shown</span></div><ul className="divide-y divide-white/[0.06]">{issues.data.issues.map((issue) => <li key={issue.id} className="flex flex-wrap items-start justify-between gap-4 px-5 py-4"><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><span className="font-mono text-xs text-indigo-200">{issue.title}</span><span className={`rounded px-1.5 py-0.5 text-[10px] uppercase ${issue.severity === "CRITICAL" || issue.severity === "HIGH" ? "bg-rose-400/10 text-rose-300" : "bg-amber-300/10 text-amber-200"}`}>{issue.severity}</span></div><p className="mt-2 text-sm leading-relaxed text-slate-300">{issue.description}</p><p className="mt-2 text-[11px] text-slate-500">{issue.review.title} · {issue.file?.path ?? "Unknown file"}{issue.startLine ? `:${issue.startLine}` : ""} · {issue.category}</p></div><label className="sr-only" htmlFor={`issue-status-${issue.id}`}>Status for {issue.title}</label><select id={`issue-status-${issue.id}`} value={issue.status} disabled={updateStatus.isPending} onChange={(event) => updateStatus.mutate({ id: issue.id, status: event.target.value as IssueStatus })} className="rounded-md border border-white/10 bg-[#090c14] px-2.5 py-2 text-xs text-slate-300 disabled:opacity-50">{statuses.map((status) => <option key={status.value} value={status.value}>{status.label}</option>)}</select></li>)}</ul>{updateStatus.isError && <p role="alert" className="border-t border-rose-400/10 px-5 py-3 text-xs text-rose-300">Issue status could not be saved. Reload the page and try again.</p>}</Card>}
  </div>;
}

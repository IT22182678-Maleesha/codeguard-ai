import { useQuery } from "@tanstack/react-query";
import { Activity, ArrowUpRight, Code2, GitBranch, ShieldAlert } from "lucide-react";
import { Link } from "react-router";
import { getDashboardSummary } from "../lib/api";
import { Card } from "../components/ui/card";

const metrics = [
  { key: "reviewCount", label: "Code reviews", icon: Code2 },
  { key: "repositoryCount", label: "Repositories", icon: GitBranch },
  { key: "issueCount", label: "Findings", icon: ShieldAlert },
] as const;

export function Dashboard() {
  const query = useQuery({ queryKey: ["dashboard-summary"], queryFn: getDashboardSummary, retry: 1 });

  return (
    <div className="mx-auto max-w-7xl px-5 py-8 sm:px-8">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-[0.2em] text-indigo-300">Overview</p>
          <h1 className="text-3xl font-semibold tracking-tight text-white">Good morning, developer</h1>
          <p className="mt-2 text-sm text-slate-400">Your code quality workspace at a glance.</p>
        </div>
        <Link to="/reviews/new" className="inline-flex items-center gap-2 rounded-lg bg-indigo-500 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-300">
          New review <ArrowUpRight size={16} />
        </Link>
      </div>

      {query.isError && <div role="status" className="mb-5 rounded-lg border border-amber-400/20 bg-amber-400/[0.06] p-3 text-sm text-amber-200">Dashboard data is unavailable. Start the API and database to load your workspace.</div>}

      <section aria-label="Code quality metrics" className="grid gap-4 sm:grid-cols-3">
        {metrics.map(({ key, label, icon: Icon }) => (
          <Card key={key} className="p-5">
            <div className="mb-5 flex items-center justify-between">
              <span className="text-sm text-slate-400">{label}</span>
              <span className="rounded-lg bg-indigo-400/10 p-2 text-indigo-300"><Icon size={17} /></span>
            </div>
            <div className="text-3xl font-semibold text-white">{query.isPending ? <span className="inline-block h-8 w-14 animate-pulse rounded bg-white/10" /> : query.data?.[key] ?? "—"}</div>
            <p className="mt-2 text-xs text-slate-500">{query.isError ? "Could not load from API" : "From your saved reviews"}</p>
          </Card>
        ))}
      </section>

      <section className="mt-6 grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <Card className="min-h-72 p-6">
          <div className="mb-8 flex items-center justify-between">
            <div><h2 className="font-semibold text-white">Quality activity</h2><p className="mt-1 text-xs text-slate-500">Review history over time</p></div>
            <Activity size={18} className="text-slate-500" />
          </div>
          <div className="flex h-40 flex-col items-center justify-center rounded-lg border border-dashed border-white/[0.08] text-center">
            <Activity size={22} className="mb-3 text-slate-600" />
            <p className="text-sm text-slate-400">No review activity yet</p>
            <p className="mt-1 text-xs text-slate-600">Submit code to start tracking quality trends.</p>
          </div>
        </Card>
        <Card className="min-h-72 p-6">
          <h2 className="font-semibold text-white">Recent reviews</h2>
          {query.data?.recentReviews.length ? <ul className="mt-4 divide-y divide-white/[0.06]">{query.data.recentReviews.map((review) => <li key={review.id}><Link to={`/reviews/${review.id}`} className="flex items-center justify-between gap-3 py-3 hover:text-white"><div className="min-w-0"><p className="truncate text-sm text-slate-300">{review.title}</p><p className="mt-1 text-[11px] text-slate-600">{review._count.issues} findings · {new Date(review.createdAt).toLocaleDateString()}</p></div><span className="shrink-0 text-xs text-slate-500">{review.score ? `${review.score.overall}/100` : review.status.toLowerCase()}</span></Link></li>)}</ul> : <div className="flex h-56 flex-col items-center justify-center text-center"><Code2 size={22} className="mb-3 text-slate-600" /><p className="text-sm text-slate-400">Your reviews will appear here</p><p className="mt-1 text-xs text-slate-600">Submit a file to begin tracking results.</p></div>}
        </Card>
      </section>
    </div>
  );
}

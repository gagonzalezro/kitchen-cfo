"use client";

import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  CheckCircle2,
  XCircle,
  Clock,
  RefreshCw,
  AlertTriangle,
  Download,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import type { EngineHealthResult, RunSummary } from "@/app/api/admin/engine-health/route";

const STATUS_ICON: Record<string, React.ReactNode> = {
  DONE: <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />,
  RUNNING: <Clock className="h-3.5 w-3.5 text-blue-400 animate-pulse" />,
  METRICS_DONE: <Clock className="h-3.5 w-3.5 text-blue-400" />,
  NARRATIVE_DONE: <Clock className="h-3.5 w-3.5 text-blue-400" />,
  FAILED_FINAL: <XCircle className="h-3.5 w-3.5 text-red-400" />,
  FAILED_RETRYABLE: <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />,
};

const STATUS_LABEL: Record<string, string> = {
  DONE: "Done",
  RUNNING: "Running",
  METRICS_DONE: "Metrics done",
  NARRATIVE_DONE: "Narrative done",
  FAILED_FINAL: "Failed",
  FAILED_RETRYABLE: "Failed (retry)",
};

function formatDuration(ms: number | null): string {
  if (ms === null) return "—";
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

function formatRelative(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

function RunRow({ run }: { run: RunSummary }) {
  return (
    <div className="flex items-center gap-2 py-1.5 text-sm border-b border-zinc-800 last:border-0">
      <span className="shrink-0">{STATUS_ICON[run.status] ?? <Clock className="h-3.5 w-3.5 text-zinc-500" />}</span>
      <span className="font-mono text-zinc-400 w-24 shrink-0">{run.weekStart}</span>
      <span className="text-zinc-500 text-xs w-20 shrink-0">{STATUS_LABEL[run.status] ?? run.status}</span>
      <span className="text-zinc-500 text-xs w-16 shrink-0 font-mono">{formatDuration(run.durationMs)}</span>
      <span className="text-zinc-500 text-xs flex-1 truncate">{run.error ?? formatRelative(run.startedAt)}</span>
    </div>
  );
}

export function EngineHealthCard() {
  const [data, setData] = useState<EngineHealthResult | null>(null);
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/engine-health");
      if (res.ok) setData(await res.json());
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  const rateColor =
    !data ? "bg-zinc-800 text-zinc-400"
    : data.successRate7d >= 90 ? "bg-emerald-900/40 text-emerald-400"
    : data.successRate7d >= 70 ? "bg-amber-900/40 text-amber-400"
    : "bg-red-900/40 text-red-400";

  return (
    <Card className="bg-zinc-900 border-zinc-800">
      <CardHeader className="flex flex-row items-center justify-between pb-2 pt-4 px-4">
        <CardTitle className="text-sm font-medium text-zinc-300">Engine Health</CardTitle>
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7 text-zinc-500 hover:text-zinc-300"
            asChild
          >
            <Link href="/api/admin/export?type=engine-runs" aria-label="Export engine runs CSV">
              <Download className="h-3.5 w-3.5" />
            </Link>
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7 text-zinc-500 hover:text-zinc-300"
            onClick={load}
            disabled={loading}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          </Button>
        </div>
      </CardHeader>

      <CardContent className="px-4 pb-4">
        {loading && !data ? (
          <div className="space-y-2">
            <Skeleton className="h-4 w-40 bg-zinc-800" />
            <Skeleton className="h-4 w-full bg-zinc-800" />
            <Skeleton className="h-4 w-full bg-zinc-800" />
          </div>
        ) : !data ? (
          <p className="text-xs text-zinc-500">Unable to load engine health.</p>
        ) : (
          <div className="space-y-3">
            {/* Summary row */}
            <div className="flex items-center gap-3">
              <Badge className={`text-xs font-mono px-2 py-0.5 rounded ${rateColor}`}>
                {data.successRate7d}% (7d)
              </Badge>
              <span className="text-xs text-zinc-500">
                {data.totalRuns} run{data.totalRuns !== 1 ? "s" : ""} total
                {data.failedRuns > 0 && ` · ${data.failedRuns} failed`}
              </span>
            </div>

            {/* Recent runs */}
            {data.recentRuns.length === 0 ? (
              <p className="text-xs text-zinc-500">No runs yet.</p>
            ) : (
              <div>
                <p className="text-xs text-zinc-500 mb-1.5 uppercase tracking-wider">Recent runs</p>
                {data.recentRuns.slice(0, 8).map((r) => (
                  <RunRow key={r.id} run={r} />
                ))}
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

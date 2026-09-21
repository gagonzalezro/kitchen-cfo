"use client";

// src/components/reports/chef-action-checklist.tsx
// Chef Control Loop checklist: owner + due date per action, tap-to-complete,
// and week N+1 auto-verification badges ("Down $120" vs "Still $260").
// Mobile-first: large tap targets, stacked layout, 375px safe.

import { useState } from "react";
import { CheckCircle2, Circle, TrendingDown, TrendingUp, Minus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { formatAud } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { SerializedChefAction } from "@/services/chef-actions/chef-action-service";
import { ReportPanel } from "./report-panel";
import { HealthyState } from "./healthy-state";

type ChecklistProps = {
  initialActions: SerializedChefAction[];
};

const OWNER_LABEL: Record<string, string> = {
  KITCHEN: "Kitchen",
  OWNER: "Owner",
  SHARED: "Shared",
};

function VerificationBadge({ action }: { action: SerializedChefAction }) {
  if (!action.verifiedOutcome) return null;
  const delta = action.verifiedDeltaAud ?? 0;
  if (action.verifiedOutcome === "improved") {
    return (
      <Badge
        variant="outline"
        className="rounded-full border-(--tone-success-border) bg-(--tone-success-bg)/35 px-2.5 py-1 text-[0.68rem] text-(--tone-success-foreground)"
      >
        <TrendingDown data-icon="inline-start" />
        Down {formatAud(delta)} vs last week (observed)
      </Badge>
    );
  }
  if (action.verifiedOutcome === "worsened") {
    return (
      <Badge
        variant="outline"
        className="rounded-full border-(--tone-danger-border) bg-(--tone-danger-bg)/35 px-2.5 py-1 text-[0.68rem] text-(--tone-danger-foreground)"
      >
        <TrendingUp data-icon="inline-start" />
        Still off by {formatAud(Math.abs(delta))}
      </Badge>
    );
  }
  return (
    <Badge variant="outline" className="rounded-full px-2.5 py-1 text-[0.68rem]">
      <Minus data-icon="inline-start" />
      Steady — monitor
    </Badge>
  );
}

export function ChefActionChecklist({ initialActions }: ChecklistProps) {
  const [actions, setActions] = useState<SerializedChefAction[]>(initialActions);
  const [pendingId, setPendingId] = useState<string | null>(null);

  async function patch(id: string, body: Record<string, unknown>) {
    setPendingId(id);
    try {
      const res = await fetch(`/api/chef-actions/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return;
      setActions((prev) => prev.map((a) => (a.id === id ? (data.action as SerializedChefAction) : a)));
    } finally {
      setPendingId(null);
    }
  }

  function toggle(action: SerializedChefAction) {
    const done = action.status === "DONE" || action.status === "VERIFIED";
    if (action.status === "VERIFIED") return; // system-closed, read-only
    void patch(action.id, { status: done ? "PENDING" : "DONE" });
  }

  const openCount = actions.filter((a) => a.status === "PENDING").length;

  return (
    <ReportPanel
      title="This week's checklist"
      description={
        openCount > 0
          ? `${openCount} open action${openCount > 1 ? "s" : ""} — tap to mark done. Outcomes are checked automatically next week.`
          : "All actions closed — outcomes were checked against next week's spend."
      }
      icon={CheckCircle2}
      tone="default"
    >
      {actions.length > 0 ? (
        <ul className="flex flex-col gap-3">
          {actions.map((action) => {
            const done = action.status === "DONE" || action.status === "VERIFIED";
            const locked = action.status === "VERIFIED";
            return (
              <li
                key={action.id}
                className={cn(
                  "rounded-[1.15rem] border border-border/55 bg-background/40 px-4 py-4",
                  done && "opacity-80",
                )}
              >
                <div className="flex items-start gap-3">
                  <button
                    type="button"
                    onClick={() => toggle(action)}
                    disabled={locked || pendingId === action.id}
                    aria-pressed={done}
                    aria-label={done ? `Reopen: ${action.title}` : `Mark done: ${action.title}`}
                    className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full border border-border/60 bg-background transition-colors disabled:opacity-60"
                  >
                    {done ? (
                      <CheckCircle2 className="size-5 text-(--tone-success-foreground)" />
                    ) : (
                      <Circle className="size-5 text-muted-foreground" />
                    )}
                  </button>
                  <div className="min-w-0 flex-1">
                    <p
                      className={cn(
                        "text-sm leading-6 text-foreground",
                        done && "line-through decoration-muted-foreground/60",
                      )}
                    >
                      {action.title}
                    </p>
                    {action.detail && (
                      <p className="mt-0.5 text-xs text-muted-foreground">{action.detail}</p>
                    )}
                    {action.verificationNote && (
                      <p className="mt-1 text-xs font-medium text-foreground">
                        {action.verificationNote}
                      </p>
                    )}
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <VerificationBadge action={action} />
                      {action.status === "VERIFIED" && (
                        <Badge variant="secondary" className="rounded-full text-[0.68rem]">
                          Verified
                        </Badge>
                      )}
                      {action.status === "SKIPPED" && (
                        <Badge variant="outline" className="rounded-full text-[0.68rem]">
                          Skipped
                        </Badge>
                      )}
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        Owner
                        <select
                          value={action.owner}
                          disabled={locked || pendingId === action.id}
                          onChange={(e) => void patch(action.id, { owner: e.target.value })}
                          aria-label={`Owner for: ${action.title}`}
                          className="rounded-md border border-border/60 bg-background px-2 py-1 text-xs text-foreground"
                        >
                          {Object.entries(OWNER_LABEL).map(([value, label]) => (
                            <option key={value} value={value}>
                              {label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        Due
                        <input
                          type="date"
                          value={action.dueDate ?? ""}
                          disabled={locked || pendingId === action.id}
                          onChange={(e) =>
                            void patch(action.id, { dueDate: e.target.value || null })
                          }
                          aria-label={`Due date for: ${action.title}`}
                          className="rounded-md border border-border/60 bg-background px-2 py-1 text-xs text-foreground"
                        />
                      </label>
                    </div>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <HealthyState
          icon={CheckCircle2}
          title="No checklist for this report"
          description="Actions materialize when the weekly report generates."
        />
      )}
    </ReportPanel>
  );
}

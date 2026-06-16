"use client";

// Mobile-first daily prep checklist for the kitchen.
// Big touch targets, optimistic updates, end-of-day semáforo feedback
// that feeds the suggestion engine.

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Minus,
  Plus,
  Settings2,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

type Feedback = "LEFTOVER" | "JUST_RIGHT" | "RAN_OUT";

interface PrepTaskDto {
  id: string;
  suggestedQty: string;
  plannedQty: string | null;
  status: "PENDING" | "DONE";
  feedback: Feedback | null;
  feedbackQty: string | null;
  prepItem: {
    id: string;
    name: string;
    type: "PREPARATION" | "INGREDIENT";
    unitLabel: string;
    station: string | null;
  };
}

interface DayResponse {
  date: string;
  tasks: PrepTaskDto[];
}

const FEEDBACK_OPTIONS: {
  value: Feedback;
  label: string;
  activeClass: string;
}[] = [
  {
    value: "LEFTOVER",
    label: "Sobró",
    activeClass: "border-amber-500/60 bg-amber-500/15 text-amber-500",
  },
  {
    value: "JUST_RIGHT",
    label: "Justo",
    activeClass: "border-emerald-500/60 bg-emerald-500/15 text-emerald-500",
  },
  {
    value: "RAN_OUT",
    label: "Faltó",
    activeClass: "border-red-500/60 bg-red-500/15 text-red-500",
  },
];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function todayYmd(): string {
  return new Intl.DateTimeFormat("en-CA").format(new Date());
}

function shiftYmd(ymd: string, days: number): string {
  const d = new Date(`${ymd}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function formatDayHeading(ymd: string): { weekday: string; rest: string } {
  const d = new Date(`${ymd}T00:00:00.000Z`);
  return {
    weekday: d.toLocaleDateString("en-AU", { weekday: "long", timeZone: "UTC" }),
    rest: d.toLocaleDateString("en-AU", {
      day: "numeric",
      month: "short",
      timeZone: "UTC",
    }),
  };
}

function formatQty(value: string | number): string {
  const n = Number(value);
  if (Number.isNaN(n)) return "0";
  return n % 1 === 0 ? String(n) : String(Number(n.toFixed(3)));
}

function qtyStep(qty: number): number {
  return qty >= 20 ? 1 : 0.5;
}

export function PrepListPage() {
  const searchParams = useSearchParams();
  const requestedDate = searchParams.get("date");
  const [date, setDate] = useState<string>(() =>
    requestedDate && DATE_RE.test(requestedDate) ? requestedDate : todayYmd()
  );
  const [tasks, setTasks] = useState<PrepTaskDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedbackMode, setFeedbackMode] = useState(false);

  const isToday = date === todayYmd();

  const load = useCallback(async (ymd: string) => {
    setLoading(true);
    try {
      const res = await fetch(`/api/prep/tasks?date=${ymd}`);
      const data = (await res.json()) as DayResponse | { error?: string };
      if (!res.ok || !("tasks" in data)) {
        throw new Error(("error" in data && data.error) || "Failed to load prep list");
      }
      setTasks(data.tasks);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to load prep list");
      setTasks([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(date);
  }, [date, load]);

  const patchTask = useCallback(
    async (id: string, body: Record<string, unknown>, rollback: PrepTaskDto[]) => {
      try {
        const res = await fetch(`/api/prep/tasks/${id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        if (!res.ok) {
          const data = (await res.json().catch(() => null)) as { error?: string } | null;
          throw new Error(data?.error ?? "Could not save");
        }
      } catch (error) {
        setTasks(rollback);
        toast.error(error instanceof Error ? error.message : "Could not save");
      }
    },
    []
  );

  const updateLocal = useCallback(
    (id: string, patch: Partial<PrepTaskDto>, remote: Record<string, unknown>) => {
      setTasks((prev) => {
        const rollback = prev;
        const next = prev.map((t) => (t.id === id ? { ...t, ...patch } : t));
        void patchTask(id, remote, rollback);
        return next;
      });
    },
    [patchTask]
  );

  const grouped = useMemo(() => {
    const map = new Map<string, PrepTaskDto[]>();
    for (const task of feedbackMode
      ? tasks.filter((item) => item.status === "DONE")
      : tasks) {
      const key = task.prepItem.station ?? "Sin estación";
      map.set(key, [...(map.get(key) ?? []), task]);
    }
    return [...map.entries()];
  }, [feedbackMode, tasks]);

  const doneCount = tasks.filter((t) => t.status === "DONE").length;
  const heading = formatDayHeading(date);

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-xl flex-col">
      {/* Sticky header: date navigation */}
      <header className="sticky top-0 z-20 border-b border-border bg-background/95 px-4 pb-3 pt-4 backdrop-blur">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-[0.68rem] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
              Prep List
            </p>
            <h1 className="text-2xl font-bold tracking-tight">
              {isToday ? "Today" : heading.weekday}
              <span className="ml-2 text-base font-normal text-muted-foreground">
                {isToday ? `${heading.weekday}, ${heading.rest}` : heading.rest}
              </span>
            </h1>
          </div>
          <div className="flex items-center gap-1">
            <Button
              variant="outline"
              size="icon-lg"
              aria-label="Previous day"
              onClick={() => setDate((d) => shiftYmd(d, -1))}
            >
              <ChevronLeft />
            </Button>
            <Button
              variant="outline"
              size="icon-lg"
              aria-label="Next day"
              onClick={() => setDate((d) => shiftYmd(d, 1))}
            >
              <ChevronRight />
            </Button>
          </div>
        </div>
        {!isToday && (
          <button
            type="button"
            className="mt-1 text-sm font-medium text-primary"
            onClick={() => setDate(todayYmd())}
          >
            Back to today
          </button>
        )}
      </header>

      <main className="flex-1 px-4 pb-36 pt-4">
        {loading ? (
          <div className="flex flex-col gap-3">
            <Skeleton className="h-24 w-full rounded-xl" />
            <Skeleton className="h-24 w-full rounded-xl" />
            <Skeleton className="h-24 w-full rounded-xl" />
          </div>
        ) : tasks.length === 0 ? (
          <Empty className="mt-10">
            <EmptyHeader>
              <EmptyTitle>No prep items yet</EmptyTitle>
              <EmptyDescription>
                Set up what your kitchen preps each day, and the list will learn
                the right quantities from your feedback.
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button asChild>
                <Link href="/admin/prep">
                  <Settings2 /> Set up prep items
                </Link>
              </Button>
            </EmptyContent>
          </Empty>
        ) : grouped.length === 0 ? (
          <Empty className="mt-10">
            <EmptyHeader>
              <EmptyTitle>No done items yet</EmptyTitle>
              <EmptyDescription>
                Mark prep items as done before entering end-of-day feedback.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <div className="flex flex-col gap-6">
            {grouped.map(([station, stationTasks]) => (
              <section key={station}>
                <h2 className="mb-2 text-[0.68rem] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
                  {station}
                </h2>
                <div className="flex flex-col gap-3">
                  {stationTasks.map((task) => (
                    <PrepTaskCard
                      key={task.id}
                      task={task}
                      feedbackMode={feedbackMode}
                      onUpdate={updateLocal}
                    />
                  ))}
                </div>
              </section>
            ))}
            <div className="flex justify-center pb-2">
              <Button variant="ghost" size="sm" asChild className="text-muted-foreground">
                <Link href="/admin/prep">
                  <Settings2 /> Manage prep items
                </Link>
              </Button>
            </div>
          </div>
        )}
      </main>

      {/* Sticky progress footer */}
      {tasks.length > 0 && (
        <footer className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-background/95 px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 backdrop-blur">
          <div className="mx-auto flex w-full max-w-xl items-center gap-3">
            <div className="min-w-0 flex-1">
              <div className="h-2 overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-all"
                  style={{ width: `${tasks.length ? (doneCount / tasks.length) * 100 : 0}%` }}
                />
              </div>
              <span className="mt-1 block text-sm font-medium tabular-nums text-muted-foreground">
                {doneCount} of {tasks.length} done
              </span>
            </div>
            <Button
              variant={feedbackMode ? "default" : "secondary"}
              className="min-h-11 shrink-0"
              onClick={() => setFeedbackMode((current) => !current)}
            >
              Feedback
            </Button>
          </div>
        </footer>
      )}
    </div>
  );
}

function PrepTaskCard({
  task,
  feedbackMode,
  onUpdate,
}: {
  task: PrepTaskDto;
  feedbackMode: boolean;
  onUpdate: (
    id: string,
    patch: Partial<PrepTaskDto>,
    remote: Record<string, unknown>
  ) => void;
}) {
  const qty = Number(task.plannedQty ?? task.suggestedQty);
  const isDone = task.status === "DONE";
  const isAdjusted =
    task.plannedQty != null && Number(task.plannedQty) !== Number(task.suggestedQty);
  const [feedbackQtyDraft, setFeedbackQtyDraft] = useState("");
  const [savingQty, setSavingQty] = useState(false);

  const adjustQty = (delta: number) => {
    const next = Math.max(0, Number((qty + delta).toFixed(3)));
    onUpdate(task.id, { plannedQty: String(next) }, { plannedQty: next });
  };

  const toggleDone = () => {
    const next = isDone ? "PENDING" : "DONE";
    onUpdate(task.id, { status: next }, { status: next });
  };

  const setFeedback = (value: Feedback) => {
    const cleared = task.feedback === value;
    onUpdate(
      task.id,
      { feedback: cleared ? null : value, feedbackQty: null },
      { feedback: cleared ? null : value, feedbackQty: null }
    );
    setFeedbackQtyDraft("");
  };

  const saveFeedbackQty = () => {
    const n = Number(feedbackQtyDraft);
    if (!feedbackQtyDraft || Number.isNaN(n) || n < 0) return;
    setSavingQty(true);
    onUpdate(task.id, { feedbackQty: String(n) }, { feedbackQty: n });
    setSavingQty(false);
  };

  const needsQty =
    isDone && (task.feedback === "LEFTOVER" || task.feedback === "RAN_OUT");

  return (
    <div
      className={cn(
        "rounded-xl border bg-card p-4 transition-colors",
        isDone ? "border-emerald-500/40" : "border-border"
      )}
    >
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p
            className={cn(
              "truncate text-base font-semibold",
              isDone && "text-muted-foreground line-through decoration-emerald-500/60"
            )}
          >
            {task.prepItem.name}
          </p>
          <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
            {isAdjusted ? (
              <>adjusted from {formatQty(task.suggestedQty)}</>
            ) : (
              <>
                <Sparkles className="size-3" /> suggested
              </>
            )}
          </p>
        </div>

        {/* Quantity stepper */}
        {!isDone && (
          <div className="flex items-center gap-1">
            <Button
              variant="outline"
              size="icon-lg"
              aria-label="Decrease quantity"
              onClick={() => adjustQty(-qtyStep(qty))}
            >
              <Minus />
            </Button>
            <div className="w-20 text-center">
              <span className="text-2xl font-semibold tabular-nums tracking-tight">
                {formatQty(qty)}
              </span>
              <span className="ml-1 text-xs text-muted-foreground">
                {task.prepItem.unitLabel}
              </span>
            </div>
            <Button
              variant="outline"
              size="icon-lg"
              aria-label="Increase quantity"
              onClick={() => adjustQty(qtyStep(qty))}
            >
              <Plus />
            </Button>
          </div>
        )}
        {isDone && (
          <span className="text-xl font-semibold tabular-nums text-muted-foreground">
            {formatQty(qty)}
            <span className="ml-1 text-xs">{task.prepItem.unitLabel}</span>
          </span>
        )}

        {/* Done toggle — biggest target on the card */}
        <button
          type="button"
          aria-label={isDone ? "Mark as pending" : "Mark as done"}
          onClick={toggleDone}
          className={cn(
            "flex size-12 shrink-0 items-center justify-center rounded-full border-2 transition-colors",
            isDone
              ? "border-emerald-500 bg-emerald-500 text-white"
              : "border-border bg-background hover:border-emerald-500/50"
          )}
        >
          {isDone && <Check className="size-6" strokeWidth={3} />}
        </button>
      </div>

      {/* End-of-day feedback (only after DONE) */}
      {isDone && feedbackMode && (
        <div className="mt-3 border-t border-border/60 pt-3">
          <p className="mb-2 text-[0.62rem] font-medium uppercase tracking-[0.14em] text-muted-foreground">
            How did it go?
          </p>
          <div className="grid grid-cols-3 gap-2">
            {FEEDBACK_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setFeedback(opt.value)}
                className={cn(
                  "h-11 rounded-lg border text-sm font-medium transition-colors",
                  task.feedback === opt.value
                    ? opt.activeClass
                    : "border-border bg-background text-muted-foreground"
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
          {needsQty && (
            <div className="mt-2 flex items-center gap-2">
              <Input
                id={`feedback-qty-${task.id}`}
                type="number"
                inputMode="decimal"
                min={0}
                placeholder={
                  task.feedbackQty != null
                    ? `${formatQty(task.feedbackQty)} ${task.prepItem.unitLabel}`
                    : `How much? (${task.prepItem.unitLabel}, optional)`
                }
                value={feedbackQtyDraft}
                onChange={(e) => setFeedbackQtyDraft(e.target.value)}
                className="h-11"
              />
              <Button
                variant="secondary"
                className="h-11"
                disabled={!feedbackQtyDraft || savingQty}
                onClick={saveFeedbackQty}
              >
                {savingQty ? <Loader2 className="animate-spin" /> : "Save"}
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

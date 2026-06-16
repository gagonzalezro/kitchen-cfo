"use client";

// src/app/admin/intake/components/daily-sales-form.tsx
// DailySalesForm — enters 7 daily revenue totals for one week.
// Calls POST /api/sales/manual and redirects to /admin/reports on success.

import { useCallback, useId, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CalendarDays, ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

// ── Helpers ───────────────────────────────────────────────────────────────────

const DAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** Returns ISO date string (YYYY-MM-DD) for a given Monday + day offset. */
function isoDate(monday: Date, offset: number): string {
  const d = new Date(monday);
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
}

/** Returns the Monday of the current week (UTC). */
function currentMonday(): Date {
  const today = new Date();
  const utcDay = today.getUTCDay(); // 0=Sun, 1=Mon, ...
  const diff = utcDay === 0 ? -6 : 1 - utcDay;
  const monday = new Date(today);
  monday.setUTCDate(today.getUTCDate() + diff);
  monday.setUTCHours(0, 0, 0, 0);
  return monday;
}

/** Formats a Monday Date to "Jun 9, 2026" label. */
function formatWeekLabel(monday: Date): string {
  return monday.toLocaleDateString("en-AU", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** Formats a short day label: "Mon 9" */
function formatDayLabel(monday: Date, offset: number): string {
  const d = new Date(monday);
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toLocaleDateString("en-AU", { weekday: "short", day: "numeric", timeZone: "UTC" });
}

// ── Component ─────────────────────────────────────────────────────────────────

type DailySalesFormProps = {
  /** Optional: called after a successful save with the batchId */
  onSuccess?: (batchId: string, replaced: boolean) => void;
};

export function DailySalesForm({ onSuccess }: DailySalesFormProps) {
  const router = useRouter();
  const id = useId();

  const [monday, setMonday] = useState<Date>(() => currentMonday());
  const [revenues, setRevenues] = useState<string[]>(["", "", "", "", "", "", ""]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [replaced, setReplaced] = useState(false);

  // Navigate weeks
  const prevWeek = useCallback(() => {
    setMonday(prev => {
      const d = new Date(prev);
      d.setUTCDate(d.getUTCDate() - 7);
      return d;
    });
    setRevenues(["", "", "", "", "", "", ""]);
    setError(null);
    setReplaced(false);
  }, []);

  const nextWeek = useCallback(() => {
    setMonday(prev => {
      const d = new Date(prev);
      d.setUTCDate(d.getUTCDate() + 7);
      return d;
    });
    setRevenues(["", "", "", "", "", "", ""]);
    setError(null);
    setReplaced(false);
  }, []);

  // Weekly total (read-only)
  const weeklyTotal = useMemo(() => {
    return revenues.reduce((sum, v) => {
      const num = parseFloat(v);
      return sum + (Number.isFinite(num) && num > 0 ? num : 0);
    }, 0);
  }, [revenues]);

  const handleRevenue = useCallback((idx: number, value: string) => {
    setRevenues(prev => {
      const next = [...prev];
      next[idx] = value;
      return next;
    });
    setError(null);
  }, []);

  // Client-side validation
  function validate(): string | null {
    const hasAtLeastOne = revenues.some(v => {
      const n = parseFloat(v);
      return Number.isFinite(n) && n > 0;
    });
    if (!hasAtLeastOne) return "Enter revenue for at least one day.";

    for (let i = 0; i < 7; i++) {
      const v = revenues[i];
      if (v === "" || v === undefined) continue; // empty = 0, allowed
      const n = parseFloat(v);
      if (!Number.isFinite(n) || n < 0) {
        return `${DAY_LABELS[i]} revenue must be a non-negative number.`;
      }
    }
    return null;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const validationError = validate();
    if (validationError) {
      setError(validationError);
      return;
    }

    const weekStart = isoDate(monday, 0);
    const entries = revenues.map((v, i) => ({
      date: isoDate(monday, i),
      revenue: parseFloat(v) || 0,
    }));

    setSubmitting(true);
    try {
      const res = await fetch("/api/sales/manual", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ weekStart, entries }),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        const msg = data?.error ?? data?.details?.fieldErrors ?? "Failed to save sales data.";
        setError(typeof msg === "string" ? msg : JSON.stringify(msg));
        return;
      }

      const wasReplaced = !!data.replaced;
      setReplaced(wasReplaced);

      if (wasReplaced) {
        toast.success("Week data replaced. You can now generate a new report.");
      } else {
        toast.success(`Saved! ${data.daysWithSales} day${data.daysWithSales !== 1 ? "s" : ""} with sales — $${data.totalRevenue.toFixed(2)} total.`);
      }

      onSuccess?.(data.batchId, wasReplaced);

      // Redirect to reports list so user can generate the report
      router.push("/admin/reports");
    } catch {
      setError("Network error — check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  const weekStart = isoDate(monday, 0);
  const weekEnd = isoDate(monday, 6);

  return (
    <form onSubmit={handleSubmit} noValidate>
      <Card className="border-border bg-card shadow-[var(--shadow-soft)]">
        <CardHeader className="px-6 py-5">
          <div className="flex items-center justify-between gap-4">
            <div>
              <CardTitle className="text-lg font-bold text-[var(--text-primary)]">
                Daily Sales Entry
              </CardTitle>
              <CardDescription className="mt-1 text-sm text-muted-foreground">
                Enter revenue totals for each day of the week. Days with $0 revenue can be left blank.
              </CardDescription>
            </div>
            <div className="flex items-center gap-1 text-sm font-medium text-muted-foreground">
              <CalendarDays className="size-4 shrink-0" />
              <span className="hidden sm:inline">{formatWeekLabel(monday)}</span>
            </div>
          </div>

          {/* Week navigation */}
          <div className="mt-4 flex items-center gap-3">
            <Button type="button" variant="outline" size="icon" onClick={prevWeek} aria-label="Previous week">
              <ChevronLeft className="size-4" />
            </Button>
            <div className="flex-1 text-center">
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                Week of {formatWeekLabel(monday)}
              </p>
              <p className="text-xs text-muted-foreground">
                {weekStart} — {weekEnd}
              </p>
            </div>
            <Button type="button" variant="outline" size="icon" onClick={nextWeek} aria-label="Next week">
              <ChevronRight className="size-4" />
            </Button>
          </div>
        </CardHeader>

        <CardContent className="flex flex-col gap-5 px-6 pb-6">
          {/* 7 day inputs */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
            {DAY_LABELS.map((label, idx) => {
              const dayLabel = formatDayLabel(monday, idx);
              const inputId = `${id}-day-${idx}`;
              return (
                <div key={label} className="flex flex-col gap-1.5">
                  <Label htmlFor={inputId} className="text-xs font-semibold text-muted-foreground">
                    {dayLabel}
                  </Label>
                  <div className="relative">
                    <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm text-muted-foreground">
                      $
                    </span>
                    <Input
                      id={inputId}
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="0.00"
                      value={revenues[idx]}
                      onChange={e => handleRevenue(idx, e.target.value)}
                      className="pl-7 text-right tabular-nums"
                      aria-label={`Revenue for ${dayLabel}`}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Weekly total */}
          <div className="flex items-center justify-between rounded-lg border border-border bg-muted/40 px-4 py-3">
            <span className="text-sm font-semibold text-[var(--text-primary)]">Weekly Total</span>
            <span className="text-lg font-bold tabular-nums text-[var(--brand-primary)]">
              ${weeklyTotal.toFixed(2)}
            </span>
          </div>

          {/* Error */}
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          {/* Replaced notice */}
          {replaced && (
            <Alert>
              <AlertDescription>
                This week already had data — it has been replaced with the new values.
              </AlertDescription>
            </Alert>
          )}

          {/* Submit */}
          <Button
            type="submit"
            disabled={submitting || weeklyTotal === 0}
            className="w-full sm:w-auto"
          >
            {submitting ? (
              <>
                <Loader2 className="animate-spin" />
                Saving...
              </>
            ) : (
              "Save Sales Data"
            )}
          </Button>
        </CardContent>
      </Card>
    </form>
  );
}

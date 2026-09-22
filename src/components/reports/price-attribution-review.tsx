"use client";

// src/components/reports/price-attribution-review.tsx
// Price-change-v1 evidence review (E03). The reviewer picks verified evidence
// line IDs and points at their comparability review; the SERVER resolves all
// economics and decides. Shows the estimated benefit with methodology, or the
// insufficiency reasons — never an auto-claimed saving.

import { useEffect, useMemo, useState } from "react";
import { BadgeDollarSign, Scale } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatAud } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ReportPanel } from "./report-panel";

type EvidenceLine = {
  id: string;
  batchId: string;
  supplierId: string;
  invoiceDate: string;
  invoiceRef: string | null;
  verified: boolean;
  baseQuantity: string;
  baseUnitCost: string;
  invoiceUnit: string | null;
};

type AssessmentView = {
  id: string;
  status: string;
  attributableBenefitAud: string | null;
  methodologyVersion: string;
  limitations: string | null;
  evaluatedWeekStart: string | null;
  evaluatedWeekEnd: string | null;
  // G2: version-pinned validity. The stored benefit is audit history; it may
  // be presented as a current estimate only when benefitCurrent is true.
  // Withdrawn evidence (revoked/auto-invalidated, or changed since the
  // evaluation) must never render as an active saving.
  evidenceValid?: boolean;
  benefitCurrent?: boolean;
};

type EvidenceBundle = {
  action: {
    id: string;
    title: string;
    status: string;
    executedAt: string | null;
    ingredientName: string;
    baseUnit: string;
  };
  lines: EvidenceLine[];
  reports: { id: string; weekStart: string; weekEnd: string; status: string }[];
  assessments: AssessmentView[];
};

type SubmitResult = {
  assessmentId: string;
  status: string;
  attributableBenefitAud: number | null;
  methodology: string;
  limitations: string[];
  deduped: boolean;
  claimCount: number;
};

function newKey() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `key-${Date.now()}-${Math.floor(Math.random() * 1e9)}`;
}

export function PriceAttributionReview({ actionId }: { actionId: string }) {
  const [bundle, setBundle] = useState<EvidenceBundle | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [baseline, setBaseline] = useState<string[]>([]);
  const [current, setCurrent] = useState<string[]>([]);
  const [reportId, setReportId] = useState("");
  const [reviewRef, setReviewRef] = useState("");
  const [key, setKey] = useState(newKey);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<SubmitResult | null>(null);
  const [resultError, setResultError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/chef-actions/${actionId}/price-evidence`)
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error ?? "Could not load evidence");
        return data as EvidenceBundle;
      })
      .then((data) => {
        if (cancelled) return;
        setBundle(data);
        const execDay = data.action.executedAt?.slice(0, 10);
        setBaseline(data.lines.filter((l) => !execDay || l.invoiceDate < execDay).map((l) => l.id));
        setCurrent(data.lines.filter((l) => execDay && l.invoiceDate > execDay).map((l) => l.id));
        setReportId(data.reports[0]?.id ?? "");
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load evidence");
      });
    return () => {
      cancelled = true;
    };
  }, [actionId]);

  const toggle = (list: string[], setList: (v: string[]) => void, id: string, other: string[]) => {
    setList(list.includes(id) ? list.filter((x) => x !== id) : [...list.filter((x) => !other.includes(x)), id]);
  };

  const canSubmit = useMemo(
    () => baseline.length > 0 && current.length > 0 && reportId !== "" && reviewRef.trim() !== "" && !submitting,
    [baseline, current, reportId, reviewRef, submitting],
  );

  async function submit() {
    setSubmitting(true);
    setResultError(null);
    try {
      const res = await fetch(`/api/chef-actions/${actionId}/price-assessment`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          evaluatedReportId: reportId,
          baselinePurchaseLineIds: baseline,
          currentPurchaseLineIds: current,
          comparisonEvidenceId: reviewRef.trim(),
          idempotencyKey: key,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status})`);
      setResult(data as SubmitResult);
    } catch (err: unknown) {
      // Same selection retried keeps the key (idempotent replay); a changed
      // selection mints a fresh key so it cannot collide with the last try.
      setResultError(err instanceof Error ? err.message : "Request failed");
    } finally {
      setSubmitting(false);
    }
  }

  function retryWithNewKey() {
    setKey(newKey());
    setResult(null);
    setResultError(null);
  }

  if (error) {
    return (
      <ReportPanel title="Price attribution" description="Verified-invoice evidence review." icon={Scale} tone="default">
        <p className="text-sm text-muted-foreground">{error}</p>
      </ReportPanel>
    );
  }
  if (!bundle) {
    return (
      <ReportPanel title="Price attribution" description="Verified-invoice evidence review." icon={Scale} tone="default">
        <p className="text-sm text-muted-foreground">Loading verified evidence…</p>
      </ReportPanel>
    );
  }

  return (
    <ReportPanel
      title="Price attribution"
      description={`Estimated price benefit against the verified baseline — ${bundle.action.ingredientName} (${bundle.action.baseUnit}). Never auto-added to savings.`}
      icon={Scale}
      tone="default"
    >
      {bundle.assessments.length > 0 && (
        <ul className="mb-3 flex flex-col gap-2">
          {bundle.assessments.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center gap-2 text-xs">
              <Badge variant="outline" className="rounded-full">
                {a.status === "ATTRIBUTABLE_BENEFIT" && a.attributableBenefitAud && a.benefitCurrent
                  ? `Estimated ${formatAud(Number(a.attributableBenefitAud))}`
                  : a.status === "ATTRIBUTABLE_BENEFIT" && a.evidenceValid === false
                    ? "Benefit not current — evidence withdrawn"
                    : a.status.replaceAll("_", " ").toLowerCase()}
              </Badge>
              <span className="text-muted-foreground">
                {a.methodologyVersion}
                {a.evaluatedWeekStart ? ` · week of ${a.evaluatedWeekStart}` : ""}
              </span>
            </li>
          ))}
        </ul>
      )}

      <div className="grid gap-3 md:grid-cols-2">
        {(
          [
            ["Baseline (pre-execution)", baseline, setBaseline, current],
            ["Evaluated (post-execution)", current, setCurrent, baseline],
          ] as const
        ).map(([title, list, setList, other]) => (
          <fieldset key={title} className="rounded-xl border border-border/55 p-3">
            <legend className="px-1 text-xs font-medium text-muted-foreground">{title}</legend>
            {bundle.lines.length === 0 && (
              <p className="text-xs text-muted-foreground">No verified lines for this product yet.</p>
            )}
            <ul className="flex flex-col gap-1.5">
              {bundle.lines.map((l) => (
                <li key={l.id}>
                  <label
                    className={cn(
                      "flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-xs",
                      list.includes(l.id) && "bg-background/60",
                      !l.verified && "opacity-60",
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={list.includes(l.id)}
                      onChange={() => toggle(list, setList, l.id, other)}
                      aria-label={`${title} line ${l.invoiceRef ?? l.id}`}
                    />
                    <span className="min-w-0 flex-1">
                      {l.invoiceDate} · {l.invoiceRef ?? "no ref"} · {l.baseQuantity} {bundle.action.baseUnit} @{" "}
                      {l.baseUnitCost}
                      {!l.verified && <span className="text-muted-foreground"> (unverified — will be rejected)</span>}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
        ))}
      </div>

      <div className="mt-3 grid gap-2 md:grid-cols-2">
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Evaluated report
          <select
            value={reportId}
            onChange={(e) => setReportId(e.target.value)}
            className="rounded-md border border-border/60 bg-background px-2 py-1.5 text-xs text-foreground"
          >
            <option value="">Select…</option>
            {bundle.reports.map((r) => (
              <option key={r.id} value={r.id}>
                Week of {r.weekStart} ({r.status})
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Comparability review reference
          <input
            value={reviewRef}
            onChange={(e) => setReviewRef(e.target.value)}
            placeholder="e.g. owner review 2026-09-21"
            className="rounded-md border border-border/60 bg-background px-2 py-1.5 text-xs text-foreground"
          />
        </label>
      </div>

      {result && (
        <div className="mt-3 rounded-xl border border-border/55 p-3" data-testid="price-result">
          <p className="flex items-center gap-2 text-sm font-medium">
            <BadgeDollarSign className="size-4" />
            {result.status === "ATTRIBUTABLE_BENEFIT" && result.attributableBenefitAud != null
              ? `Estimated price benefit ${formatAud(result.attributableBenefitAud)}`
              : result.status.replaceAll("_", " ").toLowerCase()}
            {result.deduped && (
              <Badge variant="secondary" className="rounded-full text-[0.68rem]">
                replay — no new rows
              </Badge>
            )}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">{result.methodology}</p>
          {result.limitations.length > 0 && (
            <ul className="mt-1 list-disc pl-4 text-xs text-muted-foreground">
              {result.limitations.map((lim, i) => (
                <li key={i}>{lim}</li>
              ))}
            </ul>
          )}
          <Button variant="outline" size="sm" className="mt-2" onClick={retryWithNewKey}>
            Review different evidence
          </Button>
        </div>
      )}
      {resultError && (
        <p className="mt-2 text-xs font-medium text-(--tone-danger-foreground)" data-testid="price-error">
          {resultError}
        </p>
      )}

      <Button size="sm" className="mt-3" disabled={!canSubmit} onClick={() => void submit()}>
        {submitting ? "Reviewing…" : "Review attribution"}
      </Button>
    </ReportPanel>
  );
}

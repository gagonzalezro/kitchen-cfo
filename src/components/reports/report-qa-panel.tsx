"use client";

import { useState } from "react";
import { Loader2, MessageSquareText } from "lucide-react";
import { ReportPanel } from "@/components/reports/report-panel";
import {
  ConfidenceBadge,
  type ConfidenceLevel,
} from "@/components/reports/confidence-badge";
import {
  Alert,
  AlertDescription,
} from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

const SUGGESTED_QUESTIONS = [
  "What moved food cost this week?",
  "What is the single most important action this week?",
  "How reliable is this report and why?",
];

export function ReportQaPanel({
  reportId,
  disabledReason = null,
  confidenceLevel = "HIGH",
  structuredAnswer,
}: {
  reportId: string;
  disabledReason?: string | null;
  confidenceLevel?: ConfidenceLevel;
  structuredAnswer?: {
    facts: string[];
    assumptions: string[];
    risks: string[];
    recommendations: string[];
  };
}) {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const isDisabled = Boolean(disabledReason);
  const isLimitedConfidence = confidenceLevel === "LOW" || confidenceLevel === "MEDIUM";

  async function askReport(nextQuestion?: string) {
    if (isDisabled) return;
    const value = (nextQuestion ?? question).trim();
    if (!value) return;

    setQuestion(value);
    setLoading(true);
    setError(null);

    try {
      const response = await fetch(`/api/reports/${reportId}/ask`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: value }),
      });

      const data = (await response.json()) as { answer?: string; error?: string };
      if (!response.ok || !data.answer) {
        throw new Error(data.error ?? "Failed to answer report question");
      }

      setAnswer(data.answer);
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Failed to answer report question",
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <ReportPanel
      icon={MessageSquareText}
      title="Report Q&A"
      description="Ask a direct question in plain English. The answer is grounded in this report's metrics, narratives and recent context only."
      action={
        <div className="flex flex-wrap items-center gap-2">
          {isLimitedConfidence ? <ConfidenceBadge level={confidenceLevel} /> : null}
          <Badge variant="outline">Local AI</Badge>
        </div>
      }
      className="border-border/45 bg-card/26"
    >
      {isLimitedConfidence ? (
        <Alert className="rounded-[1.15rem] border-(--tone-warning-border) bg-(--tone-warning-bg)/14">
          <AlertDescription>
            This answer is based on limited data. Treat estimates with caution.
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="flex flex-wrap gap-2">
        {SUGGESTED_QUESTIONS.map((suggestion) => (
          <Button
            key={suggestion}
            variant="outline"
            size="sm"
            disabled={loading || isDisabled}
            onClick={() => void askReport(suggestion)}
          >
            {suggestion}
          </Button>
        ))}
      </div>

      <div className="flex flex-col gap-3">
        <Textarea
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          placeholder="Ask about drivers, confidence, actions or trends in this report."
          rows={4}
          disabled={isDisabled}
        />
        <div className="flex justify-end">
          <Button
            disabled={loading || isDisabled || question.trim().length < 5}
            onClick={() => void askReport()}
          >
            {loading ? <Loader2 data-icon="inline-start" className="animate-spin" /> : null}
            Ask report
          </Button>
        </div>
      </div>

      {disabledReason ? (
        <div className="rounded-2xl border border-border/55 bg-background/28 px-4 py-3 text-sm text-muted-foreground">
          {disabledReason}
        </div>
      ) : null}

      {error ? (
        <div className="rounded-2xl border border-(--tone-danger-border) bg-(--tone-danger-bg)/20 px-4 py-3 text-sm text-(--tone-danger-foreground)">
          {error}
        </div>
      ) : null}

      {answer ? (
        <div className="rounded-[1.4rem] border border-border/55 bg-background/34 px-5 py-5">
          <p className="text-sm leading-7 text-foreground">{answer}</p>
          {isLimitedConfidence ? (
            <p className="mt-4 text-xs leading-5 text-muted-foreground">
              This answer is based on limited data. Treat estimates with caution.
            </p>
          ) : null}
        </div>
      ) : null}

      {structuredAnswer ? (
        <div className="grid gap-3 md:grid-cols-2">
          {(
            [
              ["Facts", structuredAnswer.facts],
              ["Assumptions", structuredAnswer.assumptions],
              ["Risks", structuredAnswer.risks],
              ["Recommendations", structuredAnswer.recommendations],
            ] as const
          ).map(([label, items]) => (
            <div
              key={label}
              className="rounded-[1.15rem] border border-border/55 bg-background/34 px-4 py-4"
            >
              <p className="metric-label">{label}</p>
              {items.length > 0 ? (
                <ul className="mt-2 list-disc pl-5 text-sm leading-6 text-foreground">
                  {items.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-sm leading-6 text-muted-foreground">
                  Not available from this report.
                </p>
              )}
            </div>
          ))}
        </div>
      ) : null}
    </ReportPanel>
  );
}

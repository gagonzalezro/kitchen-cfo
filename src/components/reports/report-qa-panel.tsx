"use client";

import { useState } from "react";
import { Loader2, MessageSquareText } from "lucide-react";
import { ReportPanel } from "@/components/reports/report-panel";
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
}: {
  reportId: string;
  disabledReason?: string | null;
}) {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const isDisabled = Boolean(disabledReason);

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
      action={<Badge variant="outline">Local AI</Badge>}
      className="border-border/45 bg-card/26"
    >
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
        </div>
      ) : null}
    </ReportPanel>
  );
}

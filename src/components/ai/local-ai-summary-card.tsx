"use client";

import { Loader2, RefreshCw, Sparkles } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

interface LocalAiSummaryCardProps {
  title: string;
  description: string;
  summary: string | null;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
  badgeLabel?: string;
  disabledReason?: string | null;
}

export function LocalAiSummaryCard({
  title,
  description,
  summary,
  loading,
  error,
  onRefresh,
  badgeLabel = "Local AI",
  disabledReason = null,
}: LocalAiSummaryCardProps) {
  const isDisabled = Boolean(disabledReason);

  return (
    <Card className="gap-0 rounded-xl border-border/45 bg-card/40 py-0 shadow-none backdrop-blur-sm">
      <CardHeader className="gap-4 border-b border-border/45 px-6 py-5">
        <div className="flex items-start justify-between gap-4">
          <div className="flex min-w-0 items-start gap-3">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
              <Sparkles className="size-4" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle className="text-base tracking-[-0.02em]">{title}</CardTitle>
                <Badge variant="outline">{badgeLabel}</Badge>
              </div>
              <CardDescription>{description}</CardDescription>
            </div>
          </div>
          <Button variant="outline" size="sm" onClick={onRefresh} disabled={loading || isDisabled}>
            {loading ? (
              <Loader2 data-icon="inline-start" className="animate-spin" />
            ) : (
              <RefreshCw data-icon="inline-start" />
            )}
            Refresh
          </Button>
        </div>
      </CardHeader>

      <CardContent className="px-6 py-5">
        {isDisabled ? (
          <div className="rounded-2xl border border-border/55 bg-background/28 px-4 py-4 text-sm text-muted-foreground">
            {disabledReason}
          </div>
        ) : loading ? (
          <div className="flex items-center gap-3 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            Generating summary...
          </div>
        ) : error ? (
          <div className="rounded-2xl border border-(--tone-danger-border) bg-(--tone-danger-bg)/20 px-4 py-3 text-sm text-(--tone-danger-foreground)">
            {error}
          </div>
        ) : summary ? (
          <div className="rounded-[1.3rem] border border-border/55 bg-background/32 px-5 py-4">
            <p className="whitespace-pre-line text-sm leading-7 text-foreground">{summary}</p>
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-border/55 px-4 py-4 text-sm text-muted-foreground">
            Summary not available yet.
          </div>
        )}
      </CardContent>
    </Card>
  );
}

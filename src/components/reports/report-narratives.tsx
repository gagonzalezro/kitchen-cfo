// src/components/reports/report-narratives.tsx
// ProfitLens — Owner and chef narrative cards

import { Building2, ChefHat } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";
import { ReportEvidenceList } from "@/components/reports/report-evidence-list";
import type { ReportEvidenceItem } from "@/services/reports/report-artifacts";

const PARA_SPLIT = /\n\n+/;

type Props = {
  ownerNarrative: string | null;
  chefNarrative: string | null;
  ownerEvidence: ReportEvidenceItem[];
  chefEvidence: ReportEvidenceItem[];
  narrativeStatus?: string | null;
  narrativeError?: string | null;
  confidenceLevel?: "HIGH" | "MEDIUM" | "LOW";
};

type NarrativeBlockProps = {
  title: string;
  description: string;
  audience: string;
  lensTitle: string;
  lensItems: string[];
  icon: React.ElementType;
  content: string | null;
  emptyMessage: string;
  accentClass: string;
  accentBadge: string;
  evidenceItems: ReportEvidenceItem[];
  evidenceTitle: string;
};

function NarrativeBlock({
  title,
  description,
  audience,
  lensTitle,
  lensItems,
  icon: Icon,
  content,
  emptyMessage,
  accentClass,
  accentBadge,
  evidenceItems,
  evidenceTitle,
}: NarrativeBlockProps) {
  const paragraphs = content ? content.split(PARA_SPLIT).filter(Boolean) : [];
  const firstParagraph = paragraphs[0];
  const restParagraphs = paragraphs.slice(1);

  return (
    <Card className="report-card h-full gap-0 overflow-hidden border-border/50 bg-card/32 shadow-none">
      <CardHeader className="gap-4 border-b border-border/40 px-6 py-6">
        <div className="flex flex-wrap items-center gap-2">
          <Badge
            variant="outline"
            className="rounded-full border-border/55 bg-background/35 px-2.5 py-1 text-[0.68rem]"
          >
            {audience}
          </Badge>
          <Badge
            variant="secondary"
            className="rounded-full px-2.5 py-1 text-[0.68rem]"
          >
            {accentBadge}
          </Badge>
        </div>

        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <CardTitle className="text-xl tracking-[-0.03em] text-foreground">
              {title}
            </CardTitle>
            <CardDescription className="mt-2 max-w-2xl text-sm leading-6">
              {description}
            </CardDescription>
          </div>
          <div
            className={cn(
              "flex size-10 shrink-0 items-center justify-center rounded-2xl",
              accentClass,
            )}
          >
            <Icon className="size-4" />
          </div>
        </div>
      </CardHeader>

      <CardContent className="px-6 py-6">
        {content ? (
          <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_13rem]">
            <div className="flex min-w-0 flex-col gap-5">
              {firstParagraph ? (
                <div className="rounded-[1.35rem] border border-border/55 bg-background/38 px-5 py-5">
                  <p className="text-[0.98rem] font-medium leading-8 tracking-[-0.015em] text-foreground">
                    {firstParagraph}
                  </p>
                </div>
              ) : null}

              {restParagraphs.length > 0 ? (
                <>
                  <Separator className="bg-border/40" />
                  <div className="flex flex-col gap-4">
                    {restParagraphs.map((paragraph, index) => (
                      <p
                        key={`${index}-${paragraph}`}
                        className="text-sm leading-7 text-muted-foreground"
                      >
                        {paragraph}
                      </p>
                    ))}
                  </div>
                </>
              ) : null}
            </div>

            <div className="flex flex-col gap-3">
              <div className="rounded-[1.3rem] border border-border/55 bg-background/34 px-4 py-4">
                <p className="metric-label">{lensTitle}</p>
                <div className="mt-3 flex flex-col gap-2.5">
                  {lensItems.map((item) => (
                    <p
                      key={item}
                      className="text-sm leading-6 text-muted-foreground"
                    >
                      {item}
                    </p>
                  ))}
                </div>
              </div>
              <ReportEvidenceList title={evidenceTitle} items={evidenceItems} />
              <div className="rounded-[1.3rem] border border-border/55 bg-background/28 px-4 py-4">
                <p className="metric-label">Intent</p>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">
                  Read this as a concise brief, not a transcript. It should
                  clarify the next conversation, not replace it.
                </p>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <Empty className="border-border/55 bg-background/30 py-10">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <Icon />
                </EmptyMedia>
                <EmptyTitle>No narrative available</EmptyTitle>
                <EmptyDescription>{emptyMessage}</EmptyDescription>
              </EmptyHeader>
            </Empty>
            <ReportEvidenceList title={evidenceTitle} items={evidenceItems} />
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function getNarrativeEmptyMessage(
  audience: "owner" | "chef",
  narrativeStatus?: string | null,
  narrativeError?: string | null,
) {
  if (narrativeStatus === "FAILED") {
    return `Narrative generation failed. ${narrativeError ?? "Metrics, actions and evidence remain valid for this report."}`;
  }

  return audience === "owner"
    ? "No owner brief was generated for this report."
    : "No kitchen brief was generated for this report.";
}

export function ReportNarratives({
  ownerNarrative,
  chefNarrative,
  ownerEvidence,
  chefEvidence,
  narrativeStatus,
  narrativeError,
  confidenceLevel,
}: Props) {
  const isLowConfidence = confidenceLevel === "LOW";
  return (
    <div className={cn("grid gap-5 xl:grid-cols-[minmax(0,1.06fr)_minmax(0,0.94fr)]", isLowConfidence && "opacity-80")}>
      <NarrativeBlock
        title="Owner brief"
        description="Short commercial framing: what changed, how reliable the week is and where ownership should move next."
        audience="Ownership"
        lensTitle="How to read it"
        lensItems={[
          "Start on cash and variance.",
          "Let confidence change decision speed.",
          "End on the next commercial move.",
        ]}
        icon={Building2}
        content={ownerNarrative}
        emptyMessage={getNarrativeEmptyMessage("owner", narrativeStatus, narrativeError)}
        accentClass="bg-primary/10 text-primary"
        accentBadge="Ownership brief"
        evidenceItems={ownerEvidence}
        evidenceTitle="Evidence"
      />
      <NarrativeBlock
        title="Kitchen brief"
        description="Short execution framing: what to protect, what to tighten and what needs attention in the next prep cycle."
        audience="Kitchen"
        lensTitle="How to read it"
        lensItems={[
          "Prep and portioning first.",
          "Track supplier and waste movement.",
          "Use it as next week's run sheet.",
        ]}
        icon={ChefHat}
        content={chefNarrative}
        emptyMessage={getNarrativeEmptyMessage("chef", narrativeStatus, narrativeError)}
        accentClass="bg-secondary/85 text-muted-foreground"
        accentBadge="Kitchen run sheet"
        evidenceItems={chefEvidence}
        evidenceTitle="Evidence"
      />
    </div>
  );
}

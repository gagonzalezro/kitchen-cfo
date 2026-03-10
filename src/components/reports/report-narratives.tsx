// src/components/reports/report-narratives.tsx
// ProfitLens — Owner and chef narrative cards

import { Building2, ChefHat } from "lucide-react";
import { Badge } from "@/components/ui/badge";

const PARA_SPLIT = /\n\n+/;

type Props = {
  ownerNarrative: string | null;
  chefNarrative: string | null;
};

function NarrativeBlock({
  title,
  description,
  audience,
  icon: Icon,
  content,
  emptyMessage,
  accentClass,
}: {
  title: string;
  description: string;
  audience: string;
  icon: React.ElementType;
  content: string | null;
  emptyMessage: string;
  accentClass: string;
}) {
  // Split into paragraphs for better editorial rendering
  const paragraphs = content ? content.split(PARA_SPLIT).filter(Boolean) : [];
  const firstParagraph = paragraphs[0];
  const restParagraphs = paragraphs.slice(1);

  return (
    <article className="report-card flex h-full flex-col gap-6 px-8 py-8">
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-2">
          <Badge variant="outline" className="w-fit">
            {audience}
          </Badge>
          <div className="flex flex-col gap-1">
            <h3 className="text-base font-semibold tracking-[-0.02em] text-foreground">
              {title}
            </h3>
            <p className="max-w-xl text-sm text-muted-foreground">{description}</p>
          </div>
        </div>
        <div className={`flex size-10 items-center justify-center rounded-2xl ${accentClass}`}>
          <Icon className="size-4" />
        </div>
      </div>

      {content ? (
        <div className="flex flex-1 flex-col gap-4 mt-2">
          {firstParagraph ? (
            <p className="text-[0.95rem] font-medium leading-relaxed tracking-[-0.01em] text-foreground">
              {firstParagraph}
            </p>
          ) : null}
          {restParagraphs.length > 0 && (
            <div className="flex flex-col gap-4">
              {restParagraphs.map((para, i) => (
                <p key={i} className="text-sm leading-relaxed text-muted-foreground">
                  {para}
                </p>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-1 items-center justify-center rounded-[1.2rem] border border-dashed border-border/70 bg-secondary/40 px-6 py-8 text-center">
          <div className="flex flex-col gap-2">
            <Icon className="mx-auto size-7 text-muted-foreground/50" />
            <p className="text-sm font-medium text-muted-foreground">No narrative available</p>
            <p className="text-xs text-muted-foreground/70">{emptyMessage}</p>
          </div>
        </div>
      )}
    </article>
  );
}

export function ReportNarratives({ ownerNarrative, chefNarrative }: Props) {
  return (
    <div className="grid gap-5 xl:grid-cols-2">
      <NarrativeBlock
        title="Owner summary"
        description="Commercial framing for the operator who needs to balance cash, confidence and where attention goes next."
        audience="Ownership"
        icon={Building2}
        content={ownerNarrative}
        emptyMessage="No owner summary was generated for this report."
        accentClass="bg-primary/10 text-primary"
      />
      <NarrativeBlock
        title="Kitchen briefing"
        description="Operational framing for the chef or kitchen lead, tuned for execution and next-week focus."
        audience="Kitchen"
        icon={ChefHat}
        content={chefNarrative}
        emptyMessage="No kitchen briefing was generated for this report."
        accentClass="bg-secondary text-muted-foreground"
      />
    </div>
  );
}

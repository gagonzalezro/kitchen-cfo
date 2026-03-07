// src/components/reports/report-narratives.tsx
// Kitchen CFO AI-v2 — Owner + Chef narrative side-by-side, handles null

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

type Props = {
  ownerNarrative: string | null;
  chefNarrative: string | null;
};

function NarrativeBlock({
  title,
  content,
  emptyMessage,
}: {
  title: string;
  content: string | null;
  emptyMessage: string;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
      </CardHeader>
      <CardContent>
        {content ? (
          <p className="text-sm leading-7 whitespace-pre-line text-foreground">
            {content}
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">{emptyMessage}</p>
        )}
      </CardContent>
    </Card>
  );
}

export function ReportNarratives({ ownerNarrative, chefNarrative }: Props) {
  return (
    <section className="grid gap-4 xl:grid-cols-2">
      <NarrativeBlock
        title="Owner Summary"
        content={ownerNarrative}
        emptyMessage="No owner summary was generated for this report."
      />
      <NarrativeBlock
        title="Kitchen Briefing"
        content={chefNarrative}
        emptyMessage="No kitchen briefing was generated for this report."
      />
    </section>
  );
}

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { ReportEvidenceItem } from "@/services/reports/report-artifacts";

type ReportEvidenceListProps = {
  title?: string;
  items: ReportEvidenceItem[];
  className?: string;
};

export function ReportEvidenceList({
  title = "Evidence",
  items,
  className,
}: ReportEvidenceListProps) {
  if (items.length === 0) return null;

  return (
    <div
      className={cn(
        "rounded-[1.3rem] border border-border/55 bg-background/34 px-4 py-4",
        className,
      )}
    >
      <p className="metric-label">{title}</p>
      <div className="mt-3 flex flex-col gap-3">
        {items.map((item) => (
          <div
            key={`${item.label}-${item.value}-${item.ingredientId ?? ""}`}
            className="flex flex-col gap-2 rounded-[1rem] border border-border/45 bg-background/44 px-3 py-3"
          >
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                {item.label}
              </p>
              {item.ingredientName ? (
                <Badge variant="outline" className="rounded-full px-2 py-0.5 text-[0.68rem]">
                  {item.ingredientName}
                </Badge>
              ) : null}
            </div>
            <p className="text-sm leading-6 text-foreground">{item.value}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

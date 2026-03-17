import { Card, CardContent } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";

type SummaryRow = {
  label: string;
  value: React.ReactNode;
  valueClassName?: string;
  emphasis?: "default" | "primary" | "secondary";
};

type AdminSummaryCardProps = {
  title: string;
  rows: SummaryRow[];
  footer?: SummaryRow;
  className?: string;
};

export function AdminSummaryCard({
  title,
  rows,
  footer,
  className,
}: AdminSummaryCardProps) {
  return (
    <Card
      className={cn(
        "w-full max-w-xs rounded-[1.45rem] border-border/45 bg-card/40 shadow-none backdrop-blur-sm transition-[border-color,background-color,transform] duration-200 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-1 motion-safe:duration-300 motion-safe:hover:-translate-y-px",
        className,
      )}
    >
      <CardContent className="px-5 py-5 sm:px-6">
        <p className="mb-4 text-[0.68rem] font-medium uppercase tracking-[0.18em] text-muted-foreground/82">
          {title}
        </p>
        <div className="flex flex-col gap-2.5">
          {rows.map((row) => (
            <div
              key={row.label}
              className="flex items-start justify-between gap-4 text-sm"
            >
              <span
                className={cn(
                  "min-w-0 flex-1 text-muted-foreground",
                  row.emphasis === "primary" && "text-foreground/88",
                )}
              >
                {row.label}
              </span>
              <span
                className={cn(
                  "max-w-[60%] text-right tabular-nums font-medium",
                  row.emphasis === "primary" &&
                    "text-[1.08rem] font-semibold tracking-[-0.03em] text-foreground",
                  row.emphasis === "secondary" &&
                    "text-[0.88rem] font-normal text-muted-foreground",
                  row.valueClassName,
                )}
              >
                {row.value}
              </span>
            </div>
          ))}
          {footer ? (
            <>
              <Separator className="my-1 bg-border/55" />
              <div className="flex items-start justify-between gap-4 text-sm font-semibold">
                <span className="min-w-0 flex-1">{footer.label}</span>
                <span
                  className={cn(
                    "max-w-[60%] text-right tabular-nums text-[1.18rem] tracking-[-0.035em]",
                    footer.emphasis === "secondary" &&
                      "text-base font-medium tracking-[-0.02em]",
                    footer.valueClassName,
                  )}
                >
                  {footer.value}
                </span>
              </div>
            </>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}

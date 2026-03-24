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
        "w-full max-w-xs rounded-xl border-border/40 bg-card/38 shadow-none backdrop-blur-sm",
        className,
      )}
    >
      <CardContent className="px-4 py-4">
        <p className="mb-3 text-[0.62rem] font-medium uppercase tracking-[0.14em] text-muted-foreground/80">
          {title}
        </p>
        <div className="flex flex-col gap-2">
          {rows.map((row) => (
            <div
              key={row.label}
              className="flex items-baseline justify-between gap-3 text-[0.8125rem]"
            >
              <span
                className={cn(
                  "shrink-0 text-muted-foreground",
                  row.emphasis === "primary" && "text-foreground/85",
                )}
              >
                {row.label}
              </span>
              <span
                className={cn(
                  "truncate text-right tabular-nums font-medium",
                  row.emphasis === "primary" &&
                    "text-sm font-semibold tracking-[-0.02em] text-foreground",
                  row.emphasis === "secondary" &&
                    "text-xs font-normal text-muted-foreground",
                  row.valueClassName,
                )}
              >
                {row.value}
              </span>
            </div>
          ))}
          {footer ? (
            <>
              <Separator className="my-0.5 bg-border/50" />
              <div className="flex items-baseline justify-between gap-3 text-sm font-semibold">
                <span className="shrink-0">{footer.label}</span>
                <span
                  className={cn(
                    "truncate text-right tabular-nums text-base tracking-[-0.02em]",
                    footer.emphasis === "secondary" &&
                      "text-sm font-medium",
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

import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

type AdminStickyActionBarProps = {
  summary?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  contentClassName?: string;
};

export function AdminStickyActionBar({
  summary,
  children,
  className,
  contentClassName,
}: AdminStickyActionBarProps) {
  return (
    <div className={cn("sticky top-3 z-20 xl:top-5", className)}>
      <Card className="rounded-xl border-border/50 bg-card/88 shadow-none backdrop-blur-xl supports-backdrop-filter:bg-card/82">
        <CardContent
          className={cn(
            "flex flex-col gap-2.5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5",
            contentClassName,
          )}
        >
          {summary ? <div className="min-w-0 flex-1 overflow-hidden">{summary}</div> : null}
          <div className="flex shrink-0 items-center gap-2">
            {children}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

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
      <Card className="rounded-[1.45rem] border-border/55 bg-card/86 shadow-none backdrop-blur-xl transition-[border-color,background-color] duration-200 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-top-1 motion-safe:duration-300 supports-[backdrop-filter]:bg-card/80">
        <CardContent
          className={cn(
            "flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5",
            contentClassName,
          )}
        >
          {summary ? <div className="min-w-0 flex-1">{summary}</div> : null}
          <div className="grid w-full gap-2 sm:flex sm:w-auto sm:items-center sm:justify-end [&>*]:w-full sm:[&>*]:w-auto">
            {children}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

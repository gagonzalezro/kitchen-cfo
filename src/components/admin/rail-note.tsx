import type { ReactNode } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

type AdminRailNoteProps = {
  icon: ReactNode;
  title: string;
  description: string;
  className?: string;
};

export function AdminRailNote({
  icon,
  title,
  description,
  className,
}: AdminRailNoteProps) {
  return (
    <Card
      className={cn(
        "rounded-xl border-border/40 bg-card/25 shadow-none",
        className,
      )}
    >
      <CardContent className="flex gap-3 px-4 py-3.5">
        <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-background/40 text-muted-foreground">
          {icon}
        </div>
        <div className="flex min-w-0 flex-col gap-1.5">
          <p className="text-[0.8125rem] font-semibold tracking-[-0.01em] text-foreground">
            {title}
          </p>
          <p className="text-xs leading-5 text-muted-foreground">
            {description}
          </p>
        </div>
      </CardContent>
    </Card>
  );
}

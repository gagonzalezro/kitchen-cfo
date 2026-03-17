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
        "rounded-[1.5rem] border-border/50 bg-card/30 shadow-none transition-[border-color,background-color,transform] duration-200 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-1 motion-safe:duration-300",
        className,
      )}
    >
      <CardContent className="flex flex-col gap-4 px-5 py-5 sm:flex-row">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-background/48 text-muted-foreground">
          {icon}
        </div>
        <div className="flex min-w-0 flex-col gap-1.5">
          <p className="text-sm font-semibold tracking-[-0.02em] text-foreground">
            {title}
          </p>
          <p className="text-sm leading-6 text-muted-foreground">
            {description}
          </p>
        </div>
      </CardContent>
    </Card>
  );
}

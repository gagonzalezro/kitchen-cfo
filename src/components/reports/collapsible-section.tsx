// src/components/reports/collapsible-section.tsx
// Client wrapper for collapsible report sections (progressive disclosure).

"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";

type CollapsibleSectionProps = {
  /** Start expanded? Default false. */
  defaultOpen?: boolean;
  /** Trigger label shown when collapsed */
  triggerLabel: string;
  /** Number of items inside (shown as badge) */
  itemCount?: number;
  children: React.ReactNode;
  className?: string;
};

export function CollapsibleSection({
  defaultOpen = false,
  triggerLabel,
  itemCount,
  children,
  className,
}: CollapsibleSectionProps) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <Collapsible open={open} onOpenChange={setOpen} className={className}>
      <CollapsibleTrigger className="group flex w-full items-center gap-3 rounded-xl border border-border/40 bg-card/30 px-5 py-3.5 text-left transition-colors hover:bg-card/50">
        <ChevronDown
          className={cn(
            "size-4 shrink-0 text-muted-foreground transition-transform duration-200",
            open && "rotate-180",
          )}
        />
        <span className="text-sm font-medium text-foreground">{triggerLabel}</span>
        {itemCount != null && itemCount > 0 && (
          <span className="rounded-full bg-muted/60 px-2 py-0.5 text-[0.68rem] tabular-nums text-muted-foreground">
            {itemCount}
          </span>
        )}
      </CollapsibleTrigger>
      <CollapsibleContent className="mt-4 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-top-1 motion-safe:duration-200">
        {children}
      </CollapsibleContent>
    </Collapsible>
  );
}

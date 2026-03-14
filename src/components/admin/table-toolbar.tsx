import * as React from "react";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

interface TableToolbarProps {
  title?: string;
  count?: number;
  searchPlaceholder?: string;
  searchValue?: string;
  onSearch?: (term: string) => void;
  actions?: React.ReactNode;
  filters?: React.ReactNode;
  className?: string;
}

export function TableToolbar({
  title,
  count,
  searchPlaceholder = "Search...",
  searchValue,
  onSearch,
  actions,
  filters,
  className,
}: TableToolbarProps) {
  return (
    <div className={cn("flex flex-col gap-4 -mx-6 px-6 py-3 md:flex-row md:items-center md:justify-between border-b border-border/60 mb-4", className)}>
      <div className="flex flex-col gap-1.5 md:flex-row md:items-center md:gap-4">
        {(title || count !== undefined) && (
          <div className="flex items-center gap-2">
            {title && <h2 className="text-sm font-semibold tracking-[-0.01em] text-foreground">{title}</h2>}
            {count !== undefined && (
              <span className="flex h-5 items-center justify-center rounded-full bg-secondary/80 px-2 text-[0.68rem] font-semibold text-secondary-foreground">
                {count}
              </span>
            )}
          </div>
        )}

        {onSearch && (
          <div className="relative w-full md:w-64">
            <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
            <Input
              value={searchValue}
              placeholder={searchPlaceholder}
              className="h-9 w-full bg-background/50 pl-9 text-sm transition-colors focus-visible:bg-background"
              onChange={(e) => onSearch(e.target.value)}
            />
          </div>
        )}
      </div>

      <div className="flex items-center gap-3">
        {filters}
        {actions}
      </div>
    </div>
  );
}

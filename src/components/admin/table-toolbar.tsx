import * as React from "react";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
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
    <div
      className={cn(
        "-mx-5 mb-4 flex flex-col gap-3 px-5 pt-1 pb-0",
        className
      )}
    >
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex min-w-0 flex-col gap-2.5 md:flex-row md:items-center md:gap-3">
          {(title || count !== undefined) && (
            <div className="flex shrink-0 items-center gap-2">
              {title && (
                <h2 className="text-sm font-semibold tracking-[-0.02em] text-foreground">
                  {title}
                </h2>
              )}
              {count !== undefined && (
                <span className="flex min-h-5 items-center justify-center rounded-full border border-border/50 bg-background/30 px-2 py-0.5 text-[0.625rem] font-semibold tabular-nums text-muted-foreground">
                  {count}
                </span>
              )}
            </div>
          )}

          {onSearch && (
            <div className="relative w-full md:max-w-72">
              <Search className="absolute left-2.5 top-2.5 size-3.5 text-muted-foreground" />
              <Input
                value={searchValue}
                placeholder={searchPlaceholder}
                className="h-8 w-full rounded-lg border-border/50 bg-background/30 pl-8 pr-3 text-[0.8125rem]"
                onChange={(e) => onSearch(e.target.value)}
              />
            </div>
          )}
        </div>

        {(filters || actions) && (
          <div className="flex min-w-0 flex-wrap items-center gap-1.5 md:justify-end">
            {filters}
            {actions}
          </div>
        )}
      </div>
      <Separator className="bg-border/40" />
    </div>
  );
}

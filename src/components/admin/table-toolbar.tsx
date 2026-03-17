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
        "-mx-6 mb-6 flex flex-col gap-4 px-6 pt-1 pb-0",
        className
      )}
    >
      <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:gap-4">
          {(title || count !== undefined) && (
            <div className="flex items-center gap-2.5">
              {title && (
                <h2 className="text-base font-semibold tracking-[-0.03em] text-foreground">
                  {title}
                </h2>
              )}
              {count !== undefined && (
                <span className="flex min-h-6 items-center justify-center rounded-full border border-border/55 bg-background/36 px-2.5 py-1 text-[0.68rem] font-semibold text-muted-foreground">
                  {count}
                </span>
              )}
            </div>
          )}

          {onSearch && (
            <div className="relative w-full md:max-w-80">
              <Search className="absolute left-3 top-3 size-4 text-muted-foreground" />
              <Input
                value={searchValue}
                placeholder={searchPlaceholder}
                className="h-10 w-full rounded-2xl border-border/55 bg-background/36 pl-10 pr-3 text-sm transition-[background-color,border-color] focus-visible:bg-background/64"
                onChange={(e) => onSearch(e.target.value)}
              />
            </div>
          )}
        </div>

        {(filters || actions) && (
          <div className="flex flex-wrap items-center gap-2 md:justify-end">
            {filters}
            {actions}
          </div>
        )}
      </div>
      <Separator className="bg-border/45" />
    </div>
  );
}

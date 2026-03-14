"use client";

import { useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TableHead } from "@/components/ui/table";
import {
  getAriaSort,
  getNextSort,
  type SortState,
} from "@/lib/table-sort";
import { cn } from "@/lib/utils";

interface SortableTableHeadProps<K extends string> {
  column: K;
  label: string;
  sort: SortState<K>;
  onSort: (column: K) => void;
  align?: "left" | "right";
  className?: string;
  children: ReactNode;
}

export function useTableSort<K extends string>(initialSort: SortState<K>) {
  const [sort, setSort] = useState<SortState<K>>(initialSort);

  function toggleSort(column: K) {
    setSort((current) => getNextSort(current, column));
  }

  return { sort, setSort, toggleSort };
}

export function SortableTableHead<K extends string>({
  column,
  label,
  sort,
  onSort,
  align = "left",
  className,
  children,
}: SortableTableHeadProps<K>) {
  const Icon =
    sort.key !== column
      ? ArrowUpDown
      : sort.direction === "asc"
        ? ArrowUp
        : ArrowDown;

  return (
    <TableHead
      aria-sort={getAriaSort(sort, column)}
      className={cn(align === "right" && "text-right", className)}
    >
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={() => onSort(column)}
        aria-label={`${label}. Sort ${sort.key === column && sort.direction === "asc" ? "descending" : "ascending"}`}
        className={cn(
          "h-auto w-full rounded-none px-0 py-0 font-inherit text-[inherit] uppercase tracking-[inherit] hover:bg-transparent hover:text-foreground",
          align === "right" ? "justify-end text-right" : "justify-start text-left",
          sort.key === column ? "text-foreground" : "text-muted-foreground",
        )}
      >
        <span className="truncate">{children}</span>
        <Icon data-icon="inline-end" />
      </Button>
    </TableHead>
  );
}

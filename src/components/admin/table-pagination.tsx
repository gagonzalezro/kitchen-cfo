"use client";

import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const TABLE_PAGE_SIZE = 20;

export interface TablePaginationModel {
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  startItem: number;
  endItem: number;
  setPage: (page: number) => void;
}

export interface UseTablePaginationResult<T> extends TablePaginationModel {
  pageItems: T[];
  resetPage: () => void;
}

export function useTablePagination<T>(
  items: T[],
  pageSize = TABLE_PAGE_SIZE
): UseTablePaginationResult<T> {
  const [rawPage, setRawPage] = useState(1);
  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const page = Math.min(rawPage, totalPages);

  function setPage(nextPage: number) {
    setRawPage(Math.max(1, Math.min(nextPage, totalPages)));
  }

  function resetPage() {
    setRawPage(1);
  }

  const pageItems = useMemo(() => {
    const start = (page - 1) * pageSize;
    return items.slice(start, start + pageSize);
  }, [items, page, pageSize]);

  const startItem = totalItems === 0 ? 0 : (page - 1) * pageSize + 1;
  const endItem = totalItems === 0 ? 0 : Math.min(page * pageSize, totalItems);

  return {
    page,
    pageSize,
    totalItems,
    totalPages,
    startItem,
    endItem,
    pageItems,
    setPage,
    resetPage,
  };
}

interface TablePaginationProps {
  pagination: TablePaginationModel;
  className?: string;
}

export function TablePagination({ pagination, className }: TablePaginationProps) {
  if (pagination.totalItems <= pagination.pageSize) return null;

  return (
    <div
      className={cn(
        "flex flex-col gap-2 border-t border-border/60 px-3 py-3 sm:flex-row sm:items-center sm:justify-between",
        className
      )}
    >
      <p className="text-xs text-muted-foreground">
        Showing {pagination.startItem}-{pagination.endItem} of {pagination.totalItems}
      </p>
      <div className="flex items-center justify-end gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={() => pagination.setPage(pagination.page - 1)}
          disabled={pagination.page === 1}
        >
          <ChevronLeft data-icon="inline-start" className="size-3.5" />
          Previous
        </Button>
        <span className="text-xs text-muted-foreground">
          Page {pagination.page} of {pagination.totalPages}
        </span>
        <Button
          variant="outline"
          size="sm"
          onClick={() => pagination.setPage(pagination.page + 1)}
          disabled={pagination.page === pagination.totalPages}
        >
          Next
          <ChevronRight data-icon="inline-end" className="size-3.5" />
        </Button>
      </div>
    </div>
  );
}


"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { Search } from "lucide-react";
import { useSession } from "@/lib/auth-client";
import { formatAud } from "@/lib/format";
import { BackLink } from "@/components/admin/back-link";
import { AdminDetailHeader } from "@/components/admin/detail-header";
import { AdminEmptyState } from "@/components/admin/empty-state";
import { AdminSummaryCard } from "@/components/admin/summary-card";
import { SortableTableHead, useTableSort } from "@/components/admin/sortable-table-head";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { sortItems } from "@/lib/table-sort";

interface SalesLine {
  id: string;
  date: string;
  quantity: number;
  revenue: number | string;
  posItem: { name: string; posCode: string };
}

interface SalesBatchDetail {
  id: string;
  weekStart: string;
  weekEnd: string;
  source: string;
  importedAt: string;
  lines: SalesLine[];
}

// rerender-memo-with-default-value: hoist non-primitive defaults
const EMPTY_LINES: SalesLine[] = [];

type SalesDetailSortKey = "date" | "item" | "posCode" | "qty" | "revenue";

export default function SalesDetailPage() {
  const { id } = useParams<{ id: string }>();
  const session = useSession();
  const [batch, setBatch] = useState<SalesBatchDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const { sort, toggleSort } = useTableSort<SalesDetailSortKey>({
    key: "date",
    direction: "asc",
  });

  const fetchBatch = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetch(`/api/sales/${id}`);
      if (r.status === 404) { setNotFound(true); return; }
      if (!r.ok) throw new Error("Failed to load");
      setBatch(await r.json());
    } catch {
      setNotFound(true);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    if (session.isPending || !session.data) return;
    void fetchBatch();
  }, [session.isPending, session.data, fetchBatch]);

  // js-combine-iterations: compute rows + total in one pass
  const { rows, totalRevenue } = useMemo(() => {
    const lines = batch?.lines ?? EMPTY_LINES;
    let sum = 0;
    const rows = lines.map((line) => {
      const rev = Number(line.revenue);
      const dateValue = new Date(line.date);
      sum += rev;
      return {
        id: line.id,
        date: dateValue.toLocaleDateString("en-AU", { dateStyle: "medium" }),
        dateValue,
        name: line.posItem.name,
        posCode: line.posItem.posCode,
        quantity: line.quantity,
        revenue: rev,
      };
    });
    return { rows, totalRevenue: sum };
  }, [batch]);
  const sortedRows = useMemo(
    () =>
      sortItems(rows, sort, {
        date: (row) => row.dateValue,
        item: (row) => row.name,
        posCode: (row) => row.posCode,
        qty: (row) => row.quantity,
        revenue: (row) => row.revenue,
      }),
    [rows, sort]
  );

  if (loading) {
    return (
      <div className="flex flex-col gap-6">
        <Skeleton className="h-5 w-32" />
        <div className="flex flex-col gap-2">
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-4 w-48" />
        </div>
        <Skeleton className="h-64 w-full" />
        <div className="flex justify-end">
          <Skeleton className="h-28 w-72" />
        </div>
      </div>
    );
  }

  if (notFound || !batch) {
    return (
      <div className="flex flex-col gap-4">
        <BackLink href="/admin/sales" label="Sales" />
        <AdminEmptyState
          icon={<Search />}
          title="Sales batch not found"
          description="This sales upload no longer exists or is not available for the current restaurant."
          className="py-10"
        />
      </div>
    );
  }

  const weekStart = new Date(batch.weekStart).toLocaleDateString("en-AU", { dateStyle: "medium" });
  const weekEnd = new Date(batch.weekEnd).toLocaleDateString("en-AU", { dateStyle: "medium" });
  const importedAt = new Date(batch.importedAt).toLocaleDateString("en-AU", { dateStyle: "medium" });

  return (
    <div className="flex flex-col gap-6">
      <AdminDetailHeader
        backHref="/admin/sales"
        backLabel="Sales"
        title={weekStart === weekEnd ? weekStart : `${weekStart} – ${weekEnd}`}
        badge={<Badge variant="outline" className="font-mono uppercase">{batch.source}</Badge>}
        meta={
          <p className="text-sm text-muted-foreground">
            <span className="font-medium text-foreground">Lines:</span> {rows.length}
            <span className="mx-2 text-border">·</span>
            <span className="font-medium text-foreground">Imported:</span> {importedAt}
          </p>
        }
        trailing={
          <AdminSummaryCard
            title="Revenue Summary"
            rows={[{ label: "Line items", value: rows.length }]}
            footer={{ label: "Total revenue", value: formatAud(totalRevenue) }}
            className="max-w-full sm:max-w-xs"
          />
        }
      />

      <Card className="gap-0 py-0 rounded-xl border-border/45 bg-card/40 shadow-none backdrop-blur-sm">
        <CardHeader>
          <CardTitle>Sales Lines</CardTitle>
          <CardDescription>POS items sold within this batch period.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="table-shell-muted">
            <Table>
              <TableHeader>
                <TableRow>
                  <SortableTableHead column="date" label="Date" sort={sort} onSort={toggleSort} className="hidden md:table-cell">
                    Date
                  </SortableTableHead>
                  <SortableTableHead column="item" label="Item" sort={sort} onSort={toggleSort}>
                    Item
                  </SortableTableHead>
                  <SortableTableHead column="posCode" label="POS Code" sort={sort} onSort={toggleSort} className="hidden md:table-cell">
                    POS Code
                  </SortableTableHead>
                  <SortableTableHead column="qty" label="Quantity" sort={sort} onSort={toggleSort} align="right">
                    Qty
                  </SortableTableHead>
                  <SortableTableHead column="revenue" label="Revenue" sort={sort} onSort={toggleSort} align="right">
                    Revenue
                  </SortableTableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sortedRows.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="hidden tabular-nums text-muted-foreground md:table-cell">{row.date}</TableCell>
                    <TableCell className="font-medium">
                      <div className="flex flex-col gap-1">
                        <span>{row.name}</span>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground md:hidden">
                          <span>{row.date}</span>
                          <Badge variant="secondary" className="font-mono text-[0.65rem]">
                            {row.posCode}
                          </Badge>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="hidden md:table-cell">
                      <Badge variant="secondary" className="font-mono text-xs">{row.posCode}</Badge>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{row.quantity}</TableCell>
                    <TableCell className="text-right tabular-nums font-semibold">{formatAud(row.revenue)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

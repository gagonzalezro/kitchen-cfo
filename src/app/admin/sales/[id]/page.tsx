"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { useSession } from "@/lib/auth-client";
import { formatAud } from "@/lib/format";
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
  const router = useRouter();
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
        <button
          onClick={() => router.push("/admin/sales")}
          className="flex w-fit items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="size-4" />
          Sales
        </button>
        <p className="text-sm text-muted-foreground">Sales batch not found.</p>
      </div>
    );
  }

  const weekStart = new Date(batch.weekStart).toLocaleDateString("en-AU", { dateStyle: "medium" });
  const weekEnd = new Date(batch.weekEnd).toLocaleDateString("en-AU", { dateStyle: "medium" });
  const importedAt = new Date(batch.importedAt).toLocaleDateString("en-AU", { dateStyle: "medium" });

  return (
    <div className="flex flex-col gap-6">
      <button
        onClick={() => router.push("/admin/sales")}
        className="flex w-fit items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="size-4" />
        Sales
      </button>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              {weekStart === weekEnd ? weekStart : `${weekStart} – ${weekEnd}`}
            </h1>
            <Badge variant="outline" className="font-mono uppercase">{batch.source}</Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            <span className="font-medium text-foreground">Lines:</span> {rows.length}
            <span className="mx-2 text-border">·</span>
            <span className="font-medium text-foreground">Imported:</span> {importedAt}
          </p>
        </div>
        <div className="text-left sm:text-right">
          <p className="text-2xl font-bold tabular-nums text-foreground">{formatAud(totalRevenue)}</p>
          <p className="text-xs text-muted-foreground">total revenue</p>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Sales Lines</CardTitle>
          <CardDescription>POS items sold within this batch period.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <SortableTableHead column="date" label="Date" sort={sort} onSort={toggleSort}>
                    Date
                  </SortableTableHead>
                  <SortableTableHead column="item" label="Item" sort={sort} onSort={toggleSort}>
                    Item
                  </SortableTableHead>
                  <SortableTableHead column="posCode" label="POS Code" sort={sort} onSort={toggleSort}>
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
                    <TableCell className="tabular-nums text-muted-foreground">{row.date}</TableCell>
                    <TableCell className="font-medium">{row.name}</TableCell>
                    <TableCell>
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

      <div className="flex justify-end">
        <div className="w-full max-w-xs rounded-xl border border-border/70 bg-secondary/50 px-5 py-4">
          <p className="mb-3 text-[0.65rem] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
            Revenue Summary
          </p>
          <div className="flex flex-col gap-2">
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Line items</span>
              <span className="tabular-nums font-medium">{rows.length}</span>
            </div>
            <div className="my-1 h-px bg-border/70" />
            <div className="flex justify-between text-sm font-semibold">
              <span>Total revenue</span>
              <span className="tabular-nums">{formatAud(totalRevenue)}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

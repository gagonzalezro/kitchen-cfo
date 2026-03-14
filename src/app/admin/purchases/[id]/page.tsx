"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { useSession } from "@/lib/auth-client";
import { formatAud } from "@/lib/format";
import { SortableTableHead, useTableSort } from "@/components/admin/sortable-table-head";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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

interface BatchDetailLine {
  id: string;
  quantityAP: number;
  unit: string;
  totalCost: number;
  baseQuantity: number;
  baseUnitCost: number;
  invoiceUnit: string | null;
  invoiceUnitCost: number | null;
  ingredient: { name: string; baseUnit: string };
}

interface UnmatchedCandidate {
  ingredientName: string;
  score: number;
  method: string;
}

interface UnmatchedLine {
  name: string;
  cleanedName?: string;
  reason: string;
  candidates?: UnmatchedCandidate[];
}

interface BatchDetail {
  id: string;
  invoiceDate: string;
  invoiceRef: string | null;
  importedAt: string;
  supplier: { name: string };
  lines: BatchDetailLine[];
  unmatchedLines: UnmatchedLine[] | null;
}

// rerender-memo-with-default-value: hoist non-primitive defaults
const EMPTY_LINES: BatchDetailLine[] = [];
const EMPTY_UNMATCHED: UnmatchedLine[] = [];

type TrackedLineSortKey =
  | "ingredient"
  | "qty"
  | "unit"
  | "unitCost"
  | "baseQty"
  | "baseUnitCost"
  | "total";

type UnmatchedLineSortKey = "item" | "reason";

export default function PurchaseDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const session = useSession();
  const [batch, setBatch] = useState<BatchDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [reprocessing, setReprocessing] = useState(false);
  const trackedSort = useTableSort<TrackedLineSortKey>({
    key: "ingredient",
    direction: "asc",
  });
  const unmatchedSort = useTableSort<UnmatchedLineSortKey>({
    key: "item",
    direction: "asc",
  });

  const fetchBatch = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetch(`/api/purchases/${id}`);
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
    fetchBatch();
  }, [session.isPending, session.data, fetchBatch]);

  async function handleReprocess() {
    setReprocessing(true);
    try {
      const r = await fetch(`/api/purchases/${id}/reprocess`, { method: "POST" });
      const data = await r.json();
      if (!r.ok) {
        toast.error(data.error ?? "Reprocess failed");
        return;
      }
      toast.success(
        `${data.linesCreated} item${data.linesCreated === 1 ? "" : "s"} matched` +
          (data.stillUnmatched > 0 ? ` · ${data.stillUnmatched} still untracked` : ""),
      );
      await fetchBatch();
    } catch {
      toast.error("Reprocess failed");
    } finally {
      setReprocessing(false);
    }
  }

  // js-combine-iterations: compute total + rows in one pass
  const { rows, total } = useMemo(() => {
    const lines = batch?.lines ?? EMPTY_LINES;
    let sum = 0;
    const rows = lines.map((line) => {
      sum += Number(line.totalCost);
      return {
        id: line.id,
        name: line.ingredient.name,
        qtyAP: Number(line.quantityAP),
        unit: line.unit,
        invoiceUnitCost:
          line.invoiceUnitCost !== null ? Number(line.invoiceUnitCost) : null,
        baseQty: Number(line.baseQuantity),
        baseUnit: line.ingredient.baseUnit,
        baseUnitCost: Number(line.baseUnitCost),
        totalCost: Number(line.totalCost),
      };
    });
    return { rows, total: sum };
  }, [batch]);
  const sortedRows = useMemo(
    () =>
      sortItems(rows, trackedSort.sort, {
        ingredient: (row) => row.name,
        qty: (row) => row.qtyAP,
        unit: (row) => row.unit,
        unitCost: (row) => row.invoiceUnitCost,
        baseQty: (row) => row.baseQty,
        baseUnitCost: (row) => row.baseUnitCost,
        total: (row) => row.totalCost,
      }),
    [rows, trackedSort.sort]
  );

  const unmatched = batch?.unmatchedLines ?? EMPTY_UNMATCHED;
  const sortedUnmatched = useMemo(
    () =>
      sortItems(unmatched, unmatchedSort.sort, {
        item: (item) => item.name,
        reason: (item) => item.reason,
      }),
    [unmatched, unmatchedSort.sort]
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
          <Skeleton className="h-36 w-72" />
        </div>
      </div>
    );
  }

  if (notFound || !batch) {
    return (
      <div className="flex flex-col gap-4">
        <button
          onClick={() => router.push("/admin/purchases")}
          className="flex w-fit items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="size-4" />
          Purchases
        </button>
        <p className="text-sm text-muted-foreground">Invoice not found.</p>
      </div>
    );
  }

  const invoiceDate = new Date(batch.invoiceDate).toLocaleDateString("en-AU", {
    dateStyle: "long",
  });
  const importedAt = new Date(batch.importedAt).toLocaleDateString("en-AU", {
    dateStyle: "medium",
  });

  return (
    <div className="flex flex-col gap-6">
      {/* Back breadcrumb */}
      <button
        onClick={() => router.push("/admin/purchases")}
        className="flex w-fit items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="size-4" />
        Purchases
      </button>

      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              {batch.supplier.name}
            </h1>
            {batch.invoiceRef ? (
              <Badge variant="outline" className="font-mono">
                {batch.invoiceRef}
              </Badge>
            ) : null}
          </div>
          <p className="text-sm text-muted-foreground">
            <span className="font-medium text-foreground">Invoice date:</span>{" "}
            {invoiceDate}
            <span className="mx-2 text-border">·</span>
            <span className="font-medium text-foreground">Imported:</span>{" "}
            {importedAt}
          </p>
        </div>
        <div className="text-left sm:text-right">
          <p className="text-2xl font-bold tabular-nums text-foreground">
            {formatAud(total)}
          </p>
          <p className="text-xs text-muted-foreground">
            {rows.length} tracked
            {unmatched.length > 0 ? ` · ${unmatched.length} untracked` : ""}
          </p>
        </div>
      </div>

      {/* Tracked lines table */}
      <Card>
        <CardHeader>
          <CardTitle>Tracked Line Items</CardTitle>
          <CardDescription>
            Invoice quantities and costs as normalized by the purchase engine.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <SortableTableHead column="ingredient" label="Ingredient" sort={trackedSort.sort} onSort={trackedSort.toggleSort}>
                    Ingredient
                  </SortableTableHead>
                  <SortableTableHead column="qty" label="Quantity" sort={trackedSort.sort} onSort={trackedSort.toggleSort} align="right">
                    Qty
                  </SortableTableHead>
                  <SortableTableHead column="unit" label="Unit" sort={trackedSort.sort} onSort={trackedSort.toggleSort}>
                    Unit
                  </SortableTableHead>
                  <SortableTableHead column="unitCost" label="Unit Cost" sort={trackedSort.sort} onSort={trackedSort.toggleSort} align="right">
                    Unit Cost
                  </SortableTableHead>
                  <SortableTableHead column="baseQty" label="Base Quantity" sort={trackedSort.sort} onSort={trackedSort.toggleSort} align="right">
                    Base Qty
                  </SortableTableHead>
                  <SortableTableHead column="baseUnitCost" label="Cost per Base Unit" sort={trackedSort.sort} onSort={trackedSort.toggleSort} align="right">
                    Cost / Base
                  </SortableTableHead>
                  <SortableTableHead column="total" label="Total" sort={trackedSort.sort} onSort={trackedSort.toggleSort} align="right">
                    Total
                  </SortableTableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sortedRows.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="font-medium">{row.name}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {row.qtyAP.toLocaleString("en-AU", {
                        maximumFractionDigits: 3,
                      })}
                    </TableCell>
                    <TableCell>
                      <Badge variant="secondary" className="font-mono text-xs">
                        {row.unit}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right tabular-nums text-muted-foreground">
                      {row.invoiceUnitCost !== null
                        ? formatAud(row.invoiceUnitCost)
                        : "—"}
                    </TableCell>
                    <TableCell className="text-right tabular-nums text-muted-foreground">
                      {row.baseQty.toLocaleString("en-AU", {
                        maximumFractionDigits: 3,
                      })}{" "}
                      <span className="text-xs">{row.baseUnit}</span>
                    </TableCell>
                    <TableCell className="text-right tabular-nums text-xs text-muted-foreground">
                      {formatAud(row.baseUnitCost)}/{row.baseUnit}
                    </TableCell>
                    <TableCell className="text-right tabular-nums font-semibold">
                      {formatAud(row.totalCost)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {/* Untracked items */}
      {unmatched.length > 0 ? (
        <Card>
          <CardHeader>
            <div className="flex items-start justify-between gap-4">
              <div className="flex flex-col gap-1.5">
                <CardTitle className="text-muted-foreground">Untracked Items</CardTitle>
                <CardDescription>
                  Items that could not be matched. Add ingredients or conversions, then reprocess.
                </CardDescription>
              </div>
              <Button
                variant="outline"
                size="sm"
                disabled={reprocessing}
                onClick={handleReprocess}
              >
                <RefreshCw className={`size-4 ${reprocessing ? "animate-spin" : ""}`} />
                {reprocessing ? "Reprocessing…" : "Reprocess"}
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            <div className="rounded-md border border-dashed">
              <Table>
                <TableHeader>
                  <TableRow>
                    <SortableTableHead column="item" label="Invoice Item" sort={unmatchedSort.sort} onSort={unmatchedSort.toggleSort}>
                      Invoice Item
                    </SortableTableHead>
                    <SortableTableHead column="reason" label="Reason" sort={unmatchedSort.sort} onSort={unmatchedSort.toggleSort}>
                      Reason
                    </SortableTableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sortedUnmatched.map((item, i) => (
                    <TableRow key={`${item.name}-${item.reason}-${i}`} className="text-muted-foreground">
                      <TableCell className="font-medium">
                        {item.name}
                        {item.cleanedName && item.cleanedName !== item.name ? (
                          <span className="block text-xs text-muted-foreground/60">
                            cleaned: {item.cleanedName}
                          </span>
                        ) : null}
                      </TableCell>
                      <TableCell className="text-xs">
                        {item.reason}
                        {item.candidates && item.candidates.length > 0 ? (
                          <ul className="mt-1.5 space-y-0.5">
                            {item.candidates.map((c, j) => (
                              <li key={j} className="text-muted-foreground/70">
                                {c.ingredientName}{" "}
                                <span className="text-muted-foreground/50">
                                  (score {c.score}, {c.method})
                                </span>
                              </li>
                            ))}
                          </ul>
                        ) : null}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {/* Pricing summary */}
      <div className="flex justify-end">
        <div className="w-full max-w-xs rounded-xl border border-border/70 bg-secondary/50 px-5 py-4">
          <p className="mb-3 text-[0.65rem] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
            Pricing Summary
          </p>
          <div className="flex flex-col gap-2">
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Tracked items</span>
              <span className="tabular-nums font-medium">{formatAud(total)}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Lines tracked</span>
              <span className="tabular-nums">{rows.length}</span>
            </div>
            {unmatched.length > 0 ? (
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Lines untracked</span>
                <span className="tabular-nums text-muted-foreground">{unmatched.length}</span>
              </div>
            ) : null}
            <div className="my-1 h-px bg-border/70" />
            <div className="flex justify-between text-sm font-semibold">
              <span>Total (tracked)</span>
              <span className="tabular-nums">{formatAud(total)}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  FileJson,
  Loader2,
  Plus,
  Receipt,
  TrendingUp,
  Trash2,
  UploadCloud,
} from "lucide-react";
import { useSession } from "@/lib/auth-client";
import { cn } from "@/lib/utils";
import { formatAud } from "@/lib/format";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Empty, EmptyHeader, EmptyTitle, EmptyDescription, EmptyMedia, EmptyContent } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert";
import { TableToolbar } from "@/components/admin/table-toolbar";
import { TablePagination, useTablePagination } from "@/components/admin/table-pagination";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";

interface Ingredient {
  id: string;
  name: string;
  baseUnit: string;
}

interface Supplier {
  id: string;
  name: string;
}

interface PurchaseBatch {
  id: string;
  invoiceDate: string;
  invoiceRef: string | null;
  importedAt: string;
  supplier: { name: string };
  _count: { lines: number };
  totalCost: number;
}

interface PurchaseLine {
  ingredientId: string;
  quantityAP: number;
  unit: string;
  totalCost: number;
}

const UNITS = ["KG", "G", "L", "ML", "EACH"];

export default function PurchasesPage() {
  const session = useSession();
  const router = useRouter();
  const [batches, setBatches] = useState<PurchaseBatch[]>([]);
  const [ingredients, setIngredients] = useState<Ingredient[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [loading, setLoading] = useState(true);
  const [supplierId, setSupplierId] = useState("");
  const [invoiceDate, setInvoiceDate] = useState("");
  const [invoiceRef, setInvoiceRef] = useState("");
  const [lines, setLines] = useState<PurchaseLine[]>([
    { ingredientId: "", quantityAP: 0, unit: "KG", totalCost: 0 },
  ]);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

  // Invoice JSON upload state
  const invoiceFileInputRef = useRef<HTMLInputElement>(null);
  const [invoiceFile, setInvoiceFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadResult, setUploadResult] = useState<{
    ok: boolean;
    linesCreated?: number;
    linesSkipped?: number;
    totalCost?: number;
    supplier?: string;
    invoiceRef?: string | null;
    unmatchedItems?: Array<{ name: string; reason: string }>;
    error?: string;
    message?: string;
  } | null>(null);


  async function load() {
    setLoading(true);
    const [batchRes, ingredientRes, supplierRes] = await Promise.all([
      fetch("/api/purchases"),
      fetch("/api/ingredients"),
      fetch("/api/suppliers"),
    ]);

    if (batchRes.ok) {
      setBatches(await batchRes.json());
    }

    if (ingredientRes.ok) {
      setIngredients(await ingredientRes.json());
    }

    if (supplierRes.ok) {
      setSuppliers(await supplierRes.json());
    }

    setLoading(false);
  }

  useEffect(() => {
    if (!session.isPending && session.data) {
      void load();
    }
  }, [session.isPending, session.data]);


  async function handleSubmit() {
    setSaving(true);
    setResult(null);
    const res = await fetch("/api/purchases", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ supplierId, invoiceDate, invoiceRef, lines }),
    });

    const data = await res.json();

    if (res.ok || res.status === 201) {
      setResult({
        ok: true,
        message: `Batch created · ${data.linesCreated} lines · ${formatAud(Number(data.totalCost))}`,
      });
      setSupplierId("");
      setInvoiceDate("");
      setInvoiceRef("");
      setLines([{ ingredientId: "", quantityAP: 0, unit: "KG", totalCost: 0 }]);
      void load();
    } else {
      setResult({ ok: false, message: data.error ?? "Save failed" });
    }

    setSaving(false);
  }

  async function handleDelete(batchId: string) {
    setDeleting(batchId);
    const res = await fetch(`/api/purchases/${batchId}`, { method: "DELETE" });
    if (res.ok) {
      setBatches((prev) => prev.filter((b) => b.id !== batchId));
      toast.success("Batch deleted");
    } else {
      const data = await res.json().catch(() => ({ error: "Delete failed" }));
      toast.error(data.error ?? "Delete failed");
    }
    setDeleting(null);
  }

  async function handleInvoiceUpload() {
    if (!invoiceFile) return;
    setUploading(true);
    setUploadResult(null);

    const formData = new FormData();
    formData.append("file", invoiceFile);

    try {
      const res = await fetch("/api/purchases/upload", {
        method: "POST",
        body: formData,
      });
      const data = await res.json().catch(() => ({ error: `Server error (${res.status})` }));

      if (res.status === 409) {
        setUploadResult({ ok: false, error: data.message ?? "Duplicate file" });
      } else if (res.ok || res.status === 201) {
        setUploadResult({ ok: true, ...data });
        setInvoiceFile(null);
        void load();
      } else {
        setUploadResult({ ok: false, error: data.error ?? "Upload failed" });
      }
    } catch {
      setUploadResult({ ok: false, error: "Network error" });
    }

    setUploading(false);
  }

  function updateLine(index: number, field: keyof PurchaseLine, value: string | number) {
    setLines((current) => current.map((line, itemIndex) => (
      itemIndex === index ? { ...line, [field]: value } : line
    )));
  }

  const [search, setSearch] = useState("");

  const filteredBatches = useMemo(() => {
    if (!search.trim()) return batches;
    const q = search.toLowerCase();
    return batches.filter(
      (b) =>
        b.supplier.name.toLowerCase().includes(q) ||
        (b.invoiceRef ?? "").toLowerCase().includes(q)
    );
  }, [batches, search]);
  const batchesPagination = useTablePagination(filteredBatches);

  const totalImportedLines = useMemo(
    () => batches.reduce((sum, b) => sum + b._count.lines, 0),
    [batches]
  );
  const draftTotal = lines.reduce((sum, line) => sum + Number(line.totalCost || 0), 0);

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex max-w-2xl flex-col gap-2">
            <h1 className="text-3xl font-bold tracking-tight text-foreground">Purchases</h1>
            <p className="text-sm text-muted-foreground">Record supplier invoices in the same operating layer that drives ingredient costs. The normalization step translates pack-level buying into base-unit reality for the engine.</p>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Invoice Batches</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{batches.length}</div>
              <p className="text-xs text-muted-foreground">saved purchase imports</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Suppliers</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{suppliers.length}</div>
              <p className="text-xs text-muted-foreground">available to allocate</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Draft Lines</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{lines.length}</div>
              <p className="text-xs text-muted-foreground">currently in this invoice</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Draft Total</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{formatAud(draftTotal)}</div>
              <p className="text-xs text-muted-foreground">invoice amount being entered</p>
            </CardContent>
          </Card>
        </div>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-3">
            <div className="flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <FileJson className="size-5" />
            </div>
            <div>
              <CardTitle className="text-base">Upload Invoice JSON</CardTitle>
              <CardDescription className="text-xs">MarketMan / procurement system export</CardDescription>
            </div>
          </div>
          <p className="text-sm text-muted-foreground">
            Drop the invoice JSON from your procurement system. Ingredients are matched by name, the supplier is found or created automatically, and each line is normalized to base units.
          </p>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
            <div className="flex-1">
              <div
                role="button"
                tabIndex={0}
                aria-label="Upload invoice JSON file"
                className={cn(
                  "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-6 transition-colors",
                  isDragging
                    ? "border-primary/60 bg-primary/5"
                    : invoiceFile
                      ? "border-border bg-secondary/50"
                      : "border-border/70 bg-secondary/30 hover:border-border hover:bg-secondary/50"
                )}
                onClick={() => invoiceFileInputRef.current?.click()}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") invoiceFileInputRef.current?.click(); }}
                onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => { e.preventDefault(); setIsDragging(false); const f = e.dataTransfer.files[0]; if (f) { setInvoiceFile(f); setUploadResult(null); } }}
              >
                <UploadCloud className={cn("size-5", isDragging ? "text-primary" : "text-muted-foreground")} />
                {invoiceFile ? (
                  <p className="text-sm font-medium text-foreground">{invoiceFile.name}</p>
                ) : (
                  <p className="text-xs text-muted-foreground">Drop invoice <span className="font-mono">.json</span> or click to browse</p>
                )}
                <input
                  ref={invoiceFileInputRef}
                  type="file"
                  accept=".json"
                  className="hidden"
                  onChange={(e) => { const f = e.target.files?.[0]; if (f) { setInvoiceFile(f); setUploadResult(null); } }}
                />
              </div>
            </div>
            <div className="flex flex-col gap-3 sm:w-56">
              <button
                className="inline-flex h-9 w-full items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:pointer-events-none disabled:opacity-50"
                onClick={handleInvoiceUpload}
                disabled={!invoiceFile || uploading}
              >
                {uploading ? (
                  <><Loader2 className="size-4 animate-spin" />Importing…</>
                ) : (
                  <><UploadCloud className="size-4" />Import Invoice</>
                )}
              </button>
              {uploadResult && (
                uploadResult.ok ? (
                  <Alert>
                    <CheckCircle2 className="size-4 text-green-500" />
                    <AlertTitle>Invoice imported</AlertTitle>
                    <AlertDescription className="text-xs space-y-1">
                      <p>
                        {uploadResult.supplier}{uploadResult.invoiceRef ? ` · ${uploadResult.invoiceRef}` : ""} ·{" "}
                        {uploadResult.linesCreated} lines · {formatAud(uploadResult.totalCost ?? 0)}
                      </p>
                      {(uploadResult.linesSkipped ?? 0) > 0 && (
                        <p className="text-muted-foreground">
                          {uploadResult.linesSkipped} item{uploadResult.linesSkipped === 1 ? "" : "s"} skipped:{" "}
                          {uploadResult.unmatchedItems?.map((u) => u.name).join(", ")}
                        </p>
                      )}
                    </AlertDescription>
                  </Alert>
                ) : (
                  <Alert variant="destructive">
                    <AlertCircle className="size-4" />
                    <AlertTitle>Import failed</AlertTitle>
                    <AlertDescription className="text-xs">{uploadResult.error}</AlertDescription>
                  </Alert>
                )
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.25fr)_minmax(20rem,0.75fr)]">
        <Card>
          <CardHeader>
            <CardTitle>Create Purchase Batch</CardTitle>
            <CardDescription>Add supplier, date and line items. The save step normalizes each purchase to the ingredient base unit and updates current AP pricing.</CardDescription>
          </CardHeader>
          <CardContent>
          <div className="flex flex-col gap-6">
            <div className="grid gap-4 lg:grid-cols-3">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="purchase-supplier">Supplier</Label>
                <Select value={supplierId || undefined} onValueChange={setSupplierId}>
                  <SelectTrigger id="purchase-supplier">
                    <SelectValue placeholder="Select supplier" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {suppliers.map((supplier) => (
                        <SelectItem key={supplier.id} value={supplier.id}>
                          {supplier.name}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="purchase-date">Invoice date</Label>
                <Input
                  id="purchase-date"
                  type="date"
                  value={invoiceDate}
                  onChange={(event) => setInvoiceDate(event.target.value)}
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="purchase-ref">Invoice reference</Label>
                <Input
                  id="purchase-ref"
                  placeholder="Optional"
                  value={invoiceRef}
                  onChange={(event) => setInvoiceRef(event.target.value)}
                />
              </div>
            </div>

            <div className="rounded-xl border border-border/70 bg-secondary/50 flex flex-col gap-4 px-4 py-4">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-col gap-1">
                  <p className="text-sm font-semibold text-foreground">Invoice line items</p>
                  <p className="text-sm leading-6 text-muted-foreground">
                    Capture quantity, purchased unit and total line value exactly as they appear on
                    the supplier invoice.
                  </p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setLines([...lines, { ingredientId: "", quantityAP: 0, unit: "KG", totalCost: 0 }])
                  }
                >
                  <Plus data-icon="inline-start" />
                  Add Line
                </Button>
              </div>

              <div className="flex flex-col gap-3">
                {lines.map((line, index) => (
                  <div
                    key={`${line.ingredientId}-${index}`}
                    className="grid gap-3 rounded-[1.2rem] border border-border/70 bg-background/72 p-3 md:grid-cols-[minmax(0,1fr)_7rem_6rem_8rem_auto]"
                  >
                    <Select
                      value={line.ingredientId || undefined}
                      onValueChange={(value) => updateLine(index, "ingredientId", value)}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select ingredient" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          {ingredients.map((ingredient) => (
                            <SelectItem key={ingredient.id} value={ingredient.id}>
                              {ingredient.name}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>

                    <Input
                      type="number"
                      inputMode="decimal"
                      step="0.01"
                      min={0}
                      placeholder="Qty"
                      value={line.quantityAP}
                      onChange={(event) =>
                        updateLine(index, "quantityAP", Number(event.target.value))
                      }
                    />

                    <Select value={line.unit} onValueChange={(value) => updateLine(index, "unit", value)}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          {UNITS.map((unit) => (
                            <SelectItem key={unit} value={unit}>
                              {unit}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>

                    <Input
                      type="number"
                      inputMode="decimal"
                      step="0.01"
                      min={0}
                      placeholder="Total AUD"
                      value={line.totalCost}
                      onChange={(event) =>
                        updateLine(index, "totalCost", Number(event.target.value))
                      }
                    />

                    <Button
                      variant="ghost"
                      size="icon-sm"
                      className="justify-self-end self-center"
                      onClick={() => setLines(lines.filter((_, itemIndex) => itemIndex !== index))}
                      disabled={lines.length === 1}
                      aria-label={`Remove purchase line ${index + 1}`}
                    >
                      <Trash2 />
                    </Button>
                  </div>
                ))}
              </div>
            </div>

            <Button onClick={handleSubmit} disabled={saving} className="w-full sm:w-auto">
              {saving ? (
                <>
                  <Loader2 data-icon="inline-start" className="animate-spin" />
                  Saving Invoice
                </>
              ) : (
                "Create Invoice Batch"
              )}
            </Button>
          </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>What Happens On Save</CardTitle>
            <CardDescription>The API converts invoice lines into comparable ingredient costs so downstream recipe and report math stays coherent.</CardDescription>
          </CardHeader>
          <CardContent>
          <div className="flex flex-col gap-4">
            {result ? (
              <Alert variant={result.ok ? "default" : "destructive"}>
                {result.ok ? <CheckCircle2 className="h-4 w-4 text-green-500" /> : <AlertCircle className="h-4 w-4" />}
                <AlertTitle>{result.ok ? "Invoice batch saved" : "Invoice batch failed"}</AlertTitle>
                <AlertDescription>{result.message}</AlertDescription>
              </Alert>
            ) : (
              <Alert>
                <TrendingUp className="h-4 w-4 text-primary" />
                <AlertTitle>Normalization pipeline</AlertTitle>
                <AlertDescription>Each line is converted into base quantity and base unit cost, then current ingredient AP pricing is refreshed from that latest purchase evidence.</AlertDescription>
              </Alert>
            )}

            <div className="grid gap-3">
              <div className="rounded-xl border border-border/70 bg-secondary/50 px-4 py-4">
                <p className="text-[0.65rem] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Base Quantity</p>
                <p className="mt-1 text-xl font-semibold tracking-[-0.03em] text-foreground">Normalized</p>
                <p className="text-xs text-muted-foreground">invoice pack units converted to ingredient base units</p>
              </div>
              <div className="rounded-xl border border-border/70 bg-secondary/50 px-4 py-4">
                <p className="text-[0.65rem] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Current Price AP</p>
                <p className="mt-1 text-xl font-semibold tracking-[-0.03em] text-foreground">Refreshed</p>
                <p className="text-xs text-muted-foreground">latest purchase cost becomes the live costing baseline</p>
              </div>
            </div>
          </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Purchase History</CardTitle>
          <CardDescription>Click any row to view full invoice details.</CardDescription>
          <CardDescription>Check which invoices have already been imported and confirm supplier attribution before running weekly reports.</CardDescription>
        </CardHeader>
        <CardContent>
        {!loading && batches.length > 0 && (
          <TableToolbar
            searchPlaceholder="Filter by supplier or reference..."
            searchValue={search}
            onSearch={(term) => {
              setSearch(term);
              batchesPagination.resetPage();
            }}
            count={filteredBatches.length}
          />
        )}
        {loading ? (
          <div className="space-y-4">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : batches.length === 0 ? (
          <div className="py-8">
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon"><Receipt /></EmptyMedia>
                <EmptyTitle>No purchase batches yet</EmptyTitle>
                <EmptyDescription>Imported invoices will appear here with supplier, reference and line count once the first batch is saved.</EmptyDescription>
              </EmptyHeader>
            </Empty>
          </div>
        ) : filteredBatches.length === 0 ? (
          <div className="py-8 text-center text-sm text-muted-foreground">
            No batches match your filter.
          </div>
        ) : (
          <div className="rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Invoice Date</TableHead>
                  <TableHead>Supplier</TableHead>
                  <TableHead>Reference</TableHead>
                  <TableHead>Lines</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead>Imported At</TableHead>
                  <TableHead className="w-10" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {batchesPagination.pageItems.map((batch) => (
                  <TableRow
                    key={batch.id}
                    className="cursor-pointer"
                    onClick={() => router.push(`/admin/purchases/${batch.id}`)}
                  >
                    <TableCell className="font-medium tabular-nums">
                      {new Date(batch.invoiceDate).toLocaleDateString()}
                    </TableCell>
                    <TableCell>{batch.supplier.name}</TableCell>
                    <TableCell>
                      {batch.invoiceRef ? (
                        <Badge variant="outline" className="font-mono">
                          {batch.invoiceRef}
                        </Badge>
                      ) : (
                        <span className="text-muted-foreground">Not provided</span>
                      )}
                    </TableCell>
                    <TableCell className="tabular-nums">{batch._count.lines}</TableCell>
                    <TableCell className="text-right tabular-nums font-medium">
                      {formatAud(batch.totalCost)}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {new Date(batch.importedAt).toLocaleDateString()}
                    </TableCell>
                    <TableCell onClick={(e) => e.stopPropagation()}>
                      {deleteConfirm === batch.id ? (
                        <div className="flex items-center justify-end gap-1.5">
                          <span className="text-xs text-muted-foreground whitespace-nowrap">Delete?</span>
                          <Button
                            variant="destructive"
                            size="sm"
                            onClick={() => { void handleDelete(batch.id); setDeleteConfirm(null); }}
                            disabled={deleting === batch.id}
                          >
                            {deleting === batch.id ? <Loader2 className="size-3 animate-spin" /> : "Confirm"}
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setDeleteConfirm(null)}
                            disabled={deleting === batch.id}
                          >
                            Cancel
                          </Button>
                        </div>
                      ) : (
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          className="text-muted-foreground hover:text-destructive"
                          disabled={deleting === batch.id}
                          onClick={() => setDeleteConfirm(batch.id)}
                          aria-label={`Delete batch ${batch.id.slice(0, 8)}`}
                        >
                          {deleting === batch.id ? (
                            <Loader2 className="size-4 animate-spin" />
                          ) : (
                            <Trash2 className="size-4" />
                          )}
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <TablePagination pagination={batchesPagination} />
          </div>
        )}
        </CardContent>
      </Card>
    </div>
  );
}

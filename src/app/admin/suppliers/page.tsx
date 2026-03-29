"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2, Pencil, Plus, Trash2, Truck } from "lucide-react";
import { useSession } from "@/lib/auth-client";
import { formatDateLabel } from "@/lib/format";
import { AdminEmptyState } from "@/components/admin/empty-state";
import { AdminPageHeader } from "@/components/admin/page-header";
import {
  AdminReadinessCard,
  type ReadinessCheck,
} from "@/components/admin/readiness-card";
import { AdminRailNote } from "@/components/admin/rail-note";
import { AdminTableCellStack } from "@/components/admin/table-cell-stack";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Empty, EmptyHeader, EmptyTitle, EmptyDescription, EmptyMedia, EmptyContent } from "@/components/ui/empty";
import { TableSkeleton } from "@/components/admin/table-skeleton";
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { TableToolbar } from "@/components/admin/table-toolbar";
import { TablePagination, useTablePagination } from "@/components/admin/table-pagination";
import { SortableTableHead, useTableSort } from "@/components/admin/sortable-table-head";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import { sortItems } from "@/lib/table-sort";

interface Supplier {
  id: string;
  name: string;
  email: string | null;
  leadTimeDays: number;
  createdAt: string;
  _count: { purchases: number; ingredientPacks: number };
}

const DEFAULT_FORM = {
  name: "",
  email: "",
  leadTimeDays: 2,
};

type SupplierSortKey = "name" | "email" | "leadTime" | "purchases";

function describeLeadTime(days: number) {
  if (days <= 0) return "same-day supplier window";
  if (days <= 2) return "short lead-time supplier";
  if (days <= 7) return "within-the-week supplier";
  return "long lead-time supplier";
}

export default function SuppliersPage() {
  const session = useSession();
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Supplier | null>(null);
  const [form, setForm] = useState(DEFAULT_FORM);
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const { sort, toggleSort } = useTableSort<SupplierSortKey>({
    key: "name",
    direction: "asc",
  });

  const refresh = useCallback(async () => {
    const res = await fetch("/api/suppliers");
    if (res.ok) setSuppliers(await res.json());
  }, []);

  useEffect(() => {
    if (session.isPending || !session.data) return;

    let cancelled = false;

    async function loadInitial() {
      const res = await fetch("/api/suppliers");
      const data = res.ok ? await res.json() : null;

      if (cancelled) return;

      if (data) {
        setSuppliers(data);
      }

      setLoading(false);
    }

    void loadInitial();

    return () => {
      cancelled = true;
    };
  }, [session.isPending, session.data]);

  function openCreate() {
    setEditing(null);
    setForm(DEFAULT_FORM);
    setError("");
    setOpen(true);
  }

  function openEdit(supplier: Supplier) {
    setEditing(supplier);
    setForm({
      name: supplier.name,
      email: supplier.email ?? "",
      leadTimeDays: supplier.leadTimeDays,
    });
    setError("");
    setOpen(true);
  }

  async function handleSave() {
    setSaving(true);
    setError("");
    const url = editing ? `/api/suppliers/${editing.id}` : "/api/suppliers";
    const method = editing ? "PUT" : "POST";
    const payload = {
      name: form.name,
      email: form.email.trim() || null,
      leadTimeDays: form.leadTimeDays,
    };
    const res = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    if (res.ok) {
      setOpen(false);
      toast.success(editing ? "Supplier updated" : "Supplier created");
      void refresh();
    } else {
      const data = await res.json();
      setError(data.error ?? "Save failed");
    }

    setSaving(false);
  }

  async function handleDelete(supplier: Supplier) {
    setDeleting(supplier.id);
    const res = await fetch(`/api/suppliers/${supplier.id}`, { method: "DELETE" });

    if (res.ok) {
      toast.success("Supplier deleted");
      void refresh();
    } else {
      const data = await res.json();
      toast.error(data.error ?? "Delete failed");
    }

    setDeleting(null);
  }

  const filteredSuppliers = useMemo(() => {
    if (!search.trim()) return suppliers;
    const q = search.toLowerCase();
    return suppliers.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        (s.email && s.email.toLowerCase().includes(q))
    );
  }, [suppliers, search]);
  const sortedSuppliers = useMemo(
    () =>
      sortItems(filteredSuppliers, sort, {
        name: (supplier) => supplier.name,
        email: (supplier) => supplier.email,
        leadTime: (supplier) => supplier.leadTimeDays,
        purchases: (supplier) => supplier._count.purchases,
      }),
    [filteredSuppliers, sort]
  );
  const suppliersPagination = useTablePagination(sortedSuppliers);

  const { totalCount, withEmail, avgLeadTime } = useMemo(() => {
    if (!suppliers.length) return { totalCount: 0, withEmail: 0, avgLeadTime: 0 };
    let emailCount = 0;
    let leadSum = 0;
    for (const s of suppliers) {
      if (s.email) emailCount++;
      leadSum += s.leadTimeDays;
    }
    return {
      totalCount: suppliers.length,
      withEmail: emailCount,
      avgLeadTime: leadSum / suppliers.length,
    };
  }, [suppliers]);
  const supplierFormRows = useMemo(
    () => [
      {
        label: "Mode",
        value: editing ? "Edit supplier" : "New supplier",
      },
      {
        label: "Name",
        value: form.name.trim() || "Missing",
        valueClassName: form.name.trim() ? "text-foreground text-base leading-6" : "text-muted-foreground text-base leading-6",
      },
      {
        label: "Lead time",
        value: `${form.leadTimeDays} days`,
      },
      {
        label: "Purchases linked",
        value: editing?._count.purchases ?? 0,
      },
    ],
    [editing, form.leadTimeDays, form.name]
  );
  const supplierFormChecks = useMemo<ReadinessCheck[]>(
    () => [
      {
        label: "Supplier identity",
        detail: form.name.trim()
          ? "Supplier name is ready to save into the directory."
          : "Add the supplier name before saving.",
        status: form.name.trim() ? "complete" : "attention",
      },
      {
        label: "Contact channel",
        detail: form.email.trim()
          ? "Email is captured for ordering or follow-up."
          : "Email is optional, but useful for procurement follow-up.",
        status: form.email.trim() ? "complete" : "pending",
      },
      {
        label: "Lead time setup",
        detail:
          form.leadTimeDays >= 0
            ? `Lead time is set to ${form.leadTimeDays} day${form.leadTimeDays === 1 ? "" : "s"}.`
            : "Lead time must be zero or greater.",
        status: form.leadTimeDays >= 0 ? "complete" : "attention",
      },
      {
        label: "Directory safety",
        detail: editing
          ? editing._count.purchases > 0
            ? "This supplier is linked to purchase history, so delete remains protected."
            : "This supplier is not linked to purchase history and can be safely removed if needed."
          : "New suppliers can be edited after the first save.",
        status: editing
          ? editing._count.purchases > 0
            ? "complete"
            : "pending"
          : "pending",
      },
    ],
    [editing, form.email, form.leadTimeDays, form.name]
  );

  if (session.isPending) return null;

  return (
    <div className="flex flex-col gap-8">
      <AdminPageHeader
        eyebrow="Vendor Directory"
        title="Suppliers"
        description="Manage your supplier directory. Lead times and contact info feed purchase planning and reporting."
        action={
          <Button onClick={openCreate}>
            <Plus data-icon="inline-start" />
            Add Supplier
          </Button>
        }
        metrics={[
          {
            label: "Total Suppliers",
            value: totalCount,
            description: "in directory",
          },
          {
            label: "With Email",
            value: withEmail,
            description: "contactable suppliers",
          },
          {
            label: "Avg Lead Time",
            value: `${avgLeadTime.toFixed(1)} days`,
            description: "average delivery window",
          },
        ]}
        metricsClassName="sm:grid-cols-3 xl:grid-cols-3"
      />

      {open ? (
        <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_minmax(19rem,0.74fr)]">
          <Card className="gap-0 py-0 rounded-xl border-border/45 bg-card/40 shadow-none backdrop-blur-sm">
            <CardHeader className="gap-3 px-6 py-6">
              <CardTitle className="text-lg">{editing ? "Edit Supplier" : "Add Supplier"}</CardTitle>
              <CardDescription className="max-w-2xl text-sm leading-6">
                {editing
                  ? "Update supplier contact details and delivery lead time."
                  : "Add a new supplier to your directory."}
              </CardDescription>
            </CardHeader>
            <CardContent className="px-6 pb-6 pt-0">
              <div className="flex flex-col gap-5">
                <div className="shell-card-muted px-5 py-5">
                  <div className="flex flex-col gap-4">
                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor="supplier-name">Supplier name</Label>
                      <Input
                        id="supplier-name"
                        value={form.name}
                        onChange={(e) => setForm({ ...form, name: e.target.value })}
                        placeholder="e.g. Fresh Produce Co"
                      />
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor="supplier-email">Email (optional)</Label>
                      <Input
                        id="supplier-email"
                        type="email"
                        value={form.email}
                        onChange={(e) => setForm({ ...form, email: e.target.value })}
                        placeholder="orders@supplier.com"
                      />
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor="supplier-lead-time">Lead time (days)</Label>
                      <Input
                        id="supplier-lead-time"
                        type="number"
                        inputMode="numeric"
                        min={0}
                        max={90}
                        value={form.leadTimeDays}
                        onChange={(e) =>
                          setForm({ ...form, leadTimeDays: Number(e.target.value) })
                        }
                      />
                    </div>
                  </div>
                </div>

                {error ? (
                  <Alert variant="destructive" className="rounded-[1.35rem] border-destructive/35 bg-destructive/6 shadow-none">
                    <Truck className="h-4 w-4" />
                    <AlertTitle>Could not save supplier</AlertTitle>
                    <AlertDescription className="text-sm leading-6">{error}</AlertDescription>
                  </Alert>
                ) : null}
              </div>
            </CardContent>
          </Card>

          <div className="flex flex-col gap-4 xl:sticky xl:top-24 xl:self-start">
            <AdminReadinessCard
              title="Supplier profile"
              description="Use this rail to confirm the supplier record is complete enough for procurement and reporting."
              rows={supplierFormRows}
              checks={supplierFormChecks}
              action={
                <div className="flex w-full flex-col gap-2">
                  <Button onClick={handleSave} disabled={saving || !form.name.trim()} className="w-full">
                    {saving ? (
                      <>
                        <Loader2 data-icon="inline-start" className="animate-spin" />
                        Saving supplier
                      </>
                    ) : editing ? (
                      "Save changes"
                    ) : (
                      "Create supplier"
                    )}
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => { setOpen(false); setError(""); }}
                    className="w-full"
                  >
                    Cancel
                  </Button>
                </div>
              }
            />
            <AdminRailNote
              icon={<Truck className="size-4" />}
              title="Directory note"
              description="Suppliers linked to purchase batches remain protected from delete so historical AP evidence stays intact."
            />
          </div>
        </div>
      ) : null}

      <Card className="gap-0 py-0 rounded-xl border-border/45 bg-card/40 shadow-none backdrop-blur-sm">
        <CardHeader className="gap-3 px-6 py-6">
          <CardTitle className="text-lg">Supplier Directory</CardTitle>
          <CardDescription className="max-w-3xl text-sm leading-6">
            Suppliers linked to purchase batches cannot be deleted. Edit to update contact details or lead times.
          </CardDescription>
        </CardHeader>
        <CardContent className="px-6 pb-6 pt-0">
          {!loading && suppliers.length > 0 && (
            <TableToolbar
              title="Directory"
              searchPlaceholder="Filter suppliers by name or email..."
              searchValue={search}
              onSearch={(term) => {
                setSearch(term);
                suppliersPagination.resetPage();
              }}
              count={filteredSuppliers.length}
            />
          )}
          {loading ? (
            <TableSkeleton columns={5} rows={4} />
          ) : suppliers.length === 0 ? (
            <div className="py-8">
              <Empty>
                <EmptyHeader>
                  <EmptyMedia variant="icon"><Truck /></EmptyMedia>
                  <EmptyTitle>No suppliers yet</EmptyTitle>
                  <EmptyDescription>
                    Add your first supplier manually or use the Import page to bulk-load from your POS system.
                  </EmptyDescription>
                </EmptyHeader>
                <EmptyContent>
                  <Button onClick={openCreate}>
                    <Plus data-icon="inline-start" />
                    Add the first supplier
                  </Button>
                </EmptyContent>
              </Empty>
            </div>
          ) : filteredSuppliers.length === 0 ? (
            <div className="py-8">
              <AdminEmptyState
                icon={<Truck />}
                title="No suppliers match your filter"
                description="Try another supplier name or clear the search."
                action={
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setSearch("");
                      suppliersPagination.resetPage();
                    }}
                  >
                    Clear search
                  </Button>
                }
                className="border-0 bg-transparent py-2"
              />
            </div>
          ) : (
            <div className="table-shell-muted">
              <Table>
                <TableHeader>
                  <TableRow>
                    <SortableTableHead column="name" label="Name" sort={sort} onSort={toggleSort}>
                      Name
                    </SortableTableHead>
                    <SortableTableHead column="email" label="Email" sort={sort} onSort={toggleSort}>
                      Email
                    </SortableTableHead>
                    <SortableTableHead column="leadTime" label="Lead Time" sort={sort} onSort={toggleSort} align="right">
                      Lead Time
                    </SortableTableHead>
                    <SortableTableHead column="purchases" label="Purchases" sort={sort} onSort={toggleSort} align="right">
                      Purchases
                    </SortableTableHead>
                    <TableHead className="w-40 text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {suppliersPagination.pageItems.map((supplier) => (
                    <TableRow key={supplier.id}>
                      <TableCell>
                        <AdminTableCellStack
                          title={supplier.name}
                          description={`Added ${formatDateLabel(supplier.createdAt)}`}
                        />
                      </TableCell>
                      <TableCell>
                        <AdminTableCellStack
                          title={
                            supplier.email ? (
                              supplier.email
                            ) : (
                              <span className="text-muted-foreground/50">No email on file</span>
                            )
                          }
                          description={`${supplier._count.ingredientPacks} ingredient pack${supplier._count.ingredientPacks === 1 ? "" : "s"} linked`}
                          titleClassName={supplier.email ? "text-muted-foreground font-normal" : ""}
                        />
                      </TableCell>
                      <TableCell className="text-right">
                        <AdminTableCellStack
                          title={`${supplier.leadTimeDays}d`}
                          description={describeLeadTime(supplier.leadTimeDays)}
                          titleClassName="tabular-nums"
                          className="items-end"
                          descriptionClassName="text-right"
                        />
                      </TableCell>
                      <TableCell className="text-right">
                        <AdminTableCellStack
                          title={
                            <Badge variant={supplier._count.purchases > 0 ? "default" : "outline"}>
                              {supplier._count.purchases}
                            </Badge>
                          }
                          description={`${supplier._count.ingredientPacks} pack${supplier._count.ingredientPacks === 1 ? "" : "s"} configured`}
                          titleClassName="w-fit"
                          className="items-end"
                          descriptionClassName="text-right"
                        />
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            onClick={() => openEdit(supplier)}
                            aria-label={`Edit ${supplier.name}`}
                          >
                            <Pencil />
                          </Button>
                          <AlertDialog>
                            <AlertDialogTrigger asChild>
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                aria-label={`Delete ${supplier.name}`}
                                disabled={supplier._count.purchases > 0 || deleting === supplier.id}
                              >
                                {deleting === supplier.id ? <Loader2 className="animate-spin" /> : <Trash2 />}
                              </Button>
                            </AlertDialogTrigger>
                            <AlertDialogContent>
                              <AlertDialogHeader>
                                <AlertDialogTitle>Delete supplier?</AlertDialogTitle>
                                <AlertDialogDescription>
                                  This removes {supplier.name} from the directory. Suppliers linked to purchase history stay protected and cannot be deleted.
                                </AlertDialogDescription>
                              </AlertDialogHeader>
                              <AlertDialogFooter>
                                <AlertDialogCancel>Cancel</AlertDialogCancel>
                                <AlertDialogAction
                                  className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                                  onClick={() => { void handleDelete(supplier); }}
                                  disabled={deleting === supplier.id}
                                >
                                  {deleting === supplier.id ? (
                                    <Loader2 data-icon="inline-start" className="animate-spin" />
                                  ) : null}
                                  Delete supplier
                                </AlertDialogAction>
                              </AlertDialogFooter>
                            </AlertDialogContent>
                          </AlertDialog>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <TablePagination pagination={suppliersPagination} />
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

"use client";

import { useEffect, useMemo, useState } from "react";
import { Loader2, Pencil, Plus, Trash2, Truck } from "lucide-react";
import { useSession } from "@/lib/auth-client";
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";

interface Supplier {
  id: string;
  name: string;
  email: string | null;
  leadTimeDays: number;
  createdAt: string;
  _count: { purchases: number };
}

const DEFAULT_FORM = {
  name: "",
  email: "",
  leadTimeDays: 2,
};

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
  const [deleteTarget, setDeleteTarget] = useState<Supplier | null>(null);
  const [deleting, setDeleting] = useState(false);

  async function load() {
    setLoading(true);
    const res = await fetch("/api/suppliers");
    if (res.ok) {
      setSuppliers(await res.json());
    }
    setLoading(false);
  }

  useEffect(() => {
    if (!session.isPending && session.data) {
      void load();
    }
  }, [session.isPending, session.data]);

  function openCreate() {
    setEditing(null);
    setForm(DEFAULT_FORM);
    setError("");
    setDeleteTarget(null);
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
    setDeleteTarget(null);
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
      void load();
    } else {
      const data = await res.json();
      setError(data.error ?? "Save failed");
    }

    setSaving(false);
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    const res = await fetch(`/api/suppliers/${deleteTarget.id}`, { method: "DELETE" });

    if (res.ok) {
      setDeleteTarget(null);
      toast.success("Supplier deleted");
      void load();
    } else {
      const data = await res.json();
      toast.error(data.error ?? "Delete failed");
      setDeleteTarget(null);
    }

    setDeleting(false);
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
  const suppliersPagination = useTablePagination(filteredSuppliers);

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

  if (session.isPending) return null;

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex max-w-2xl flex-col gap-2">
            <h1 className="text-3xl font-bold tracking-tight text-foreground">Suppliers</h1>
            <p className="text-sm text-muted-foreground">
              Manage your supplier directory. Lead times and contact info feed purchase planning and reporting.
            </p>
          </div>
          <div className="shrink-0 pt-1">
            <Button onClick={openCreate}>
              <Plus data-icon="inline-start" />
              Add Supplier
            </Button>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Total Suppliers</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{totalCount}</div>
              <p className="text-xs text-muted-foreground">in directory</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">With Email</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{withEmail}</div>
              <p className="text-xs text-muted-foreground">contactable suppliers</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Avg Lead Time</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{avgLeadTime.toFixed(1)} days</div>
              <p className="text-xs text-muted-foreground">average delivery window</p>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Inline create / edit form */}
      {open ? (
        <Card>
          <CardHeader>
            <CardTitle>{editing ? "Edit Supplier" : "Add Supplier"}</CardTitle>
            <CardDescription>
              {editing
                ? "Update supplier contact details and delivery lead time."
                : "Add a new supplier to your directory."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex flex-col gap-5">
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

              {error ? (
                <Alert variant="destructive">
                  <Truck className="h-4 w-4" />
                  <AlertTitle>Could not save supplier</AlertTitle>
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              ) : null}

              <div className="flex gap-3">
                <Button
                  variant="outline"
                  className="flex-1"
                  onClick={() => { setOpen(false); setError(""); }}
                >
                  Cancel
                </Button>
                <Button className="flex-1" onClick={handleSave} disabled={saving}>
                  {saving ? (
                    <>
                      <Loader2 data-icon="inline-start" className="animate-spin" />
                      Saving…
                    </>
                  ) : editing ? (
                    "Save Changes"
                  ) : (
                    "Create Supplier"
                  )}
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Supplier Directory</CardTitle>
          <CardDescription>
            Suppliers linked to purchase batches cannot be deleted. Edit to update contact details or lead times.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {!loading && suppliers.length > 0 && (
            <TableToolbar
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
            <div className="space-y-4">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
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
            <div className="py-8 text-center text-sm text-muted-foreground">
              No suppliers match your filter.
            </div>
          ) : (
            <div className="rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead>Email</TableHead>
                    <TableHead>Lead Time</TableHead>
                    <TableHead>Purchases</TableHead>
                    <TableHead className="w-40 text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {suppliersPagination.pageItems.map((supplier) => (
                    <TableRow key={supplier.id}>
                      <TableCell className="font-medium text-foreground">{supplier.name}</TableCell>
                      <TableCell className="text-muted-foreground">
                        {supplier.email ? supplier.email : (
                          <span className="text-muted-foreground/50">—</span>
                        )}
                      </TableCell>
                      <TableCell className="tabular-nums">{supplier.leadTimeDays}d</TableCell>
                      <TableCell>
                        <Badge variant={supplier._count.purchases > 0 ? "default" : "outline"}>
                          {supplier._count.purchases}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        {deleteTarget?.id === supplier.id ? (
                          <div className="flex items-center justify-end gap-1.5">
                            <span className="text-xs text-muted-foreground whitespace-nowrap">Delete?</span>
                            <Button
                              variant="destructive"
                              size="sm"
                              onClick={handleDelete}
                              disabled={deleting}
                            >
                              {deleting ? <Loader2 className="size-3 animate-spin" /> : "Confirm"}
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setDeleteTarget(null)}
                              disabled={deleting}
                            >
                              Cancel
                            </Button>
                          </div>
                        ) : (
                          <div className="flex items-center justify-end gap-1">
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              onClick={() => openEdit(supplier)}
                              aria-label={`Edit ${supplier.name}`}
                            >
                              <Pencil />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              onClick={() => setDeleteTarget(supplier)}
                              aria-label={`Delete ${supplier.name}`}
                              disabled={supplier._count.purchases > 0}
                            >
                              <Trash2 />
                            </Button>
                          </div>
                        )}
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

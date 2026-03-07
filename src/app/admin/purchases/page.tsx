"use client";

import { useEffect, useState } from "react";
import { useSession } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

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
}

interface PurchaseLine {
  ingredientId: string;
  quantityAP: number;
  unit: string;
  totalCost: number;
  invoiceUnit?: string;
}

export default function PurchasesPage() {
  const session = useSession();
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
  const [result, setResult] = useState("");

  const UNITS = ["KG", "G", "L", "ML", "EACH"];

  async function load() {
    setLoading(true);
    const [bRes, iRes] = await Promise.all([
      fetch("/api/purchases"),
      fetch("/api/ingredients"),
    ]);
    if (bRes.ok) setBatches(await bRes.json());
    if (iRes.ok) setIngredients(await iRes.json());
    setLoading(false);
  }

  useEffect(() => {
    if (!session.isPending && session.data) load();
  }, [session.isPending, session.data]);

  async function handleSubmit() {
    setSaving(true);
    setResult("");
    const res = await fetch("/api/purchases", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ supplierId, invoiceDate, invoiceRef, lines }),
    });
    const data = await res.json();
    if (res.ok || res.status === 201) {
      setResult(`Batch created: ${data.id} — ${data.linesCreated} lines — $${data.totalCost}`);
      load();
    } else {
      setResult(`Error: ${data.error}`);
    }
    setSaving(false);
  }

  function updateLine(i: number, field: keyof PurchaseLine, value: string | number) {
    setLines((prev) => prev.map((l, li) => (li === i ? { ...l, [field]: value } : l)));
  }

  return (
    <div>
      <h1 className="text-2xl font-bold mb-6">Purchases</h1>

      <div className="border rounded p-4 mb-6 space-y-3 max-w-2xl">
        <h2 className="font-semibold">Enter Purchase Invoice</h2>
        <div className="flex gap-2">
          <div className="flex-1">
            <label className="text-sm text-gray-600">Supplier ID</label>
            <Input
              placeholder="Supplier ID (cuid)"
              value={supplierId}
              onChange={(e) => setSupplierId(e.target.value)}
            />
          </div>
          <div>
            <label className="text-sm text-gray-600">Invoice Date</label>
            <Input
              type="date"
              value={invoiceDate}
              onChange={(e) => setInvoiceDate(e.target.value)}
            />
          </div>
          <div>
            <label className="text-sm text-gray-600">Invoice Ref (optional)</label>
            <Input
              value={invoiceRef}
              onChange={(e) => setInvoiceRef(e.target.value)}
            />
          </div>
        </div>

        <div>
          <div className="flex justify-between items-center mb-2">
            <label className="text-sm font-medium">Lines</label>
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                setLines([...lines, { ingredientId: "", quantityAP: 0, unit: "KG", totalCost: 0 }])
              }
            >
              + Add Line
            </Button>
          </div>
          {lines.map((line, i) => (
            <div key={i} className="flex gap-2 mb-2 items-center">
              <select
                value={line.ingredientId}
                onChange={(e) => updateLine(i, "ingredientId", e.target.value)}
                className="flex-1 border rounded px-2 py-1 text-sm"
              >
                <option value="">-- ingredient --</option>
                {ingredients.map((ing) => (
                  <option key={ing.id} value={ing.id}>
                    {ing.name}
                  </option>
                ))}
              </select>
              <Input
                type="number"
                step="0.01"
                min={0}
                className="w-20"
                placeholder="Qty"
                value={line.quantityAP}
                onChange={(e) => updateLine(i, "quantityAP", Number(e.target.value))}
              />
              <select
                value={line.unit}
                onChange={(e) => updateLine(i, "unit", e.target.value)}
                className="border rounded px-2 py-1 text-sm"
              >
                {UNITS.map((u) => <option key={u}>{u}</option>)}
              </select>
              <Input
                type="number"
                step="0.01"
                min={0}
                className="w-24"
                placeholder="Total $"
                value={line.totalCost}
                onChange={(e) => updateLine(i, "totalCost", Number(e.target.value))}
              />
              <Button
                variant="outline"
                size="sm"
                onClick={() => setLines(lines.filter((_, li) => li !== i))}
              >
                ×
              </Button>
            </div>
          ))}
        </div>

        <Button onClick={handleSubmit} disabled={saving}>
          {saving ? "Saving..." : "Create Batch"}
        </Button>
        {result && (
          <p className={`text-sm ${result.startsWith("Error") ? "text-red-600" : "text-green-700"}`}>
            {result}
          </p>
        )}
      </div>

      <h2 className="font-semibold mb-3">Purchase History</h2>
      {loading ? (
        <p className="text-gray-500">Loading...</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Invoice Date</TableHead>
              <TableHead>Supplier</TableHead>
              <TableHead>Ref</TableHead>
              <TableHead>Lines</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {batches.map((b) => (
              <TableRow key={b.id}>
                <TableCell>{new Date(b.invoiceDate).toLocaleDateString()}</TableCell>
                <TableCell>{b.supplier.name}</TableCell>
                <TableCell>{b.invoiceRef ?? "—"}</TableCell>
                <TableCell>{b._count.lines}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}

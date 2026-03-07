"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { useSession } from "@/lib/auth-client";

interface Ingredient {
  id: string;
  name: string;
  baseUnit: string;
  defaultYieldPct: number;
  currentPriceAP: number;
  isActive: boolean;
}

const UNITS = ["KG", "G", "L", "ML", "EACH"];

export default function IngredientsPage() {
  const session = useSession();
  const [ingredients, setIngredients] = useState<Ingredient[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Ingredient | null>(null);
  const [form, setForm] = useState({
    name: "",
    baseUnit: "KG",
    defaultYieldPct: 100,
    currentPriceAP: 0,
    isActive: true,
  });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function load() {
    setLoading(true);
    const res = await fetch("/api/ingredients");
    if (res.ok) setIngredients(await res.json());
    setLoading(false);
  }

  // Wait for session to be established before fetching (handles OAuth verifier race)
  useEffect(() => {
    if (!session.isPending && session.data) {
      load();
    }
  }, [session.isPending, session.data]);

  function openCreate() {
    setEditing(null);
    setForm({ name: "", baseUnit: "KG", defaultYieldPct: 100, currentPriceAP: 0, isActive: true });
    setError("");
    setOpen(true);
  }

  function openEdit(ing: Ingredient) {
    setEditing(ing);
    setForm({
      name: ing.name,
      baseUnit: ing.baseUnit,
      defaultYieldPct: ing.defaultYieldPct,
      currentPriceAP: ing.currentPriceAP,
      isActive: ing.isActive,
    });
    setError("");
    setOpen(true);
  }

  async function handleSave() {
    setSaving(true);
    setError("");
    const url = editing ? `/api/ingredients/${editing.id}` : "/api/ingredients";
    const method = editing ? "PUT" : "POST";
    const res = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    if (res.ok) {
      setOpen(false);
      load();
    } else {
      const data = await res.json();
      setError(data.error ?? "Save failed");
    }
    setSaving(false);
  }

  return (
    <div>
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-2xl font-bold">Ingredients</h1>
        <Button onClick={openCreate}>Add Ingredient</Button>
      </div>

      {loading ? (
        <p className="text-gray-500">Loading...</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Unit</TableHead>
              <TableHead>Yield %</TableHead>
              <TableHead>Price AP (AUD)</TableHead>
              <TableHead>Status</TableHead>
              <TableHead></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {ingredients.map((ing) => (
              <TableRow key={ing.id}>
                <TableCell className="font-medium">{ing.name}</TableCell>
                <TableCell>{ing.baseUnit}</TableCell>
                <TableCell>{ing.defaultYieldPct}%</TableCell>
                <TableCell>${Number(ing.currentPriceAP).toFixed(2)}</TableCell>
                <TableCell>
                  <Badge variant={ing.isActive ? "default" : "secondary"}>
                    {ing.isActive ? "Active" : "Inactive"}
                  </Badge>
                </TableCell>
                <TableCell>
                  <Button variant="outline" size="sm" onClick={() => openEdit(ing)}>
                    Edit
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? "Edit Ingredient" : "Add Ingredient"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <label className="text-sm font-medium">Name</label>
              <Input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </div>
            <div>
              <label className="text-sm font-medium">Base Unit</label>
              <select
                value={form.baseUnit}
                onChange={(e) => setForm({ ...form, baseUnit: e.target.value })}
                className="w-full border rounded px-3 py-2 text-sm"
              >
                {UNITS.map((u) => <option key={u}>{u}</option>)}
              </select>
            </div>
            <div>
              <label className="text-sm font-medium">Default Yield %</label>
              <Input
                type="number"
                min={1}
                max={100}
                value={form.defaultYieldPct}
                onChange={(e) => setForm({ ...form, defaultYieldPct: Number(e.target.value) })}
              />
            </div>
            <div>
              <label className="text-sm font-medium">Current Price AP (AUD/unit)</label>
              <Input
                type="number"
                step="0.01"
                min={0}
                value={form.currentPriceAP}
                onChange={(e) => setForm({ ...form, currentPriceAP: Number(e.target.value) })}
              />
            </div>
            {error && <p className="text-sm text-red-600">{error}</p>}
            <Button className="w-full" onClick={handleSave} disabled={saving}>
              {saving ? "Saving..." : "Save"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

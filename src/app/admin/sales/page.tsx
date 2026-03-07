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
import { Badge } from "@/components/ui/badge";

interface SalesBatch {
  id: string;
  weekStart: string;
  weekEnd: string;
  source: string;
  importedAt: string;
  _count: { lines: number };
}

export default function SalesPage() {
  const session = useSession();
  const [batches, setBatches] = useState<SalesBatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [weekStart, setWeekStart] = useState("");
  const [weekEnd, setWeekEnd] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [result, setResult] = useState<string>("");

  async function load() {
    setLoading(true);
    const res = await fetch("/api/sales");
    if (res.ok) setBatches(await res.json());
    setLoading(false);
  }

  useEffect(() => {
    if (!session.isPending && session.data) load();
  }, [session.isPending, session.data]);

  async function handleUpload() {
    if (!file || !weekStart || !weekEnd) {
      setResult("Select a file and set week dates.");
      return;
    }
    setUploading(true);
    setResult("");
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch(
      `/api/sales/upload?weekStart=${weekStart}&weekEnd=${weekEnd}`,
      { method: "POST", body: fd }
    );
    const data = await res.json();
    if (res.ok || res.status === 201) {
      setResult(
        `Imported ${data.linesImported} lines (${data.linesRejected} unmapped). Format: ${data.format}. Batch: ${data.batchId}`
      );
      if (data.unmappedItems?.length > 0) {
        setResult(
          (prev) =>
            prev +
            `\nUnmapped POS codes: ${data.unmappedItems.map((u: { posCode: string }) => u.posCode).join(", ")}`
        );
      }
      load();
    } else {
      setResult(`Error: ${data.error}`);
    }
    setUploading(false);
  }

  return (
    <div>
      <h1 className="text-2xl font-bold mb-6">Sales Upload</h1>

      <div className="border rounded p-4 mb-6 space-y-3 max-w-lg">
        <h2 className="font-semibold">Upload CSV or JSON</h2>
        <div className="flex gap-2">
          <div>
            <label className="text-sm text-gray-600">Week Start</label>
            <Input
              type="date"
              value={weekStart}
              onChange={(e) => setWeekStart(e.target.value)}
            />
          </div>
          <div>
            <label className="text-sm text-gray-600">Week End</label>
            <Input
              type="date"
              value={weekEnd}
              onChange={(e) => setWeekEnd(e.target.value)}
            />
          </div>
        </div>
        <Input
          type="file"
          accept=".csv,.json"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        />
        <Button onClick={handleUpload} disabled={uploading}>
          {uploading ? "Uploading..." : "Upload"}
        </Button>
        {result && (
          <pre className="text-xs bg-gray-50 p-2 rounded whitespace-pre-wrap">
            {result}
          </pre>
        )}
      </div>

      <h2 className="font-semibold mb-3">Upload History</h2>
      {loading ? (
        <p className="text-gray-500">Loading...</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Week</TableHead>
              <TableHead>Source</TableHead>
              <TableHead>Lines</TableHead>
              <TableHead>Imported At</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {batches.map((b) => (
              <TableRow key={b.id}>
                <TableCell>
                  {new Date(b.weekStart).toLocaleDateString()} –{" "}
                  {new Date(b.weekEnd).toLocaleDateString()}
                </TableCell>
                <TableCell>
                  <Badge variant="outline">{b.source}</Badge>
                </TableCell>
                <TableCell>{b._count.lines}</TableCell>
                <TableCell>
                  {new Date(b.importedAt).toLocaleDateString()}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}

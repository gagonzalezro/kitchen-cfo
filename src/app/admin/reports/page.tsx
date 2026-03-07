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

interface Report {
  id: string;
  weekStart: string;
  weekEnd: string;
  status: string;
  dataConfidence: string;
  savingsEstimated: number;
  generatedAt: string;
}

const STATUS_COLORS: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
  DRAFT: "secondary",
  GENERATED: "default",
  SENT: "default",
  FAILED: "destructive",
};

const DCI_COLORS: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
  HIGH: "default",
  MEDIUM: "secondary",
  LOW: "destructive",
};

export default function ReportsPage() {
  const session = useSession();
  const [reports, setReports] = useState<Report[]>([]);
  const [loading, setLoading] = useState(true);
  const [weekStart, setWeekStart] = useState("");
  const [weekEnd, setWeekEnd] = useState("");
  const [sendEmail, setSendEmail] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [result, setResult] = useState<string>("");
  const [selectedReport, setSelectedReport] = useState<string | null>(null);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [feedbackSaving, setFeedbackSaving] = useState(false);

  async function load() {
    setLoading(true);
    const res = await fetch("/api/reports");
    if (res.ok) setReports(await res.json());
    setLoading(false);
  }

  useEffect(() => {
    if (!session.isPending && session.data) load();
  }, [session.isPending, session.data]);

  async function handleGenerate() {
    if (!weekStart || !weekEnd) {
      setResult("Set week start and end dates.");
      return;
    }
    setGenerating(true);
    setResult("");
    const res = await fetch("/api/reports/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ weekStart, weekEnd, sendEmail }),
    });
    const data = await res.json();
    if (res.ok || res.status === 207 || res.status === 201) {
      setResult(
        `Report ${data.reportId} | Status: ${data.status} | DCI: ${data.dci} | ` +
        `Sales: $${data.salesTotal?.toFixed(2)} | FC%: ${data.foodCostRealPct?.toFixed(1)}% | ` +
        `Variance: $${data.varianceAud?.toFixed(2)} | Savings: $${data.potentialSavingsAud?.toFixed(2)}`
      );
      load();
    } else {
      setResult(`Error: ${data.error}${data.code ? ` (${data.code})` : ""}`);
    }
    setGenerating(false);
  }

  async function handleFeedback() {
    if (!selectedReport) return;
    setFeedbackSaving(true);
    const res = await fetch("/api/report-feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ weeklyReportId: selectedReport, accuracyRating: rating, comment }),
    });
    if (res.ok) {
      setSelectedReport(null);
      setComment("");
      setRating(5);
      alert("Feedback saved.");
    }
    setFeedbackSaving(false);
  }

  return (
    <div>
      <h1 className="text-2xl font-bold mb-6">Reports</h1>

      <div className="border rounded p-4 mb-6 space-y-3 max-w-lg">
        <h2 className="font-semibold">Generate Weekly Report</h2>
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
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={sendEmail}
            onChange={(e) => setSendEmail(e.target.checked)}
          />
          Send email after generation
        </label>
        <Button onClick={handleGenerate} disabled={generating}>
          {generating ? "Generating..." : "Generate Report"}
        </Button>
        {result && (
          <pre className="text-xs bg-gray-50 p-2 rounded whitespace-pre-wrap">
            {result}
          </pre>
        )}
      </div>

      <h2 className="font-semibold mb-3">Report History</h2>
      {loading ? (
        <p className="text-gray-500">Loading...</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Week</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>DCI</TableHead>
              <TableHead>Est. Savings</TableHead>
              <TableHead>Generated</TableHead>
              <TableHead>Feedback</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {reports.map((r) => (
              <TableRow key={r.id}>
                <TableCell>
                  {new Date(r.weekStart).toLocaleDateString()} –{" "}
                  {new Date(r.weekEnd).toLocaleDateString()}
                </TableCell>
                <TableCell>
                  <Badge variant={STATUS_COLORS[r.status] ?? "outline"}>
                    {r.status}
                  </Badge>
                </TableCell>
                <TableCell>
                  <Badge variant={DCI_COLORS[r.dataConfidence] ?? "outline"}>
                    {r.dataConfidence}
                  </Badge>
                </TableCell>
                <TableCell>${Number(r.savingsEstimated).toFixed(2)}</TableCell>
                <TableCell>
                  {new Date(r.generatedAt).toLocaleDateString()}
                </TableCell>
                <TableCell>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setSelectedReport(r.id)}
                  >
                    Rate
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      {selectedReport && (
        <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50">
          <div className="bg-white rounded p-6 space-y-3 w-80">
            <h3 className="font-semibold">Rate Report Accuracy</h3>
            <div>
              <label className="text-sm font-medium">Rating (1-5)</label>
              <Input
                type="number"
                min={1}
                max={5}
                value={rating}
                onChange={(e) => setRating(Number(e.target.value))}
              />
            </div>
            <div>
              <label className="text-sm font-medium">Comment (optional)</label>
              <textarea
                className="w-full border rounded px-3 py-2 text-sm"
                rows={3}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
              />
            </div>
            <div className="flex gap-2">
              <Button onClick={handleFeedback} disabled={feedbackSaving}>
                {feedbackSaving ? "Saving..." : "Submit"}
              </Button>
              <Button variant="outline" onClick={() => setSelectedReport(null)}>
                Cancel
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

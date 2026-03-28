"use client";

// Report disputes panel — shows existing disputes + form to create new ones.
// Mounts on /reports/[id] page as a client island.

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Loader2, MessageSquarePlus, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";

type Dispute = {
  id: string;
  field: string;
  oldValue: string;
  newValue: string;
  reason: string;
  createdAt: string;
  resolvedAt: string | null;
};

export function ReportDisputes({ reportId }: { reportId: string }) {
  const [disputes, setDisputes] = useState<Dispute[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Form state
  const [field, setField] = useState("");
  const [oldValue, setOldValue] = useState("");
  const [newValue, setNewValue] = useState("");
  const [reason, setReason] = useState("");

  const load = useCallback(() => {
    fetch(`/api/disputes?reportId=${reportId}`)
      .then((r) => r.json())
      .then((data) => { if (Array.isArray(data)) setDisputes(data); })
      .catch(() => { toast.error("Failed to load disputes"); })
      .finally(() => setLoading(false));
  }, [reportId]);

  useEffect(() => { load(); }, [load]);

  async function handleSubmit() {
    if (!field.trim() || !reason.trim()) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/disputes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ weeklyReportId: reportId, field: field.trim(), oldValue, newValue, reason: reason.trim() }),
      });
      if (!res.ok) { toast.error("Failed to submit dispute"); return; }
      toast.success("Dispute submitted");
      setField(""); setOldValue(""); setNewValue(""); setReason("");
      setShowForm(false);
      load();
    } catch { toast.error("Network error"); }
    finally { setSubmitting(false); }
  }

  return (
    <Card className="rounded-xl border border-border/70 bg-secondary/50 shadow-none">
      <CardContent className="flex flex-col gap-4 px-6 py-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertTriangle className="size-4 text-muted-foreground" />
            <h3 className="text-sm font-semibold">Disputes</h3>
            {disputes.length > 0 && (
              <Badge variant="secondary" className="text-xs">{disputes.length}</Badge>
            )}
          </div>
          <Button variant="ghost" size="sm" onClick={() => setShowForm(!showForm)}>
            <MessageSquarePlus className="mr-1 size-3.5" />
            {showForm ? "Cancel" : "Flag issue"}
          </Button>
        </div>

        {/* Create form */}
        {showForm && (
          <div className="flex flex-col gap-3 rounded-lg border border-border/40 bg-background/50 p-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="flex flex-col gap-1">
                <Label htmlFor="dispute-field" className="text-xs">Field</Label>
                <Input id="dispute-field" placeholder="e.g. yield_chicken" value={field} onChange={(e) => setField(e.target.value)} />
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor="dispute-old" className="text-xs">Old value</Label>
                <Input id="dispute-old" placeholder="80" value={oldValue} onChange={(e) => setOldValue(e.target.value)} />
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor="dispute-new" className="text-xs">New value</Label>
                <Input id="dispute-new" placeholder="75" value={newValue} onChange={(e) => setNewValue(e.target.value)} />
              </div>
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="dispute-reason" className="text-xs">Reason</Label>
              <Textarea id="dispute-reason" placeholder="Why this should be corrected..." value={reason} onChange={(e) => setReason(e.target.value)} rows={2} />
            </div>
            <Button size="sm" onClick={handleSubmit} disabled={submitting || !field.trim() || !reason.trim()} className="self-end">
              {submitting ? <Loader2 className="mr-1 size-3.5 animate-spin" /> : <Send className="mr-1 size-3.5" />}
              Submit
            </Button>
          </div>
        )}

        {/* List */}
        {loading ? (
          <p className="text-xs text-muted-foreground">Loading...</p>
        ) : disputes.length === 0 ? (
          <p className="text-xs text-muted-foreground">No disputes filed for this report.</p>
        ) : (
          <div className="flex flex-col gap-2">
            {disputes.map((d) => (
              <div key={d.id} className="flex items-start gap-2 rounded-lg border border-border/40 bg-background/50 px-3 py-2">
                {d.resolvedAt ? (
                  <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-(--tone-success-foreground)" />
                ) : (
                  <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-(--tone-warning-foreground)" />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold">{d.field}</span>
                    <span className="text-xs text-muted-foreground">{d.oldValue} → {d.newValue}</span>
                    {d.resolvedAt && <Badge variant="secondary" className="text-[10px]">Resolved</Badge>}
                  </div>
                  <p className="text-xs text-muted-foreground">{d.reason}</p>
                  <p className="text-[10px] text-muted-foreground/60">{new Date(d.createdAt).toLocaleDateString("en-AU")}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

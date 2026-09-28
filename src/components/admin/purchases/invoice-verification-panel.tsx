// src/components/admin/purchases/invoice-verification-panel.tsx
// UI for invoice batch verification (E03+B1).
// Allows OWNER/FOUNDER_ADMIN to verify/revoke invoice batches.
// Shows verification status, audit trail, and evidence snapshot.

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Shield, AlertCircle, RotateCcw, FileCheck, User } from "lucide-react";
import { formatAud, formatDateLabel } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

interface EvidenceSnapshot {
  fileHash?: string | null;
  invoiceRef?: string | null;
  invoiceDate?: string;
  supplierName?: string | null;
  lineCount?: number;
  totalCostAud?: number;
  lines?: Array<{
    ingredientId: string;
    ingredientName: string;
    baseUnit: string;
    quantityAP: string;
    unit: string;
    totalCost: string;
    invoiceUnit: string | null;
    invoiceUnitCost: string | null;
    baseQuantity: string;
    baseUnitCost: string;
  }>;
}

interface VerificationEvent {
  id: string;
  kind: "VERIFIED" | "REVOKED" | "INVALIDATED_AUTO";
  actor: string;
  reason: string | null;
  evidenceSnapshot: EvidenceSnapshot | null;
  createdAt: string;
}

export interface BatchVerificationData {
  id: string;
  verifiedAt: string | null;
  verifiedBy: string | null;
  fileHash: string | null;
  invoiceRef: string | null;
  invoiceDate: string;
  supplier: { name: string; leadTimeDays: number };
  lines: Array<{
    id: string;
    ingredientId?: string;
    quantityAP: number;
    unit: string;
    totalCost: number;
    invoiceUnit: string | null;
    invoiceUnitCost: number | null;
    baseQuantity: number;
    baseUnitCost: number;
    ingredient: { name: string; baseUnit: string; currentPriceAP: number | string; isActive: boolean };
  }>;
  verificationEvents: VerificationEvent[];
}

interface Props {
  batch: BatchVerificationData;
  onVerify?: () => void;
  onRevoke?: () => void;
}

function formatTimestamp(iso: string) {
  const d = new Date(iso);
  return d.toLocaleString("en-AU", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function getStatusBadge(kind: VerificationEvent["kind"]) {
  switch (kind) {
    case "VERIFIED":
      return (
        <Badge variant="default" className="flex items-center gap-1">
          <FileCheck className="size-3" />
          Verified
        </Badge>
      );
    case "REVOKED":
      return (
        <Badge variant="destructive" className="flex items-center gap-1">
          <AlertCircle className="size-3" />
          Revoked
        </Badge>
      );
    case "INVALIDATED_AUTO":
      return (
        <Badge variant="secondary" className="flex items-center gap-1">
          <RotateCcw className="size-3" />
          Auto-invalidated
        </Badge>
      );
  }
}

export function InvoiceVerificationPanel({ batch, onVerify, onRevoke }: Props) {
  const [verifying, setVerifying] = useState(false);
  const [revoking, setRevoking] = useState(false);
  const [revokeReason, setRevokeReason] = useState("");
  const [showRevokeDialog, setShowRevokeDialog] = useState(false);
  const [showSnapshot, setShowSnapshot] = useState<VerificationEvent | null>(null);
  const revokeTriggerRef = useRef<HTMLButtonElement | null>(null);
  const revokeTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  // D-financial-e2e: Escape closes the revoke dialog and focus returns to the
  // trigger; focus moves into the dialog on open. Minimal a11y without new deps.
  useEffect(() => {
    if (!showRevokeDialog) return;
    revokeTextareaRef.current?.focus();
    const trigger = revokeTriggerRef.current;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setShowRevokeDialog(false);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      trigger?.focus();
    };
  }, [showRevokeDialog]);

  const isVerified = !!batch.verifiedAt && !!batch.verifiedBy;
  const latestVerification = batch.verificationEvents.find((e) => e.kind === "VERIFIED");
  const latestInvalidation = batch.verificationEvents.find((e) => e.kind === "INVALIDATED_AUTO");

  const handleVerify = useCallback(async () => {
    if (!onVerify) return;
    setVerifying(true);
    try {
      const r = await fetch(`/api/admin/purchases/batches/${batch.id}/verify`, {
        method: "PATCH",
      });
      const data = await r.json();
      if (!r.ok) {
        toast.error(data.error ?? "Verification failed");
        return;
      }
      toast.success("Invoice verified successfully");
      onVerify();
    } catch {
      toast.error("Verification failed");
    } finally {
      setVerifying(false);
    }
  }, [batch.id, onVerify]);

  const handleRevoke = useCallback(async () => {
    if (!onRevoke || !revokeReason.trim()) return;
    setRevoking(true);
    try {
      const r = await fetch(`/api/admin/purchases/batches/${batch.id}/revoke`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: revokeReason.trim() }),
      });
      const data = await r.json();
      if (!r.ok) {
        toast.error(data.error ?? "Revocation failed");
        return;
      }
      toast.success("Verification revoked");
      setShowRevokeDialog(false);
      setRevokeReason("");
      onRevoke();
    } catch {
      toast.error("Revocation failed");
    } finally {
      setRevoking(false);
    }
  }, [batch.id, onRevoke, revokeReason]);

  const hasAutoInvalidation = !!latestInvalidation;

  return (
    <Card className="gap-0 py-0 rounded-xl border-border/45 bg-card/40 shadow-none backdrop-blur-sm">
      <CardHeader>
        <div className="flex items-start justify-between gap-4">
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center gap-2">
              <CardTitle className="text-foreground">Invoice Verification</CardTitle>
              {getStatusBadge(latestVerification?.kind ?? "REVOKED")}
            </div>
            <CardDescription>
              Human verification against the original invoice is required for price attribution.
              {isVerified
                ? " This batch is verified and eligible for attribution."
                : " Unverified batches cannot be used as evidence."}
            </CardDescription>
          </div>
          {isVerified && !hasAutoInvalidation && !revoking && !verifying && (
            <Button
              variant="outline"
              size="sm"
              ref={revokeTriggerRef}
              onClick={() => setShowRevokeDialog(true)}
              disabled={revoking || verifying}
            >
              <RotateCcw className="size-3" data-icon="inline-start" />
              Revoke
            </Button>
          )}
          {!isVerified && !verifying && !revoking && (
            <Button
              variant="default"
              size="sm"
              onClick={handleVerify}
              disabled={verifying || revoking}
              className="flex items-center gap-1"
            >
              <Shield className="size-3" data-icon="inline-start" />
              {verifying ? "Verifying…" : "Verify Invoice"}
            </Button>
          )}
        </div>
      </CardHeader>

      <CardContent className="grid gap-4">
        {/* Status summary */}
        <div className="grid gap-3 md:grid-cols-3">
          <div className="shell-card-muted px-4 py-3 rounded-lg">
            <p className="text-xs text-muted-foreground">Status</p>
            <p className="mt-1 font-medium">
              {isVerified && !hasAutoInvalidation ? (
                <span className="text-green-600 dark:text-green-400">Verified</span>
              ) : hasAutoInvalidation ? (
                <span className="text-amber-600 dark:text-amber-400">Invalidated (data changed)</span>
              ) : (
                <span className="text-muted-foreground">Unverified</span>
              )}
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {isVerified && !hasAutoInvalidation
                ? `Verified on ${formatDateLabel(batch.verifiedAt!)} by ${batch.verifiedBy}`
                : hasAutoInvalidation
                  ? `Auto-invalidated on ${formatDateLabel(latestInvalidation!.createdAt)}`
                  : "No verification recorded"}
            </p>
          </div>

          <div className="shell-card-muted px-4 py-3 rounded-lg">
            <p className="text-xs text-muted-foreground">Invoice</p>
            <p className="mt-1 font-medium font-mono text-sm">
              {batch.invoiceRef ?? "No reference"}
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {batch.supplier.name} · {formatDateLabel(batch.invoiceDate)}
            </p>
          </div>

          <div className="shell-card-muted px-4 py-3 rounded-lg">
            <p className="text-xs text-muted-foreground">File Hash</p>
            <p className="mt-1 font-mono text-xs truncate">
              {batch.fileHash ?? "Not recorded"}
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              SHA-256 of uploaded file content
            </p>
          </div>
        </div>

        {/* Evidence snapshot from latest verification */}
        {latestVerification?.evidenceSnapshot && (
          <div className="rounded-lg border border-border/50 p-4">
            <div className="flex items-center justify-between mb-2">
              <p className="font-medium text-sm">Evidence Snapshot (at verification)</p>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setShowSnapshot(latestVerification!)}
              >
                View details
              </Button>
            </div>
            <div className="grid gap-2 text-sm md:grid-cols-2">
              <div>
                <span className="text-muted-foreground">Lines: </span>
                <span className="font-medium">{latestVerification.evidenceSnapshot.lineCount}</span>
              </div>
              <div>
                <span className="text-muted-foreground">Total: </span>
                <span className="font-medium">{formatAud(latestVerification.evidenceSnapshot.totalCostAud)}</span>
              </div>
              <div>
                <span className="text-muted-foreground">Supplier: </span>
                <span className="font-medium">{latestVerification.evidenceSnapshot.supplierName ?? "Unknown"}</span>
              </div>
              <div>
                <span className="text-muted-foreground">File hash: </span>
                <span className="font-mono text-xs">
                  {latestVerification.evidenceSnapshot.fileHash?.slice(0, 16) ?? "N/A"}...
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Auto-invalidation warning */}
        {hasAutoInvalidation && (
          <div className="rounded-lg border border-amber-500/30 bg-amber-50/30 dark:bg-amber-900/20 p-4">
            <div className="flex items-start gap-3">
              <AlertCircle className="size-5 text-amber-600 dark:text-amber-400 mt-0.5" />
              <div>
                <p className="font-medium text-amber-800 dark:text-amber-200">
                  Verification Auto-Invalidated
                </p>
                <p className="mt-1 text-sm text-amber-700 dark:text-amber-300">
                  {latestInvalidation!.reason}
                </p>
                <p className="mt-1 text-xs text-amber-600 dark:text-amber-400">
                  Invalidated on {formatTimestamp(latestInvalidation!.createdAt)} by {latestInvalidation!.actor}
                </p>
                <p className="mt-2 text-xs text-amber-600 dark:text-amber-400">
                  Re-verify the invoice against the original after reviewing the changes.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Verification audit trail */}
        <div>
          <div className="flex items-center justify-between mb-3">
            <p className="font-medium">Verification History</p>
            <Badge variant="outline" className="text-xs">
              {batch.verificationEvents.length} event{batch.verificationEvents.length !== 1 ? "s" : ""}
            </Badge>
          </div>
          <div className="space-y-2">
            {batch.verificationEvents.map((event) => (
              <div
                key={event.id}
                className={cn(
                  "rounded-lg border p-3 text-sm",
                  event.kind === "VERIFIED" && "border-green-500/30 bg-green-50/30 dark:bg-green-900/20",
                  event.kind === "REVOKED" && "border-red-500/30 bg-red-50/30 dark:bg-red-900/20",
                  event.kind === "INVALIDATED_AUTO" && "border-amber-500/30 bg-amber-50/30 dark:bg-amber-900/20",
                )}
              >
                <div className="flex items-start gap-3">
                  <div className="flex flex-col items-center gap-1">
                    {getStatusBadge(event.kind)}
                    <span className="text-xs text-muted-foreground font-mono">
                      {formatTimestamp(event.createdAt)}
                    </span>
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-medium">
                        {event.kind === "VERIFIED" ? "Verified" : event.kind === "REVOKED" ? "Revoked" : "Auto-invalidated"}
                      </span>
                      <User className="size-3 text-muted-foreground" />
                      <span className="text-xs text-muted-foreground font-mono">{event.actor}</span>
                    </div>
                    {event.reason && (
                      <p className="mt-1 text-xs text-muted-foreground">{event.reason}</p>
                    )}
                    {event.evidenceSnapshot && event.kind === "VERIFIED" && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="mt-2"
                        onClick={() => setShowSnapshot(event)}
                      >
                        View evidence snapshot
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            ))}
            {batch.verificationEvents.length === 0 && (
              <p className="text-sm text-muted-foreground text-center py-4">
                No verification events recorded yet.
              </p>
            )}
          </div>
        </div>
      </CardContent>

      {/* Snapshot modal */}
      {showSnapshot && showSnapshot.evidenceSnapshot && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
          <div className="bg-background rounded-xl border shadow-xl max-w-3xl w-full max-h-[80vh] overflow-auto">
            <div className="flex items-center justify-between p-4 border-b">
              <h3 className="font-semibold">Evidence Snapshot</h3>
              <Button variant="ghost" size="sm" onClick={() => setShowSnapshot(null)}>
                ✕
              </Button>
            </div>
            <div className="p-4 space-y-4">
              {(() => {
                const snap = showSnapshot?.evidenceSnapshot;
                return (
                  <div className="grid gap-2 md:grid-cols-2 text-sm">
                    <div><span className="text-muted-foreground">Verified by: </span><span className="font-medium">{showSnapshot?.actor}</span></div>
                    <div><span className="text-muted-foreground">At: </span><span className="font-medium">{formatTimestamp(showSnapshot?.createdAt ?? "")}</span></div>
                    {snap ? (
                      <>
                        <div><span className="text-muted-foreground">File hash: </span><span className="font-mono text-xs">{snap.fileHash ?? "N/A"}</span></div>
                        <div><span className="text-muted-foreground">Invoice ref: </span><span className="font-medium">{snap.invoiceRef ?? "N/A"}</span></div>
                        <div><span className="text-muted-foreground">Invoice date: </span><span>{snap.invoiceDate}</span></div>
                        <div><span className="text-muted-foreground">Supplier: </span><span>{snap.supplierName ?? "Unknown"}</span></div>
                        <div><span className="text-muted-foreground">Lines: </span><span>{snap.lineCount}</span></div>
                        <div><span className="text-muted-foreground">Total cost: </span><span className="font-medium">{formatAud(snap.totalCostAud)}</span></div>
                      </>
                    ) : (
                      <div className="text-muted-foreground">No evidence snapshot available</div>
                    )}
                  </div>
                );
              })()}
              <div className="border-t pt-4">
                <h4 className="font-medium mb-2">Line Items</h4>
                <div className="overflow-x-auto">
                  <Table className="min-w-full text-sm">
                    <TableHeader>
                      <TableRow className="text-left text-muted-foreground border-b">
                        <TableHead className="pb-2">Ingredient</TableHead>
                        <TableHead className="pb-2 text-right">Qty AP</TableHead>
                        <TableHead className="pb-2 text-right">Unit</TableHead>
                        <TableHead className="pb-2 text-right">Base Qty</TableHead>
                        <TableHead className="pb-2 text-right">Base Unit</TableHead>
                        <TableHead className="pb-2 text-right">Cost/Base</TableHead>
                        <TableHead className="pb-2 text-right">Total</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {showSnapshot.evidenceSnapshot.lines?.map((line, i: number) => (
                        <TableRow key={i} className="border-b">
                          <TableCell className="py-2">{line.ingredientName}</TableCell>
                          <TableCell className="py-2 text-right">{Number(line.quantityAP).toLocaleString("en-AU", {maximumFractionDigits: 3})}</TableCell>
                          <TableCell className="py-2 text-right">{line.unit}</TableCell>
                          <TableCell className="py-2 text-right">{Number(line.baseQuantity).toLocaleString("en-AU", {maximumFractionDigits: 3})}</TableCell>
                          <TableCell className="py-2 text-right">{line.baseUnit}</TableCell>
                          <TableCell className="py-2 text-right">{formatAud(Number(line.baseUnitCost))}</TableCell>
                          <TableCell className="py-2 text-right font-medium">{formatAud(Number(line.totalCost))}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Revoke dialog */}
      {showRevokeDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="revoke-verification-title"
            className="bg-background rounded-xl border shadow-xl max-w-md w-full"
          >
            <div className="p-4 border-b">
              <h3 id="revoke-verification-title" className="font-semibold">Revoke Verification</h3>
              <p className="text-sm text-muted-foreground mt-1">
                This will make the batch ineligible for price attribution. Provide a reason for the audit trail.
              </p>
            </div>
            <div className="p-4 space-y-4">
              <textarea
                ref={revokeTextareaRef}
                value={revokeReason}
                aria-label="Reason for revocation"
                onChange={(e) => setRevokeReason(e.target.value)}
                placeholder="Reason for revocation (e.g., invoice discrepancy, duplicate entry, data correction)"
                className="w-full rounded-md border border-border/60 bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground"
                rows={4}
                maxLength={500}
              />
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setShowRevokeDialog(false)} disabled={revoking}>
                  Cancel
                </Button>
                <Button variant="destructive" onClick={handleRevoke} disabled={revoking || !revokeReason.trim()}>
                  {revoking ? "Revoking…" : "Revoke Verification"}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}
// src/services/email/delivery-service.ts
// ProfitLens — Durable per-recipient report delivery via Resend (E04/P01).
//
// Replaces fire-and-forget sendReport: every send inspects the Resend
// {data, error} result, persists one ReportDelivery row per
// report/channel/recipient/content-version, and never marks SENT without a
// provider acceptance per intended recipient. Retries resume FAILED rows
// without regenerating the report or resending recipients already ACCEPTED.
//
// SENT means "accepted by the provider" (HTTP 2xx + message id), never
// "received in the inbox" — inbox receipt is proven separately in G4.

import { createHash } from "node:crypto";
import { Resend } from "resend";
import { prisma } from "@/lib/db";
import {
  assertAutomationAllowed,
  requireModuleWrite,
} from "@/services/modules/module-access-service";
import { ownerReportHtml } from "./templates/ownerReport";
import { chefReportHtml } from "./templates/chefReport";
import type { WeeklyMetricsJSON } from "@/domain/types";

export const DELIVERY_CHANNEL_OWNER = "EMAIL_OWNER";
export const DELIVERY_CHANNEL_CHEF = "EMAIL_CHEF";

export type DeliveryStatus = "ACCEPTED" | "FAILED_TRANSIENT" | "FAILED_PERMANENT";
export type DeliveryChannel = typeof DELIVERY_CHANNEL_OWNER | typeof DELIVERY_CHANNEL_CHEF;

const FROM_EMAIL = process.env.RESEND_FROM_EMAIL ?? "reports@profitlens.app";
const DEFAULT_TIMEOUT_MS = 15_000;
const MAX_ATTEMPTS = 3;

/** Classified send failure. transient=true → safe to retry later. */
export class DeliveryError extends Error {
  readonly transient: boolean;
  readonly code?: string;
  readonly status?: number;
  constructor(message: string, transient: boolean, code?: string, status?: number) {
    super(message);
    this.name = "DeliveryError";
    this.transient = transient;
    this.code = code;
    this.status = status;
  }
}

type ResendSendResult = {
  data?: { id?: string } | null;
  error?: { message?: string; name?: string } | null;
};

/** Injectable transport so tests and PG proofs never touch the real API. */
export type EmailSender = (args: {
  to: string;
  subject: string;
  html: string;
  idempotencyKey: string;
}) => Promise<ResendSendResult>;

function defaultSender(): EmailSender {
  const resend = new Resend(process.env.RESEND_API_KEY!);
  return async ({ to, subject, html, idempotencyKey }) =>
    resend.emails.send(
      { from: FROM_EMAIL, to, subject, html },
      { idempotencyKey },
    ) as Promise<ResendSendResult>;
}

const TRANSIENT_CODES = new Set([
  "rate_limit_exceeded",
  "monthly_quota_exceeded",
  "daily_quota_exceeded",
  "concurrent_idempotent_requests",
  "application_error",
  "internal_server_error",
]);

/**
 * P01: inspect {data, error}. An error — or a missing provider id — is never
 * an accepted delivery. 429/quota/5xx are transient; validation/auth 4xx are
 * permanent. Unknown shapes fail transient (uncertain outcome: the retry must
 * check provider state via the persisted idempotency key, never assume).
 */
export function classifyResendResult(result: ResendSendResult): { providerMessageId: string } {
  const error = result?.error;
  if (error) {
    const code = error.name ?? "unknown";
    const transient = TRANSIENT_CODES.has(code);
    throw new DeliveryError(`Resend rejected send (${code}): ${error.message ?? "no message"}`, transient, code);
  }
  const id = result?.data?.id;
  if (!id) {
    throw new DeliveryError("Resend returned no error but no message id", true, "missing_id");
  }
  return { providerMessageId: id };
}

/** Classify a thrown transport error (network, timeout, SDK throw). */
export function classifyThrownError(error: unknown): DeliveryError {
  if (error instanceof DeliveryError) return error;
  const status = (error as { statusCode?: number; status?: number })?.statusCode
    ?? (error as { status?: number })?.status;
  const message = error instanceof Error ? error.message : String(error);
  if (status === 429) return new DeliveryError(`Rate limited (429): ${message}`, true, "rate_limit_exceeded", 429);
  if (typeof status === "number" && status >= 500) {
    return new DeliveryError(`Provider 5xx (${status}): ${message}`, true, "server_error", status);
  }
  if (typeof status === "number" && status >= 400) {
    return new DeliveryError(`Provider 4xx (${status}): ${message}`, false, "client_error", status);
  }
  if (/timeout|timed out|abort|econn|enotfound|socket|fetch failed/i.test(message)) {
    return new DeliveryError(`Transport failure (uncertain outcome): ${message}`, true, "transport");
  }
  return new DeliveryError(`Send failed: ${message}`, true, "unknown");
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function sendOnce(
  sender: EmailSender,
  args: { to: string; subject: string; html: string; idempotencyKey: string },
  timeoutMs: number,
): Promise<{ providerMessageId: string }> {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    const result = await Promise.race([
      sender(args),
      new Promise<never>((_, reject) => {
        timeout = setTimeout(
          () => reject(new DeliveryError(`Send timed out after ${timeoutMs}ms (uncertain outcome)`, true, "timeout")),
          timeoutMs,
        );
      }),
    ]);
    return classifyResendResult(result);
  } catch (error) {
    throw classifyThrownError(error);
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}

export interface DeliveryAttemptResult {
  channel: DeliveryChannel;
  recipient: string;
  status: DeliveryStatus | "SKIPPED_ACCEPTED" | "NO_RECIPIENTS";
  providerMessageId: string | null;
  attempts: number;
  resent: boolean;
  error: string | null;
}

export interface DeliverReportResult {
  reportId: string;
  allAccepted: boolean;
  results: DeliveryAttemptResult[];
}

function backoffMs(attempts: number): number {
  return Math.min(60_000 * 2 ** Math.max(0, attempts - 1), 3_600_000);
}

function contentHash(reportId: string, channel: string, body: string): string {
  return createHash("sha256").update(`${reportId}:${channel}:${body}`).digest("hex");
}

/**
 * Deliver an already-generated report without regenerating metrics.
 *
 * Mode "automation" (default: pipeline, cron, retry workers) requires
 * canRunAutomation — a paused module blocks automated sending, exactly like
 * any other automation. Mode "manual" (explicit human resend) requires only
 * module write access, preserving the D10 manual operations while paused.
 * Either way the check happens here, just before the external effect — never
 * only at enqueue/generation time. Marks the report SENT only when every
 * intended recipient is ACCEPTED.
 */
export async function deliverReport(params: {
  restaurantId: string;
  reportId: string;
  triggeredBy?: string;
  /** Automation (default) or explicit human resend (D10). */
  mode?: "automation" | "manual";
  /** When false, the chef copy omits suggested actions (narrative.chefFocus flag). */
  includeChefFocus?: boolean;
  sender?: EmailSender;
  sleep?: (ms: number) => Promise<void>;
  timeoutMs?: number;
}): Promise<DeliverReportResult> {
  const {
    restaurantId,
    reportId,
    mode = "automation",
    includeChefFocus = true,
    sender = defaultSender(),
    sleep = defaultSleep,
    timeoutMs = DEFAULT_TIMEOUT_MS,
  } = params;

  const report = await prisma.weeklyReport.findUnique({
    where: { id: reportId },
    select: { id: true, restaurantId: true, status: true, metricsJson: true, narrativeOwner: true, narrativeChef: true },
  });
  if (!report || report.restaurantId !== restaurantId) {
    throw new DeliveryError("Report not found for this restaurant", false, "not_found");
  }

  const restaurant = await prisma.restaurant.findUnique({
    where: { id: restaurantId },
    select: { ownerEmail: true, chefEmail: true },
  });

  // Revalidate before external effects — never rely on the check from
  // generation time or enqueue time (E04/P05). Automated sends need an
  // operationally active module; an explicit human resend needs write access.
  if (mode === "automation") {
    await assertAutomationAllowed(restaurantId, "FINANCIAL_CORE");
  } else {
    await requireModuleWrite(restaurantId, "FINANCIAL_CORE");
  }

  const metrics = report.metricsJson as unknown as WeeklyMetricsJSON;
  const channels: { channel: DeliveryChannel; recipient: string; subject: string; html: string }[] = [];
  if (restaurant?.ownerEmail) {
    channels.push({
      channel: DELIVERY_CHANNEL_OWNER,
      recipient: restaurant.ownerEmail,
      subject: `ProfitLens | Weekly Profit Report | ${metrics.restaurant} | ${metrics.weekStart} – ${metrics.weekEnd}`,
      html: ownerReportHtml(metrics, report.narrativeOwner ?? "", report.id),
    });
  }
  if (restaurant?.chefEmail) {
    const chefMetrics = includeChefFocus ? metrics : { ...metrics, suggestedChefActions: [] };
    channels.push({
      channel: DELIVERY_CHANNEL_CHEF,
      recipient: restaurant.chefEmail,
      subject: `ProfitLens | Kitchen Briefing | ${metrics.weekStart} – ${metrics.weekEnd}`,
      html: chefReportHtml(chefMetrics, report.narrativeChef ?? "", report.id),
    });
  }
  if (channels.length === 0) {
    // P01: a report without recipients is never SENT.
    return { reportId, allAccepted: false, results: [] };
  }

  const results: DeliveryAttemptResult[] = [];
  for (const item of channels) {
    const hash = contentHash(reportId, item.channel, item.html);
    const idempotencyKey = `report:${reportId}:${item.channel}:${hash.slice(0, 16)}`;
    const existing = await prisma.reportDelivery.findUnique({ where: { idempotencyKey } });
    if (existing?.status === "ACCEPTED") {
      results.push({
        channel: item.channel,
        recipient: item.recipient,
        status: "SKIPPED_ACCEPTED",
        providerMessageId: existing.providerMessageId,
        attempts: existing.attempts,
        resent: false,
        error: null,
      });
      continue;
    }

    let cycle = 0;
    const priorAttempts = existing?.attempts ?? 0;
    let outcome: { providerMessageId: string } | null = null;
    let lastError: DeliveryError | null = null;
    // Fresh attempt cycle per worker invocation: a row that already exhausted
    // MAX_ATTEMPTS in a past cycle must stay retryable, never stuck forever.
    while (cycle < MAX_ATTEMPTS) {
      cycle += 1;
      try {
        outcome = await sendOnce(
          sender,
          { to: item.recipient, subject: item.subject, html: item.html, idempotencyKey },
          timeoutMs,
        );
        lastError = null;
        break;
      } catch (error) {
        lastError = error instanceof DeliveryError ? error : classifyThrownError(error);
        if (!lastError.transient) break;
        if (cycle < MAX_ATTEMPTS) await sleep(backoffMs(cycle));
      }
    }
    const attempt = priorAttempts + cycle;

    if (outcome) {
      await prisma.reportDelivery.upsert({
        where: { idempotencyKey },
        update: {
          status: "ACCEPTED",
          providerMessageId: outcome.providerMessageId,
          attempts: attempt,
          lastError: null,
          nextRetryAt: null,
          recipient: item.recipient,
          contentHash: hash,
        },
        create: {
          restaurantId,
          weeklyReportId: reportId,
          channel: item.channel,
          recipient: item.recipient,
          status: "ACCEPTED",
          providerMessageId: outcome.providerMessageId,
          idempotencyKey,
          contentHash: hash,
          attempts: attempt,
        },
      });
      results.push({
        channel: item.channel,
        recipient: item.recipient,
        status: "ACCEPTED",
        providerMessageId: outcome.providerMessageId,
        attempts: attempt,
        resent: true,
        error: null,
      });
    } else {
      const failed = lastError!;
      const status: DeliveryStatus = failed.transient ? "FAILED_TRANSIENT" : "FAILED_PERMANENT";
      await prisma.reportDelivery.upsert({
        where: { idempotencyKey },
        update: {
          status,
          attempts: attempt,
          lastError: failed.message,
          nextRetryAt: failed.transient ? new Date(Date.now() + backoffMs(attempt)) : null,
          recipient: item.recipient,
          contentHash: hash,
        },
        create: {
          restaurantId,
          weeklyReportId: reportId,
          channel: item.channel,
          recipient: item.recipient,
          status,
          idempotencyKey,
          contentHash: hash,
          attempts: attempt,
          lastError: failed.message,
          nextRetryAt: failed.transient ? new Date(Date.now() + backoffMs(attempt)) : null,
        },
      });
      results.push({
        channel: item.channel,
        recipient: item.recipient,
        status,
        providerMessageId: null,
        attempts: attempt,
        resent: true,
        error: failed.message,
      });
    }
  }

  const allAccepted = results.length > 0 && results.every((r) => r.status === "ACCEPTED" || r.status === "SKIPPED_ACCEPTED");
  if (allAccepted && report.status === "GENERATED") {
    await prisma.weeklyReport.update({ where: { id: reportId }, data: { status: "SENT" } });
  }
  return { reportId, allAccepted, results };
}

/**
 * JOB-03: resume delivery for GENERATED reports without regenerating them.
 * Returns per-report outcomes; callers (cron/manual retry) mark nothing else.
 */
export async function retryPendingReportDeliveries(params: {
  restaurantId: string;
  sender?: EmailSender;
  sleep?: (ms: number) => Promise<void>;
  timeoutMs?: number;
}): Promise<DeliverReportResult[]> {
  const generated = await prisma.weeklyReport.findMany({
    where: { restaurantId: params.restaurantId, status: "GENERATED" },
    select: { id: true },
  });
  const outcomes: DeliverReportResult[] = [];
  for (const report of generated) {
    const pending = await prisma.reportDelivery.count({
      where: { weeklyReportId: report.id, status: { not: "ACCEPTED" } },
    });
    const total = await prisma.reportDelivery.count({ where: { weeklyReportId: report.id } });
    // Retry when a previous attempt failed — or when no delivery was ever
    // recorded (crash between generation and delivery left no trace).
    if (pending > 0 || total === 0) {
      outcomes.push(await deliverReport({ ...params, reportId: report.id }));
    }
  }
  return outcomes;
}

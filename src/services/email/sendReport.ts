// src/services/email/sendReport.ts
// ProfitLens — Email Delivery via Resend
// Sprint 4 / Phase 6 implementation.
// Retry 3x with exponential backoff.

import { Resend } from "resend";
import { ownerReportHtml } from "./templates/ownerReport";
import { chefReportHtml } from "./templates/chefReport";
import type { WeeklyMetricsJSON } from "@/domain/types";

function getResend() {
  return new Resend(process.env.RESEND_API_KEY!);
}
const FROM_EMAIL = process.env.RESEND_FROM_EMAIL ?? "reports@profitlens.app";

async function sendWithRetry(
  fn: () => Promise<void>,
  maxAttempts = 3
): Promise<void> {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      await fn();
      return;
    } catch (err) {
      // Don't retry permanent client errors (4xx) — only retry transient/server errors
      const status = (err as { statusCode?: number }).statusCode;
      if (status && status >= 400 && status < 500) throw err;
      if (attempt === maxAttempts) throw err;
      // Exponential backoff: 1s, 2s
      await new Promise((r) => setTimeout(r, 1000 * Math.pow(2, attempt - 1)));
    }
  }
}

export async function sendOwnerReport(
  metrics: WeeklyMetricsJSON,
  narrative: string,
  toEmail: string,
  reportId: string
): Promise<void> {
  const resend = getResend();
  await sendWithRetry(async () => {
    await resend.emails.send({
      from: FROM_EMAIL,
      to: toEmail,
      subject: `ProfitLens | Weekly Profit Report | ${metrics.restaurant} | ${metrics.weekStart} – ${metrics.weekEnd}`,
      html: ownerReportHtml(metrics, narrative, reportId),
    });
  });
}

export async function sendChefReport(
  metrics: WeeklyMetricsJSON,
  narrative: string,
  toEmail: string,
  reportId: string
): Promise<void> {
  const resend = getResend();
  await sendWithRetry(async () => {
    await resend.emails.send({
      from: FROM_EMAIL,
      to: toEmail,
      subject: `ProfitLens | Kitchen Briefing | ${metrics.weekStart} – ${metrics.weekEnd}`,
      html: chefReportHtml(metrics, narrative, reportId),
    });
  });
}

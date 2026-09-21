// src/services/email/sendInvoiceNotification.ts
// Sends an invoice processed notification via Resend.

import { Resend } from "resend";
import {
  invoiceProcessedHtml,
  type InvoiceProcessedEmailProps,
} from "./templates/invoiceProcessed";

function getResend() {
  return new Resend(process.env.RESEND_API_KEY!);
}

const FROM_EMAIL = process.env.RESEND_FROM_EMAIL ?? "invoices@profitlens.app";

export async function sendInvoiceProcessedNotification(
  toEmail: string,
  props: InvoiceProcessedEmailProps,
): Promise<{ success: boolean; id?: string; error?: string }> {
  if (!process.env.RESEND_API_KEY) {
    return { success: false, error: "RESEND_API_KEY not configured" };
  }

  try {
    const resend = getResend();
    const subject =
      props.unmatchedCount > 0
        ? `ProfitLens | Action Required: ${props.unmatchedCount} unmatched item(s) from ${props.supplierName}`
        : `ProfitLens | Invoice processed: ${props.supplierName} (${new Intl.NumberFormat("en-AU", { style: "currency", currency: "AUD" }).format(props.totalCostAud)})`;

    const { data, error } = await resend.emails.send({
      from: FROM_EMAIL,
      to: toEmail,
      subject,
      html: invoiceProcessedHtml(props),
    });

    if (error) {
      return { success: false, error: error.message };
    }

    return { success: true, id: data?.id };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { success: false, error: message };
  }
}

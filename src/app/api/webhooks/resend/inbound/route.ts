// src/app/api/webhooks/resend/inbound/route.ts
// Inbound email webhook endpoint for Resend email.received events.
// Ingests forwarded supplier invoices, extracts data, drafts PurchaseBatch, and alerts the venue owner.

import { NextRequest, NextResponse } from "next/server";
import { Resend } from "resend";
import { createRouteLogger } from "@/lib/logger";
import {
  processInboundInvoiceEmail,
  type InboundEmailWebhookPayload,
} from "@/services/inbound/invoice-inbound-service";

export async function POST(request: NextRequest) {
  const log = createRouteLogger("/api/webhooks/resend/inbound", request);
  log.info("start");

  try {
    const rawBody = await request.text();
    const webhookSecret = process.env.RESEND_WEBHOOK_SECRET;

    // Verify webhook signature when secret is provided
    if (webhookSecret) {
      const svixId = request.headers.get("svix-id");
      const svixTimestamp = request.headers.get("svix-timestamp");
      const svixSignature = request.headers.get("svix-signature");

      if (!svixId || !svixTimestamp || !svixSignature) {
        log.warn("missing-signature-headers");
        return NextResponse.json(
          { error: "Missing required signature headers" },
          { status: 401 },
        );
      }

      try {
        const resend = new Resend(process.env.RESEND_API_KEY || "temp_key");
        resend.webhooks.verify({
          payload: rawBody,
          headers: {
            id: svixId,
            timestamp: svixTimestamp,
            signature: svixSignature,
          },
          webhookSecret,
        });
      } catch (err) {
        log.error("invalid-signature", err);
        return NextResponse.json(
          { error: "Invalid webhook signature" },
          { status: 401 },
        );
      }
    }

    const payload = JSON.parse(rawBody);

    // Resend sends: { type: "email.received", data: { email_id, from, to, subject, attachments, received_for } }
    // We also support direct payload for tests: { from, to, attachments }
    let emailData: InboundEmailWebhookPayload;
    if (payload.type === "email.received" && payload.data) {
      emailData = {
        emailId: payload.data.email_id,
        from: payload.data.from,
        to: payload.data.to,
        subject: payload.data.subject,
        receivedFor: payload.data.received_for,
        attachments: (payload.data.attachments || []).map(
          (att: { id?: string; filename?: string; content_type?: string }) => ({
            id: att.id,
            filename: att.filename || "invoice.pdf",
            contentType: att.content_type || "application/pdf",
          }),
        ),
      };
    } else {
      emailData = {
        emailId: payload.emailId,
        from: payload.from,
        to: payload.to,
        subject: payload.subject,
        receivedFor: payload.receivedFor,
        attachments: payload.attachments,
      };
    }

    if (!emailData.from || !emailData.to) {
      log.warn("malformed-email-payload", { payload });
      return NextResponse.json(
        { error: "Missing required from or to fields" },
        { status: 400 },
      );
    }

    log.info("processing-inbound", {
      from: emailData.from,
      to: emailData.to,
      subject: emailData.subject,
      attachmentCount: emailData.attachments?.length ?? 0,
    });

    const result = await processInboundInvoiceEmail(emailData);

    log.done({
      status: result.status,
      restaurantId: result.restaurantId,
      batchId: result.batchId,
      totalCostAud: result.totalCostAud,
      matchedCount: result.matchedCount,
    });

    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    log.error("failed", error);
    const message = error instanceof Error ? error.message : "Inbound processing error";
    // Return 200 with error details so webhook provider does not retry poison-pill payloads indefinitely
    return NextResponse.json(
      { status: "error", error: message },
      { status: 200 },
    );
  }
}

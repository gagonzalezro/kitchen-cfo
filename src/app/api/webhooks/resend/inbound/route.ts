// src/app/api/webhooks/resend/inbound/route.ts
// Inbound email webhook endpoint for Resend email.received events (E04/P03).
// Fail-closed signature, durable inbox (InboundEvent) with replay dedupe,
// and honest status codes: durable outcomes → 200, transient infra failures
// → 503 so the provider retries. A 200 with {status:'error'} never silently
// drops a transient failure anymore.

import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { Resend } from "resend";
import { z } from "zod";
import { createRouteLogger } from "@/lib/logger";
import { prisma } from "@/lib/db";
import { extractCleanEmail } from "@/services/inbound/invoice-inbound-service";
import {
  processInboundInvoiceEmail,
  type InboundEmailWebhookPayload,
} from "@/services/inbound/invoice-inbound-service";

const AttachmentSchema = z
  .object({
    id: z.string().nullish(),
    filename: z.string().nullish(),
    content_type: z.string().nullish(),
    contentType: z.string().nullish(),
  })
  .passthrough();

const ResendReceivedSchema = z.object({
  type: z.literal("email.received"),
  data: z.object({
    email_id: z.string().nullish(),
    from: z.string().nullish(),
    to: z.union([z.string(), z.array(z.string())]).nullish(),
    subject: z.string().nullish(),
    received_for: z.union([z.string(), z.array(z.string())]).nullish(),
    attachments: z.array(AttachmentSchema).nullish(),
  }),
});

const DirectPayloadSchema = z.object({
  type: z.string().optional(),
  emailId: z.string().nullish(),
  from: z.string().nullish(),
  to: z.union([z.string(), z.array(z.string())]).nullish(),
  subject: z.string().nullish(),
  receivedFor: z.union([z.string(), z.array(z.string())]).nullish(),
  attachments: z.array(AttachmentSchema).nullish(),
});

type StoredSummary = {
  status: string;
  restaurantId?: string;
  batchId?: string;
  message?: string;
};

function eventIdentity(rawBody: string, svixId: string | null, payload: unknown): string {
  if (svixId) return `svix:${svixId}`;
  const data = payload as { data?: { email_id?: unknown }; emailId?: unknown };
  const emailId = data?.data?.email_id ?? data?.emailId;
  if (typeof emailId === "string" && emailId) return `email:${emailId}`;
  return `body:${createHash("sha256").update(rawBody).digest("hex")}`;
}

function recipientInDomain(addresses: (string | null | undefined)[], domain: string): boolean {
  const suffix = `@${domain.toLowerCase()}`;
  return addresses.some((a) => (a ? extractCleanEmail(a).endsWith(suffix) : false));
}

function toEmailData(payload: z.infer<typeof ResendReceivedSchema> | z.infer<typeof DirectPayloadSchema>): {
  emailData: InboundEmailWebhookPayload;
  eventType: string;
} {
  if ("data" in payload && payload.data) {
    const d = payload.data;
    return {
      eventType: "email.received",
      emailData: {
        emailId: d.email_id ?? undefined,
        from: d.from ?? "",
        to: (d.to as string[] | string) ?? "",
        subject: d.subject ?? undefined,
        receivedFor: (d.received_for as string[] | string) ?? undefined,
        attachments: (d.attachments ?? []).map((att) => ({
          id: att.id ?? undefined,
          filename: att.filename ?? "invoice.pdf",
          contentType: att.content_type ?? att.contentType ?? "application/pdf",
        })),
      },
    };
  }
  const p = payload as z.infer<typeof DirectPayloadSchema>;
  return {
    eventType: p.type ?? "direct",
    emailData: {
      emailId: p.emailId ?? undefined,
      from: p.from ?? "",
      to: (p.to as string[] | string) ?? "",
      subject: p.subject ?? undefined,
      receivedFor: (p.receivedFor as string[] | string) ?? undefined,
      attachments: (p.attachments ?? []).map((att) => ({
        id: att.id ?? undefined,
        filename: att.filename ?? "invoice.pdf",
        contentType: att.content_type ?? att.contentType ?? "application/pdf",
      })),
    },
  };
}

export async function POST(request: NextRequest) {
  const log = createRouteLogger("/api/webhooks/resend/inbound", request);
  log.info("start");

  try {
    const rawBody = await request.text();
    const webhookSecret = process.env.RESEND_WEBHOOK_SECRET;

    // P03: fail closed in deployment. An absent secret must never silently
    // accept unsigned payloads where it matters.
    if (!webhookSecret && process.env.NODE_ENV === "production") {
      log.error("webhook secret not configured — failing closed");
      return NextResponse.json({ error: "Webhook not configured" }, { status: 500 });
    }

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

    let parsed: unknown;
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
    }

    // P03: validate shape with Zod. Malformed payloads are permanent (400,
    // no provider retry); only infra failures below return retryable codes.
    const received = ResendReceivedSchema.safeParse(parsed);
    let shape: z.infer<typeof ResendReceivedSchema> | z.infer<typeof DirectPayloadSchema>;
    if (received.success) {
      shape = received.data;
    } else {
      const direct = DirectPayloadSchema.safeParse(parsed);
      if (!direct.success) {
        log.warn("malformed-webhook-payload");
        return NextResponse.json({ error: "Malformed webhook payload" }, { status: 400 });
      }
      shape = direct.data;
    }

    // Non-invoice event types are acknowledged without effects.
    if ("type" in shape && typeof shape.type === "string" && shape.type !== "email.received" && !("data" in shape)) {
      return NextResponse.json({ status: "ignored" }, { status: 200 });
    }

    const { emailData, eventType } = toEmailData(shape);
    const svixId = request.headers.get("svix-id");
    const eventId = eventIdentity(rawBody, svixId, parsed);

    if (!emailData.from || !emailData.to) {
      log.warn("malformed-email-payload");
      return NextResponse.json(
        { error: "Missing required from or to fields" },
        { status: 400 },
      );
    }

    // P03: the recipient must belong to the configured inbound domain and
    // resolve to a real venue — never trust an ID from free text alone.
    const inboundDomain = process.env.INBOUND_EMAIL_DOMAIN;
    const recipients = [
      ...(Array.isArray(emailData.to) ? emailData.to : [emailData.to]),
      ...(emailData.receivedFor
        ? Array.isArray(emailData.receivedFor)
          ? emailData.receivedFor
          : [emailData.receivedFor]
        : []),
    ];
    if (inboundDomain && !recipientInDomain(recipients, inboundDomain)) {
      log.warn("recipient-outside-inbound-domain");
      return NextResponse.json(
        { error: "Recipient not in the configured inbound domain" },
        { status: 400 },
      );
    }

    // P03: durable inbox BEFORE processing. A replayed eventId returns the
    // stored outcome instead of re-importing (no duplicate batches, no
    // duplicate notifications). Concurrent first receipts race on the unique
    // key; the loser reads the winner's row below.
    const prior = await prisma.inboundEvent.findUnique({ where: { eventId } });
    if (prior && (prior.status === "PROCESSED" || prior.status === "IGNORED")) {
      log.info("duplicate-event-replay", { eventId });
      return NextResponse.json({ ...(prior.resultSummary as StoredSummary), deduped: true }, { status: 200 });
    }
    let inbox: { id: string };
    try {
      inbox = await prisma.inboundEvent.upsert({
        where: { eventId },
        update: { status: "RECEIVED", attempts: { increment: 1 }, error: null },
        create: { provider: "resend", eventId, eventType, status: "RECEIVED" },
        select: { id: true },
      });
    } catch {
      const winner = await prisma.inboundEvent.findUnique({ where: { eventId } });
      log.info("concurrent-event-receipt", { eventId });
      return NextResponse.json(
        { ...((winner?.resultSummary as StoredSummary) ?? { status: "processing" }), deduped: true },
        { status: 200 },
      );
    }
    void inbox;

    log.info("processing-inbound", {
      from: emailData.from,
      to: emailData.to,
      subject: emailData.subject,
      attachmentCount: emailData.attachments?.length ?? 0,
    });

    try {
      const result = await processInboundInvoiceEmail(emailData);
      const summary: StoredSummary = {
        status: result.status,
        restaurantId: result.restaurantId,
        batchId: result.batchId,
        message: result.message,
      };
      // Durable business outcomes — including unmatched_restaurant and
      // duplicates — are recorded so replays stay idempotent.
      await prisma.inboundEvent.update({
        where: { eventId },
        data: { status: "PROCESSED", restaurantId: result.restaurantId ?? null, resultSummary: summary },
      });
      log.done({ status: result.status, restaurantId: result.restaurantId, batchId: result.batchId });
      return NextResponse.json(result, { status: 200 });
    } catch (error) {
      // Transient infra failure (DB/OCR/download): durable pending state and
      // a retryable code so the provider redelivers. Never a fake 200.
      const message = error instanceof Error ? error.message : "Inbound processing error";
      log.error("transient-inbound-failure", error);
      await prisma.inboundEvent.update({
        where: { eventId },
        data: { status: "FAILED_TRANSIENT", error: message },
      }).catch(() => undefined);
      return NextResponse.json({ status: "error", error: message, retryable: true }, { status: 503 });
    }
  } catch (error) {
    // Anything unexpected before the inbox is durable (e.g. inbox write
    // itself failed): 503 so the provider retries with a fresh attempt.
    log.error("failed", error);
    const message = error instanceof Error ? error.message : "Inbound processing error";
    return NextResponse.json({ status: "error", error: message, retryable: true }, { status: 503 });
  }
}

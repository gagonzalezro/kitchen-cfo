// src/services/inbound/invoice-inbound-service.ts
// Handles incoming supplier invoice emails, attachments, extraction, and purchase batch creation.

import { createHash } from "node:crypto";
import { Decimal } from "decimal.js";
import { Prisma } from "@prisma/client";
import { Resend } from "resend";
import { prisma } from "@/lib/db";
import { extractRestaurantIdFromInboundEmail } from "@/lib/inbound-address";
import { preparePurchaseUpload } from "@/application/usecases/purchases/prepare-purchase-upload";
import {
  createPurchaseInvoiceScanImages,
  extractPurchaseInvoice,
  resolvePurchaseScanFileKind,
  type ScanProviderConfig,
} from "@/services/llm/purchase-invoice-scan";
import { sendInvoiceProcessedNotification } from "@/services/email/sendInvoiceNotification";

export interface InboundEmailAttachmentInput {
  id?: string;
  filename: string;
  contentType?: string;
  contentDisposition?: string;
  content?: Buffer | ArrayBuffer | string; // Optional direct binary or base64
  downloadUrl?: string;
}

export interface InboundEmailWebhookPayload {
  emailId?: string;
  from: string;
  to: string[] | string;
  subject?: string;
  receivedFor?: string[] | string;
  attachments?: InboundEmailAttachmentInput[];
}

export interface InboundAttachmentResult {
  filename: string;
  status: "success" | "duplicate" | "scan_failed" | "error";
  batchId?: string;
  supplierName?: string;
  totalCostAud?: number;
  matchedCount?: number;
  unmatchedCount?: number;
  message?: string;
  error?: string;
}

export interface InboundProcessingResult {
  status:
    | "success"
    | "duplicate"
    | "unmatched_restaurant"
    | "no_supported_attachments"
    | "scan_failed"
    | "partial"
    | "error";
  restaurantId?: string;
  restaurantName?: string;
  batchId?: string;
  supplierName?: string;
  totalCostAud?: number;
  matchedCount?: number;
  unmatchedCount?: number;
  message?: string;
  error?: string;
  /** Per-attachment breakdown (bulk forward: up to MAX_INBOUND_ATTACHMENTS). */
  results?: InboundAttachmentResult[];
  processedCount?: number;
  successCount?: number;
}

/** Max invoice attachments processed per inbound email (pilot bulk forward). */
export const MAX_INBOUND_ATTACHMENTS = 15;
const INBOUND_CONCURRENCY = 3;

/**
 * Extracts a clean email address from a string like "Name <user@domain.com>"
 */
export function extractCleanEmail(raw: string): string {
  if (!raw) return "";
  const match = raw.match(/<([^>]+)>/);
  if (match?.[1]) {
    return match[1].trim().toLowerCase();
  }
  return raw.trim().toLowerCase();
}

/**
 * Resolves a restaurant from recipient or sender addresses.
 * 1. Checks recipient addresses for token/id: invoices+<restaurantId>@domain
 * 2. Checks sender address against ownerEmail and chefEmail
 */
export async function resolveInboundRestaurant(params: {
  to?: string[] | string;
  receivedFor?: string[] | string;
  from?: string;
}) {
  const recipients: string[] = [];
  if (Array.isArray(params.to)) recipients.push(...params.to);
  else if (typeof params.to === "string") recipients.push(params.to);

  if (Array.isArray(params.receivedFor)) recipients.push(...params.receivedFor);
  else if (typeof params.receivedFor === "string") recipients.push(params.receivedFor);

  // 1. Try extracting restaurant identifier from recipient addresses
  for (const recipient of recipients) {
    const candidate = extractRestaurantIdFromInboundEmail(recipient);
    if (candidate) {
      const restaurant = await prisma.restaurant.findFirst({
        where: {
          OR: [
            { id: candidate },
            { name: { equals: candidate, mode: "insensitive" } },
            { name: { equals: candidate.replace(/[-_]/g, " "), mode: "insensitive" } },
          ],
        },
        select: {
          id: true,
          name: true,
          ownerEmail: true,
          chefEmail: true,
          parentId: true,
          scanProvider: true,
          ollamaVisionModel: true,
          ollamaBaseUrl: true,
        },
      });
      if (restaurant) return restaurant;
    }
  }

  // 2. Try sender fallback if forwarded by a registered owner or chef
  if (params.from) {
    const senderEmail = extractCleanEmail(params.from);
    if (senderEmail) {
      const restaurant = await prisma.restaurant.findFirst({
        where: {
          OR: [
            { ownerEmail: { equals: senderEmail, mode: "insensitive" } },
            { chefEmail: { equals: senderEmail, mode: "insensitive" } },
          ],
        },
        select: {
          id: true,
          name: true,
          ownerEmail: true,
          chefEmail: true,
          parentId: true,
          scanProvider: true,
          ollamaVisionModel: true,
          ollamaBaseUrl: true,
        },
      });
      if (restaurant) return restaurant;
    }
  }

  return null;
}

/**
 * Downloads or decodes attachment content to Buffer.
 */
async function resolveAttachmentBuffer(
  attachment: InboundEmailAttachmentInput,
  emailId?: string,
): Promise<Buffer | null> {
  // If buffer is already provided in payload (e.g. testing or multipart upload)
  if (attachment.content) {
    if (Buffer.isBuffer(attachment.content)) {
      return attachment.content;
    }
    if (attachment.content instanceof ArrayBuffer) {
      return Buffer.from(attachment.content);
    }
    if (typeof attachment.content === "string") {
      return Buffer.from(attachment.content, "base64");
    }
  }

  // If download URL is provided directly
  if (attachment.downloadUrl) {
    const res = await fetch(attachment.downloadUrl);
    if (!res.ok) {
      throw new Error(`Failed to download attachment from URL: ${res.statusText}`);
    }
    const arrayBuf = await res.arrayBuffer();
    return Buffer.from(arrayBuf);
  }

  // If emailId and attachment id are present, fetch from Resend Receiving API
  if (emailId && attachment.id && process.env.RESEND_API_KEY) {
    const resend = new Resend(process.env.RESEND_API_KEY);
    const result = await resend.emails.receiving.attachments.get({
      emailId,
      id: attachment.id,
    });

    const downloadUrl = (result as unknown as { data?: { download_url?: string } })?.data
      ?.download_url;
    if (!downloadUrl) {
      throw new Error(`Could not obtain download URL for attachment ${attachment.id}`);
    }

    const res = await fetch(downloadUrl);
    if (!res.ok) {
      throw new Error(`Failed to download attachment from Resend: ${res.statusText}`);
    }
    const arrayBuf = await res.arrayBuffer();
    return Buffer.from(arrayBuf);
  }

  return null;
}

/**
 * Processes a single inbound attachment: dedup → AI scan → match → persist → notify.
 */
async function processSingleInboundAttachment(params: {
  restaurant: {
    id: string;
    name: string;
    ownerEmail: string | null;
    parentId: string | null;
    scanProvider: string | null;
    ollamaVisionModel: string | null;
    ollamaBaseUrl: string | null;
  };
  attachment: InboundEmailAttachmentInput;
  emailId?: string;
  from?: string;
}): Promise<InboundAttachmentResult> {
  const { restaurant, attachment, emailId, from } = params;
  const filename = attachment.filename || "invoice.pdf";

  const fileBuffer = await resolveAttachmentBuffer(attachment, emailId);

  if (!fileBuffer || fileBuffer.length === 0) {
    return {
      filename,
      status: "error",
      message: `Could not retrieve file content for attachment: ${filename}`,
    };
  }

  // Deduplication check via SHA-256 hash
  const fileHash = createHash("sha256").update(fileBuffer).digest("hex");
  const existingBatch = await prisma.purchaseBatch.findUnique({
    where: {
      restaurantId_fileHash: {
        restaurantId: restaurant.id,
        fileHash,
      },
    },
    select: { id: true, importedAt: true },
  });

  if (existingBatch) {
    return {
      filename,
      status: "duplicate",
      batchId: existingBatch.id,
      message: `Invoice already uploaded on ${existingBatch.importedAt.toISOString().slice(0, 10)}.`,
    };
  }

  const scanConfig: ScanProviderConfig = {
    provider: restaurant.scanProvider,
    ollamaVisionModel: restaurant.ollamaVisionModel,
    ollamaBaseUrl: restaurant.ollamaBaseUrl,
  };

  const images = await createPurchaseInvoiceScanImages({
    fileName: filename,
    fileType: attachment.contentType || "application/pdf",
    buffer: fileBuffer,
  });

  const scanResult = await extractPurchaseInvoice({
    images,
    config: scanConfig,
  });

  const brandId = restaurant.parentId ?? restaurant.id;
  const prepared = await preparePurchaseUpload({
    restaurantId: restaurant.id,
    brandId,
    rawPayload: scanResult.extracted,
  });

  if (prepared.matchedLines.length === 0) {
    return {
      filename,
      status: "scan_failed",
      message:
        "No purchase lines could be matched to ingredients. Items will require manual review.",
      unmatchedCount: prepared.unmatchedItems.length,
    };
  }

  const supplierId =
    prepared.supplier.id ??
    (
      await prisma.supplier.create({
        data: { restaurantId: brandId, name: prepared.vendorName },
        select: { id: true },
      })
    ).id;

  let purchaseBatch: { id: string };
  try {
    purchaseBatch = await prisma.$transaction(async (tx) => {
      const batch = await tx.purchaseBatch.create({
        data: {
          restaurantId: restaurant.id,
          supplierId,
          invoiceDate: new Date(prepared.invoiceDate),
          invoiceRef: prepared.invoiceRef,
          fileHash,
          unmatchedLines:
            prepared.unmatchedItems.length > 0
              ? (prepared.unmatchedItems as unknown as Prisma.InputJsonValue)
              : undefined,
          lines: {
            create: prepared.matchedLines.map((line) => ({
              ingredientId: line.ingredientId,
              quantityAP: line.quantityAP,
              unit: line.unit,
              totalCost: line.totalCost,
              invoiceUnit: line.invoiceUnit,
              invoiceUnitCost: line.invoiceUnitCost,
              baseQuantity: line.baseQuantity,
              baseUnitCost: line.baseUnitCost,
            })),
          },
        },
      });

      const priceUpdates = new Map<string, Decimal>();
      for (const line of prepared.matchedLines) {
        priceUpdates.set(line.ingredientId, line.baseUnitCost);
      }

      for (const [ingredientId, baseUnitCost] of priceUpdates) {
        await tx.ingredient.update({
          where: { id: ingredientId },
          data: { currentPriceAP: baseUnitCost, priceUpdatedAt: new Date() },
        });
      }

      return batch;
    });
  } catch (error) {
    // Concurrent duplicate receipt: two events with different eventIds but the
    // same file content both pass the findUnique pre-check. The unique
    // (restaurantId, fileHash) constraint makes the loser fail with P2002 —
    // report it as a duplicate, never as two batches or two notifications.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const winner = await prisma.purchaseBatch.findUnique({
        where: { restaurantId_fileHash: { restaurantId: restaurant.id, fileHash } },
        select: { id: true, importedAt: true },
      });
      if (winner) {
        return {
          filename,
          status: "duplicate" as const,
          batchId: winner.id,
          message: `Invoice already uploaded on ${winner.importedAt.toISOString().slice(0, 10)}. (concurrent duplicate)`,
        };
      }
    }
    throw error;
  }

  const totalCostAud = prepared.matchedLines
    .reduce((sum, line) => sum.plus(line.totalCost), new Decimal(0))
    .toDecimalPlaces(2)
    .toNumber();

  const notifyEmail = restaurant.ownerEmail || (from ? extractCleanEmail(from) : "");
  if (notifyEmail) {
    // Notification is secondary: a transport failure must never convert an
    // already-persisted batch into an error (the webhook would 503 and a
    // replay would then report duplicate while the notification stays lost).
    // The per-batch idempotency key keeps provider retries from
    // double-delivering the same notification.
    try {
      await sendInvoiceProcessedNotification(
        notifyEmail,
        {
          restaurantName: restaurant.name,
          supplierName: prepared.vendorName,
          invoiceDate: prepared.invoiceDate,
          invoiceRef: prepared.invoiceRef,
          batchId: purchaseBatch.id,
          totalCostAud,
          matchedCount: prepared.matchedLines.length,
          unmatchedCount: prepared.unmatchedItems.length,
          unmatchedItems: prepared.unmatchedItems.map((u) => ({
            name: u.name,
            reason: u.reason,
          })),
        },
        { idempotencyKey: `inbound-invoice:${purchaseBatch.id}` },
      );
    } catch {
      // Batch stays a success; notification miss is visible in provider logs.
    }
  }

  return {
    filename,
    status: "success",
    batchId: purchaseBatch.id,
    supplierName: prepared.vendorName,
    totalCostAud,
    matchedCount: prepared.matchedLines.length,
    unmatchedCount: prepared.unmatchedItems.length,
  };
}

/**
 * Processes an incoming email and its attachments, drafting purchase batches.
 * Bulk forward: processes up to MAX_INBOUND_ATTACHMENTS supported attachments
 * in parallel (bounded concurrency) instead of only the first one.
 */
export async function processInboundInvoiceEmail(
  payload: InboundEmailWebhookPayload,
): Promise<InboundProcessingResult> {
  // 1. Resolve restaurant
  const restaurant = await resolveInboundRestaurant({
    to: payload.to,
    receivedFor: payload.receivedFor,
    from: payload.from,
  });

  if (!restaurant) {
    return {
      status: "unmatched_restaurant",
      message: `Could not match recipient or sender to an active restaurant: ${payload.from}`,
    };
  }

  // 2. Filter supported attachments (bulk: up to MAX_INBOUND_ATTACHMENTS)
  const attachments = payload.attachments ?? [];
  const supportedAttachments = attachments
    .filter((att) => {
      const kind = resolvePurchaseScanFileKind(att.filename, att.contentType || "");
      return kind !== null;
    })
    .slice(0, MAX_INBOUND_ATTACHMENTS);

  if (supportedAttachments.length === 0) {
    return {
      status: "no_supported_attachments",
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      message: "No supported invoice attachment (PDF or image) found in email.",
    };
  }

  // 3. Process each attachment with bounded concurrency.
  // Each file is independent (own fileHash dedup, own batch, own notification).
  const results: InboundAttachmentResult[] = new Array(supportedAttachments.length);
  let next = 0;
  const workers = Array.from(
    { length: Math.min(INBOUND_CONCURRENCY, supportedAttachments.length) },
    async () => {
      while (next < supportedAttachments.length) {
        const current = next++;
        const attachment = supportedAttachments[current];
        try {
          results[current] = await processSingleInboundAttachment({
            restaurant,
            attachment,
            emailId: payload.emailId,
            from: payload.from,
          });
        } catch (error) {
          results[current] = {
            filename: attachment.filename || `attachment-${current + 1}`,
            status: "error",
            error: error instanceof Error ? error.message : "Processing failed",
          };
        }
      }
    },
  );
  await Promise.all(workers);

  const successes = results.filter((r) => r.status === "success");
  const duplicates = results.filter((r) => r.status === "duplicate");
  const firstSuccess = successes[0];
  const totalCostAud = successes.reduce((sum, r) => sum + (r.totalCostAud ?? 0), 0);
  const matchedCount = successes.reduce((sum, r) => sum + (r.matchedCount ?? 0), 0);

  if (successes.length === supportedAttachments.length) {
    return {
      status: "success",
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      batchId: firstSuccess?.batchId,
      supplierName: firstSuccess?.supplierName,
      totalCostAud: Math.round(totalCostAud * 100) / 100,
      matchedCount,
      unmatchedCount: successes.reduce((sum, r) => sum + (r.unmatchedCount ?? 0), 0),
      message:
        successes.length === 1
          ? "Purchase batch created successfully via inbound email."
          : `${successes.length} purchase batches created successfully via inbound email.`,
      results,
      processedCount: results.length,
      successCount: successes.length,
    };
  }

  if (successes.length > 0) {
    return {
      status: "partial",
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      batchId: firstSuccess?.batchId,
      supplierName: firstSuccess?.supplierName,
      totalCostAud: Math.round(totalCostAud * 100) / 100,
      matchedCount,
      message: `${successes.length}/${results.length} invoices imported. ${duplicates.length} duplicate(s), ${results.length - successes.length - duplicates.length} failed.`,
      results,
      processedCount: results.length,
      successCount: successes.length,
    };
  }

  if (duplicates.length === results.length) {
    return {
      status: "duplicate",
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      batchId: duplicates[0]?.batchId,
      message: "All invoices were already uploaded.",
      results,
      processedCount: results.length,
      successCount: 0,
    };
  }

  return {
    status: "scan_failed",
    restaurantId: restaurant.id,
    restaurantName: restaurant.name,
    message: "No purchase lines could be matched to ingredients for any attachment.",
    results,
    processedCount: results.length,
    successCount: 0,
  };
}

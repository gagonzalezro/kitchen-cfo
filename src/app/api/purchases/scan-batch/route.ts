// src/app/api/purchases/scan-batch/route.ts
// POST /api/purchases/scan-batch — Bulk invoice images/PDFs → structured JSON via AI scan provider
// Accepts up to MAX_BATCH_FILES files in one request, parses them in parallel
// (bounded concurrency), returns per-file results for a single review panel.
// Does NOT auto-import — the user must confirm via POST /api/purchases/upload.

import { NextRequest, NextResponse } from "next/server";
import { requireTenantRestaurantId, handleTenantError } from "@/lib/tenant";
import { createRouteLogger } from "@/lib/logger";
import { prisma } from "@/lib/db";
import { isRestaurantFlagEnabled } from "@/services/feature-flags/feature-flag-service";
import {
  createPurchaseInvoiceScanImages,
  extractPurchaseInvoice,
  resolvePurchaseScanFileKind,
} from "@/services/llm/purchase-invoice-scan";
import { MAX_UPLOAD_BYTES } from "@/lib/sanitize";

const MAX_BATCH_FILES = 15;
const BATCH_CONCURRENCY = 4;

// Separate rate limiter for batch scans: max 5 batches per minute per restaurant.
// Single-file /api/purchases/scan keeps its own 5/min bucket so bulk pilots aren't blocked.
const batchScanCounts = new Map<string, { count: number; resetAt: number }>();
const BATCH_RATE_LIMIT = 5;
const BATCH_WINDOW_MS = 60_000;

function checkBatchRateLimit(restaurantId: string): boolean {
  const now = Date.now();
  const entry = batchScanCounts.get(restaurantId);
  if (!entry || now > entry.resetAt) {
    batchScanCounts.set(restaurantId, { count: 1, resetAt: now + BATCH_WINDOW_MS });
    return true;
  }
  if (entry.count >= BATCH_RATE_LIMIT) return false;
  entry.count++;
  return true;
}

export type ScanBatchFileResult =
  | {
      fileName: string;
      status: "ok";
      extracted: unknown;
      provider: string;
      fileKind: string;
      pageCount: number;
      usage?: { inputTokens?: number | null; outputTokens?: number | null } | null;
    }
  | {
      fileName: string;
      status: "error";
      error: string;
    };

async function runWithConcurrency<T>(
  items: T[],
  limit: number,
  fn: (item: T, index: number) => Promise<void>,
): Promise<void> {
  let next = 0;
  const workers = Array.from(
    { length: Math.min(limit, items.length) },
    async () => {
      while (next < items.length) {
        const current = next++;
        await fn(items[current], current);
      }
    },
  );
  await Promise.all(workers);
}

export async function POST(request: NextRequest) {
  const log = createRouteLogger("/api/purchases/scan-batch", request);
  try {
    log.info("start", {
      contentType: request.headers.get("content-type"),
      contentLength: request.headers.get("content-length"),
    });
    const { restaurantId } = await requireTenantRestaurantId();

    if (!(await isRestaurantFlagEnabled(restaurantId, "ai.purchaseScan"))) {
      log.warn("feature-disabled", { flagId: "ai.purchaseScan" });
      return NextResponse.json(
        { error: "Purchase invoice scan is disabled in Settings." },
        { status: 403 },
      );
    }

    if (!checkBatchRateLimit(restaurantId)) {
      log.warn("rate-limited", { restaurantId });
      return NextResponse.json(
        { error: "Too many batch scan requests. Please wait a minute before trying again." },
        { status: 429 },
      );
    }

    const contentType = request.headers.get("content-type") ?? "";
    if (!contentType.includes("multipart/form-data")) {
      return NextResponse.json(
        { error: "Expected multipart/form-data with invoice files in 'files' field" },
        { status: 400 },
      );
    }

    const formData = await request.formData();
    // Accept `files` (bulk) and legacy single `file` field.
    const files = [
      ...formData.getAll("files"),
      ...formData.getAll("file"),
    ].filter((v): v is File => v instanceof File && typeof (v as File).name === "string");

    if (files.length === 0) {
      return NextResponse.json(
        { error: "No files uploaded. Send up to 15 invoice PDFs or images in 'files'." },
        { status: 400 },
      );
    }

    if (files.length > MAX_BATCH_FILES) {
      return NextResponse.json(
        { error: `Too many files. Maximum ${MAX_BATCH_FILES} per batch.` },
        { status: 400 },
      );
    }

    const restaurant = await prisma.restaurant.findUniqueOrThrow({
      where: { id: restaurantId },
      select: { scanProvider: true, ollamaVisionModel: true, ollamaBaseUrl: true },
    });
    const scanConfig = {
      provider: restaurant.scanProvider,
      ollamaVisionModel: restaurant.ollamaVisionModel,
      ollamaBaseUrl: restaurant.ollamaBaseUrl,
    };

    const results: ScanBatchFileResult[] = new Array(files.length);

    await runWithConcurrency(files, BATCH_CONCURRENCY, async (file, index) => {
      const fileName = file.name || `file-${index + 1}`;
      try {
        const fileKind = resolvePurchaseScanFileKind(file.name, file.type);
        if (!fileKind) {
          results[index] = {
            fileName,
            status: "error",
            error: `Unsupported file type: ${file.type || file.name}. Use PDF, JPEG, PNG, WebP, or GIF.`,
          };
          return;
        }
        if (file.size > MAX_UPLOAD_BYTES) {
          results[index] = {
            fileName,
            status: "error",
            error: "File too large. Maximum 10MB per file.",
          };
          return;
        }
        if (file.size === 0) {
          results[index] = { fileName, status: "error", error: "Empty file." };
          return;
        }

        const arrayBuffer = await file.arrayBuffer();
        const images = await createPurchaseInvoiceScanImages({
          fileName: file.name,
          fileType: file.type,
          buffer: Buffer.from(arrayBuffer),
        });
        const result = await extractPurchaseInvoice({ images, config: scanConfig });

        results[index] = {
          fileName,
          status: "ok",
          extracted: result.extracted,
          provider: result.provider,
          fileKind,
          pageCount: images.length,
          usage: result.usage ?? null,
        };
      } catch (error) {
        results[index] = {
          fileName,
          status: "error",
          error: error instanceof Error ? error.message : "Scan failed",
        };
      }
    });

    const ok = results.filter((r) => r.status === "ok").length;
    const failed = results.length - ok;

    log.done({ fileCount: files.length, ok, failed });

    return NextResponse.json({
      results,
      summary: { total: files.length, ok, failed },
      message:
        ok > 0
          ? `Scanned ${ok}/${files.length} invoices. Review below, then confirm import.`
          : "No invoices could be scanned. Try clearer images or PDFs.",
    });
  } catch (error) {
    log.error("failed", error);
    if (error instanceof Error && error.name !== "TenantError") {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return handleTenantError(error);
  }
}

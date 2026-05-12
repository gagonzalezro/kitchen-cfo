// src/app/api/purchases/scan/route.ts
// POST /api/purchases/scan — Invoice image or PDF → structured JSON via AI scan provider
// Returns extracted data for user review before import.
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

// Simple in-memory rate limiter: max 5 scans per minute per restaurant
const scanCounts = new Map<string, { count: number; resetAt: number }>();
const SCAN_RATE_LIMIT = 5;
const SCAN_WINDOW_MS = 60_000;

function checkScanRateLimit(restaurantId: string): boolean {
  const now = Date.now();
  const entry = scanCounts.get(restaurantId);
  if (!entry || now > entry.resetAt) {
    scanCounts.set(restaurantId, { count: 1, resetAt: now + SCAN_WINDOW_MS });
    return true;
  }
  if (entry.count >= SCAN_RATE_LIMIT) return false;
  entry.count++;
  return true;
}

export async function POST(request: NextRequest) {
  const log = createRouteLogger("/api/purchases/scan", request);
  try {
    log.info("start", {
      method: request.method,
      contentType: request.headers.get("content-type"),
      contentLength: request.headers.get("content-length"),
      host: request.headers.get("host"),
      forwardedHost: request.headers.get("x-forwarded-host"),
      forwardedProto: request.headers.get("x-forwarded-proto"),
      forwardedFor: request.headers.get("x-forwarded-for"),
      realIp: request.headers.get("x-real-ip"),
      userAgent: request.headers.get("user-agent"),
      referer: request.headers.get("referer"),
      origin: request.headers.get("origin"),
    });
    const { restaurantId } = await requireTenantRestaurantId();

    if (!(await isRestaurantFlagEnabled(restaurantId, "ai.purchaseScan"))) {
      log.warn("feature-disabled", { flagId: "ai.purchaseScan" });
      return NextResponse.json(
        { error: "Purchase invoice scan is disabled in Settings." },
        { status: 403 }
      );
    }

    // Rate limit: max 5 scans/minute per restaurant
    if (!checkScanRateLimit(restaurantId)) {
      log.warn("rate-limited", { restaurantId });
      return NextResponse.json(
        { error: "Too many scan requests. Please wait a minute before trying again." },
        { status: 429 }
      );
    }

    const contentType = request.headers.get("content-type") ?? "";
    if (!contentType.includes("multipart/form-data")) {
      return NextResponse.json(
        { error: "Expected multipart/form-data with an invoice file" },
        { status: 400 }
      );
    }

    const formData = await request.formData();
    const file = formData.get("file") as File | null;

    if (!file) {
      log.warn("missing-file", { restaurantId });
      return NextResponse.json(
        { error: "No file uploaded. Send a 'file' field with the invoice PDF or image." },
        { status: 400 }
      );
    }

    const fileKind = resolvePurchaseScanFileKind(file.name, file.type);
    if (!fileKind) {
      log.warn("unsupported-file-type", {
        restaurantId,
        fileName: file.name,
        fileType: file.type,
        fileSize: file.size,
      });
      return NextResponse.json(
        { error: `Unsupported file type: ${file.type || file.name}. Use PDF, JPEG, PNG, WebP, or GIF.` },
        { status: 400 }
      );
    }

    // Max 10MB
    if (file.size > 10 * 1024 * 1024) {
      log.warn("file-too-large", {
        restaurantId,
        fileName: file.name,
        fileType: file.type,
        fileSize: file.size,
      });
      return NextResponse.json(
        { error: "File too large. Maximum 10MB." },
        { status: 400 }
      );
    }

    log.info("file-accepted", {
      restaurantId,
      fileName: file.name,
      fileType: file.type,
      fileSize: file.size,
      fileKind,
    });

    // Load restaurant scan config from DB (overrides env var defaults)
    const restaurant = await prisma.restaurant.findUniqueOrThrow({
      where: { id: restaurantId },
      select: { scanProvider: true, ollamaVisionModel: true, ollamaBaseUrl: true },
    });
    const scanConfig = {
      provider: restaurant.scanProvider,
      ollamaVisionModel: restaurant.ollamaVisionModel,
      ollamaBaseUrl: restaurant.ollamaBaseUrl,
    };

    const arrayBuffer = await file.arrayBuffer();
    const images = await createPurchaseInvoiceScanImages({
      fileName: file.name,
      fileType: file.type,
      buffer: Buffer.from(arrayBuffer),
    });

    const result = await extractPurchaseInvoice({ images, config: scanConfig });

    // Return for user review — NOT auto-imported
    log.done({
      provider: result.provider,
      fileKind,
      pageCount: images.length,
      inputTokens: result.usage?.inputTokens ?? null,
      outputTokens: result.usage?.outputTokens ?? null,
    });

    return NextResponse.json({
      extracted: result.extracted,
      provider: result.provider,
      fileKind,
      pageCount: images.length,
      message: "Review the extracted data. If correct, submit it to POST /api/purchases/upload as JSON.",
      usage: result.usage,
    });
  } catch (error) {
    log.error("failed", error);
    if (error instanceof Error && error.name !== "TenantError") {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return handleTenantError(error);
  }
}

// src/app/api/purchases/scan/route.ts
// POST /api/purchases/scan — Invoice photo → structured JSON via Claude Vision
// Returns extracted data for user review before import.
// Does NOT auto-import — the user must confirm via POST /api/purchases/upload.

import { NextRequest, NextResponse } from "next/server";
import { requireTenantRestaurantId, handleTenantError } from "@/lib/tenant";
import { createRouteLogger } from "@/lib/logger";
import Anthropic from "@anthropic-ai/sdk";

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

const EXTRACTION_PROMPT = `Extract structured purchase invoice data from this image.

Return ONLY valid JSON matching this exact schema — no explanation, no markdown fences:

{
  "Doc": {
    "VendorName": "supplier name",
    "Number": "invoice number or null",
    "Date": "DD/MM/YYYY"
  },
  "Items": [
    {
      "Name": "item name exactly as printed",
      "Quantity": 1.0,
      "ReceiveQuantity": 1.0,
      "Price": 10.00,
      "Total": 10.00,
      "ItemMeasureTypeName": "Kg",
      "ConversionRatioByReceiveType": null,
      "ReceiveTypeSelectedID": null
    }
  ]
}

Rules:
- Do NOT hallucinate or invent items not visible in the image.
- If a value is unclear, use your best reading. Do NOT skip the line.
- ItemMeasureTypeName should be: "Kg", "L", "gr", "ml", or "Each"
- Price is per-unit price. Total is line total (Quantity × Price).
- Date must be DD/MM/YYYY format.
- If the invoice number is not visible, set Number to null.
- ConversionRatioByReceiveType and ReceiveTypeSelectedID: set both to null (manual review will fix).`;

export async function POST(request: NextRequest) {
  const log = createRouteLogger("/api/purchases/scan", request);
  try {
    log.info("start");
    const { restaurantId } = await requireTenantRestaurantId();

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
        { error: "Expected multipart/form-data with an image file" },
        { status: 400 }
      );
    }

    const formData = await request.formData();
    const file = formData.get("file") as File | null;

    if (!file) {
      return NextResponse.json(
        { error: "No file uploaded. Send a 'file' field with the invoice image." },
        { status: 400 }
      );
    }

    // Validate file type
    const allowedTypes = ["image/jpeg", "image/png", "image/webp", "image/gif"];
    if (!allowedTypes.includes(file.type)) {
      return NextResponse.json(
        { error: `Unsupported file type: ${file.type}. Use JPEG, PNG, WebP, or GIF.` },
        { status: 400 }
      );
    }

    // Max 10MB
    if (file.size > 10 * 1024 * 1024) {
      return NextResponse.json(
        { error: "File too large. Maximum 10MB." },
        { status: 400 }
      );
    }

    // Convert to base64
    const arrayBuffer = await file.arrayBuffer();
    const base64 = Buffer.from(arrayBuffer).toString("base64");

    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: "ANTHROPIC_API_KEY not configured. Cannot process invoice images." },
        { status: 503 }
      );
    }

    const anthropic = new Anthropic({ apiKey });

    const response = await anthropic.messages.create({
      model: "claude-sonnet-4-5-20250929",
      max_tokens: 2000,
      messages: [
        {
          role: "user",
          content: [
            {
              type: "image",
              source: {
                type: "base64",
                media_type: file.type as "image/jpeg" | "image/png" | "image/webp" | "image/gif",
                data: base64,
              },
            },
            {
              type: "text",
              text: EXTRACTION_PROMPT,
            },
          ],
        },
      ],
    });

    // Extract text from response
    const textBlock = response.content.find((b) => b.type === "text");
    if (!textBlock || textBlock.type !== "text") {
      return NextResponse.json(
        { error: "Claude returned no text. Try a clearer image." },
        { status: 422 }
      );
    }

    // Parse JSON from Claude's response (strip markdown fences if present)
    let rawJson = textBlock.text.trim();
    if (rawJson.startsWith("```")) {
      rawJson = rawJson.replace(/^```(?:json)?\n?/, "").replace(/\n?```$/, "");
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(rawJson);
    } catch {
      return NextResponse.json(
        {
          error: "Could not parse Claude's response as JSON. Try a clearer image.",
          raw: rawJson,
        },
        { status: 422 }
      );
    }

    // Return for user review — NOT auto-imported
    log.done({ inputTokens: response.usage.input_tokens, outputTokens: response.usage.output_tokens });

    return NextResponse.json({
      extracted: parsed,
      message: "Review the extracted data. If correct, submit it to POST /api/purchases/upload as JSON.",
      usage: {
        inputTokens: response.usage.input_tokens,
        outputTokens: response.usage.output_tokens,
      },
    });
  } catch (error) {
    log.error("failed", error);
    try {
      return handleTenantError(error);
    } catch {
      return NextResponse.json(
        { error: "Internal server error during invoice scanning" },
        { status: 500 }
      );
    }
  }
}

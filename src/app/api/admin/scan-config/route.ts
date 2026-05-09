// src/app/api/admin/scan-config/route.ts
// GET  /api/admin/scan-config — returns AI scan provider config + Ollama availability
// PUT  /api/admin/scan-config — updates scan provider settings

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/route-guards";
import { handleTenantError } from "@/lib/tenant";
import { createRouteLogger } from "@/lib/logger";
import {
  getLocalModelAvailability,
  getOllamaVisionModel,
} from "@/services/llm/local-model";
import { resolvePurchaseScanProvider } from "@/services/llm/purchase-invoice-scan";

const UpdateSchema = z.object({
  scanProvider: z.enum(["anthropic", "ollama"]).nullable(),
  ollamaVisionModel: z.string().max(100).nullable(),
  ollamaBaseUrl: z.string().url().max(200).nullable().or(z.literal("").transform(() => null)),
});

export async function GET(request: NextRequest) {
  const log = createRouteLogger("/api/admin/scan-config", request);
  try {
    const { restaurantId } = await requirePermission("settings:write");

    const restaurant = await prisma.restaurant.findUniqueOrThrow({
      where: { id: restaurantId },
      select: { scanProvider: true, ollamaVisionModel: true, ollamaBaseUrl: true },
    });

    const config = {
      provider: restaurant.scanProvider,
      ollamaVisionModel: restaurant.ollamaVisionModel,
      ollamaBaseUrl: restaurant.ollamaBaseUrl,
    };

    const resolvedProvider = resolvePurchaseScanProvider(config);

    // Check Ollama availability (uses cached result — fast)
    const ollamaStatus = await getLocalModelAvailability();

    log.done({ resolvedProvider });
    return NextResponse.json({
      scanProvider: restaurant.scanProvider,
      ollamaVisionModel: restaurant.ollamaVisionModel,
      ollamaBaseUrl: restaurant.ollamaBaseUrl,
      resolvedProvider,
      hasAnthropicKey: Boolean(process.env.ANTHROPIC_API_KEY?.trim()),
      envOllamaVisionModel: getOllamaVisionModel(),
      ollama: {
        available: ollamaStatus.available,
        baseUrl: ollamaStatus.baseUrl,
        error: ollamaStatus.error,
      },
    });
  } catch (error) {
    log.error("failed", error);
    return handleTenantError(error);
  }
}

export async function PUT(request: NextRequest) {
  const log = createRouteLogger("/api/admin/scan-config", request);
  try {
    const { restaurantId } = await requirePermission("settings:write");

    const body = await request.json();
    const parsed = UpdateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { scanProvider, ollamaVisionModel, ollamaBaseUrl } = parsed.data;

    await prisma.restaurant.update({
      where: { id: restaurantId },
      data: { scanProvider, ollamaVisionModel, ollamaBaseUrl },
    });

    const resolvedProvider = resolvePurchaseScanProvider({
      provider: scanProvider,
      ollamaVisionModel,
      ollamaBaseUrl,
    });

    log.done({ resolvedProvider });
    return NextResponse.json({ scanProvider, ollamaVisionModel, ollamaBaseUrl, resolvedProvider });
  } catch (error) {
    log.error("failed", error);
    return handleTenantError(error);
  }
}

// src/app/api/import/validate/route.ts
// POST /api/import/validate — parse and preview bulk imports without DB writes.

import { NextRequest, NextResponse } from "next/server";
import { handleApiRouteError } from "@/lib/api-route-error";
import { createRouteLogger } from "@/lib/logger";
import { type ImportType } from "@/lib/parse-file";
import { MAX_UPLOAD_BYTES } from "@/lib/sanitize";
import { requireTenantRestaurantId } from "@/lib/tenant";
import { previewImport } from "@/services/imports/preview-import";

const VALID_TYPES = new Set<ImportType>([
  "inventory",
  "menuitems",
  "subrecipes",
  "suppliers",
  "mmitem",
  "menuprofit",
]);

export async function POST(request: NextRequest) {
  const log = createRouteLogger("/api/import/validate", request);
  log.info("start");

  try {
    const { brandId } = await requireTenantRestaurantId();
    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    const pastedText = formData.get("text") as string | null;
    const type = formData.get("type") as string | null;

    if (!file && !pastedText) {
      return NextResponse.json(
        { error: "No file or text provided" },
        { status: 400 },
      );
    }

    if (file && file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json(
        { error: "File too large (max 10 MB)" },
        { status: 413 },
      );
    }

    if (pastedText && pastedText.length > MAX_UPLOAD_BYTES) {
      return NextResponse.json(
        { error: "Text too large (max 10 MB)" },
        { status: 413 },
      );
    }

    if (pastedText) {
      const preview = await previewImport({ brandId, text: pastedText });
      log.done({ type: preview.type, source: "paste" });
      return NextResponse.json(preview);
    }

    if (!type || !VALID_TYPES.has(type as ImportType)) {
      return NextResponse.json(
        {
          error:
            "Invalid type. Must be: inventory, menuitems, subrecipes, suppliers, menuprofit, or mmitem",
        },
        { status: 400 },
      );
    }

    const preview = await previewImport({
      brandId,
      type: type as ImportType,
      fileName: file!.name,
      buffer: await file!.arrayBuffer(),
    });

    log.done({ type: preview.type, source: "file" });
    return NextResponse.json(preview);
  } catch (error) {
    log.error("failed", error);
    return handleApiRouteError(error, "Import validation failed");
  }
}

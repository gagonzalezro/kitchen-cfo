// src/lib/api-route-error.ts
// Shared route error handling for tenant-aware APIs plus request validation.

import { NextResponse } from "next/server";
import { TenantError, handleTenantError } from "@/lib/tenant";

export function handleApiRouteError(
  error: unknown,
  fallbackMessage = "Request failed",
) {
  if (error instanceof TenantError) {
    return handleTenantError(error);
  }

  if (error instanceof Error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  console.error("[API] Unhandled route error:", error);
  return NextResponse.json({ error: fallbackMessage }, { status: 500 });
}

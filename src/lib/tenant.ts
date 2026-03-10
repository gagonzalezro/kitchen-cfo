// src/lib/tenant.ts
// Kitchen CFO AI-v2 — Tenant Isolation
// Extracts restaurantId from authenticated session.
// Every API route that touches tenant data MUST call this.

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { NextResponse } from "next/server";

export class TenantError extends Error {
  public status: number;
  constructor(message: string, status: number = 403) {
    super(message);
    this.name = "TenantError";
    this.status = status;
  }
}

/**
 * Resolves the authenticated user's restaurantId.
 * V1: founder has exactly one restaurant. This function enforces that.
 *
 * Usage in API routes:
 *   const { restaurantId, userId } = await requireTenantRestaurantId();
 *
 * Throws TenantError (401/403) if not authenticated or no restaurant found.
 */
export async function requireTenantRestaurantId(): Promise<{
  restaurantId: string;
  userId: string;
}> {
  // Try cached session first (fast path)
  let session = (await auth.getSession()).data;

  // If cache miss/stale, bypass cookie cache and validate against remote
  if (!session?.user?.id) {
    session = (
      await auth.getSession({ query: { disableCookieCache: "true" } })
    ).data;
  }

  if (!session?.user?.id) {
    throw new TenantError("Not authenticated", 401);
  }

  const userId = session.user.id;

  // V1: founder has one restaurant via UserRestaurant
  const userRestaurant = await prisma.userRestaurant.findFirst({
    where: { userId },
    select: { restaurantId: true },
  });

  if (!userRestaurant) {
    throw new TenantError("No restaurant associated with this user", 403);
  }

  return {
    restaurantId: userRestaurant.restaurantId,
    userId,
  };
}

/**
 * Helper to catch TenantError and return appropriate HTTP response.
 * Use in API route catch blocks.
 */
export function handleTenantError(error: unknown): NextResponse {
  if (error instanceof TenantError) {
    return NextResponse.json(
      { error: error.message },
      { status: error.status }
    );
  }
  const message = error instanceof Error ? error.message : String(error);
  console.error("[API] Unhandled error:", error);
  return NextResponse.json(
    { error: "Internal server error", detail: message },
    { status: 500 }
  );
}

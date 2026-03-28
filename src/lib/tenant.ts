// src/lib/tenant.ts
// Kitchen CFO AI-v2 — Tenant Isolation
// Resolves the active restaurantId from an HTTP-only cookie.
// Falls back to the user's first restaurant if no cookie is set.
// Every API route that touches tenant data MUST call requireTenantRestaurantId().

import { cookies } from "next/headers";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { NextResponse } from "next/server";

/** Cookie name for the currently active restaurant/branch */
export const ACTIVE_RESTAURANT_COOKIE = "pfl_active_restaurant";

export class TenantError extends Error {
  public status: number;
  constructor(message: string, status: number = 403) {
    super(message);
    this.name = "TenantError";
    this.status = status;
  }
}

/**
 * Resolves the authenticated user's active restaurantId.
 *
 * Resolution order:
 *  1. `pfl_active_restaurant` cookie — set when user switches restaurant/branch.
 *     Verified against UserRestaurant to prevent cookie tampering.
 *  2. First UserRestaurant record (by createdAt) — default for new sessions.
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

  // Check active restaurant cookie
  const cookieStore = await cookies();
  const activeId = cookieStore.get(ACTIVE_RESTAURANT_COOKIE)?.value;

  if (activeId) {
    // Verify user still has access to this restaurant/branch
    const access = await prisma.userRestaurant.findUnique({
      where: { userId_restaurantId: { userId, restaurantId: activeId } },
      select: { restaurantId: true },
    });
    if (access) {
      return { restaurantId: access.restaurantId, userId };
    }
    // Cookie is stale (restaurant deleted or access revoked) — fall through
  }

  // Fall back to first restaurant (oldest, for stable ordering)
  const first = await prisma.userRestaurant.findFirst({
    where: { userId },
    select: { restaurantId: true },
    orderBy: { createdAt: "asc" },
  });

  if (!first) {
    throw new TenantError("No restaurant associated with this user", 403);
  }

  return { restaurantId: first.restaurantId, userId };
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
  console.error("[API] Unhandled error:", error);
  return NextResponse.json(
    { error: "Internal server error" },
    { status: 500 }
  );
}

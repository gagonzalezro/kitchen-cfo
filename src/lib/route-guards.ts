// src/lib/route-guards.ts
// Kitchen CFO AI-v2 — Permission-Based Route Guards
// Wraps requireTenantRestaurantId with role enforcement.
// DEV_AUTH_BYPASS=true → behaves as FOUNDER_ADMIN (no DB role check).

import { prisma } from "@/lib/db";
import {
  requireTenantRestaurantId,
  TenantError,
} from "@/lib/tenant";
import { hasPermission, type Permission, type Role } from "@/lib/permissions";
import { isDevAuthBypass } from "@/lib/dev-bypass";

export type { Permission, Role };

export interface GuardedTenant {
  restaurantId: string;
  brandId: string;
  userId: string;
  role: Role;
}

/**
 * Resolves the authenticated tenant AND enforces a permission gate.
 *
 * - DEV_AUTH_BYPASS=true → always grants access as FOUNDER_ADMIN
 * - Production → loads UserRestaurant.role and checks the permission matrix
 *
 * Throws TenantError(403) if the user's role lacks the required permission.
 */
export async function requirePermission(
  permission: Permission
): Promise<GuardedTenant> {
  const { restaurantId, brandId, userId } = await requireTenantRestaurantId();

  // Dev bypass: skip DB role lookup
  if (isDevAuthBypass()) {
    return { restaurantId, brandId, userId, role: "FOUNDER_ADMIN" };
  }

  const membership = await prisma.userRestaurant.findUnique({
    where: { userId_restaurantId: { userId, restaurantId } },
    select: { role: true },
  });

  if (!membership) {
    throw new TenantError("No access to this restaurant", 403);
  }

  const role = membership.role as Role;

  if (!hasPermission(role, permission)) {
    throw new TenantError(
      `Insufficient permissions: requires '${permission}'`,
      403
    );
  }

  return { restaurantId, brandId, userId, role };
}

/**
 * Returns the role for the authenticated user, or FOUNDER_ADMIN in dev bypass.
 * Does NOT enforce any permission — use for read-only role display.
 */
export async function getAuthRole(
  userId: string,
  restaurantId: string
): Promise<Role | null> {
  if (process.env.DEV_AUTH_BYPASS === "true") return "FOUNDER_ADMIN";

  const membership = await prisma.userRestaurant.findUnique({
    where: { userId_restaurantId: { userId, restaurantId } },
    select: { role: true },
  });

  return membership ? (membership.role as Role) : null;
}

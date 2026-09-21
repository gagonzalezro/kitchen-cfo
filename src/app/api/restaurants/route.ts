// src/app/api/restaurants/route.ts
// POST /api/restaurants — Create a new restaurant (brand) or branch (sucursal).
//
// Body:
//   name     string  — restaurant/branch name (required)
//   parentId string? — if set, creates a branch under the given restaurant
//
// On success:
//   - Creates Restaurant + UserRestaurant(OWNER) in a transaction
//   - Sets pfl_active_restaurant cookie to the new restaurant
//   - Returns 201 with the new restaurant data
// E01: onboarding NEVER grants FOUNDER_ADMIN. Owning a chain confers no
// commercial (admin:all) power; that role is provisioned out-of-band
// (prisma/seed.ts operator) and audited per-ID in staging.

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import {
  ACTIVE_RESTAURANT_COOKIE,
  getAuthUserId,
  handleTenantError,
} from "@/lib/tenant";
import { createRouteLogger } from "@/lib/logger";
import { requirePermission } from "@/lib/route-guards";

const CreateSchema = z.object({
  name: z.string().min(1).max(100),
  parentId: z.string().optional(),
});

const COOKIE_MAX_AGE = 60 * 60 * 24 * 30; // 30 days

export async function POST(request: NextRequest) {
  const log = createRouteLogger("/api/restaurants", request);
  log.info("start");

  try {
    const authUserId = await getAuthUserId();
    const membershipCount = await prisma.userRestaurant.count({
      where: { userId: authUserId },
    });

    const userId =
      membershipCount === 0
        ? authUserId
        : (await requirePermission("settings:write")).userId;

    const body = await request.json();
    const parsed = CreateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { name, parentId } = parsed.data;

    // If creating a branch, verify user has access to the parent restaurant
    if (parentId) {
      const parentAccess = await prisma.userRestaurant.findUnique({
        where: { userId_restaurantId: { userId, restaurantId: parentId } },
      });
      if (!parentAccess) {
        return NextResponse.json(
          { error: "Access denied to parent restaurant" },
          { status: 403 }
        );
      }

      // Prevent nesting: branches cannot themselves be parents
      const parent = await prisma.restaurant.findUnique({
        where: { id: parentId },
        select: { parentId: true },
      });
      if (parent?.parentId) {
        return NextResponse.json(
          { error: "Cannot create a branch of a branch" },
          { status: 400 }
        );
      }
    }

    // Create restaurant + link user — atomic transaction
    // Chain rule (ADR-0002): single = chain-of-one; branch reuses parent chainId.
    const restaurant = await prisma.$transaction(async (tx) => {
      const chainDelegate = (tx as unknown as Record<string, unknown>).chain as
        | { create: (args: unknown) => Promise<{ id: string }> }
        | undefined;

      let chainId: string | null = null;
      if (parentId) {
        const parent = await tx.restaurant.findUnique({
          where: { id: parentId },
          select: { chainId: true, name: true },
        });
        chainId = (parent as { chainId?: string | null } | null)?.chainId ?? null;
        if (!chainId && chainDelegate?.create) {
          const chain = await chainDelegate.create({
            data: { name: (parent as { name?: string } | null)?.name ?? "Chain" },
          });
          chainId = chain.id;
          await tx.restaurant.update({ where: { id: parentId }, data: { chainId } });
        }
      } else if (chainDelegate?.create) {
        const chain = await chainDelegate.create({ data: { name: name.trim() } });
        chainId = chain.id;
      }

      const r = await tx.restaurant.create({
        data: {
          name: name.trim(),
          parentId: parentId ?? null,
          ...(chainId ? { chainId } : {}),
        },
      });
      await tx.userRestaurant.create({
        data: { userId, restaurantId: r.id, role: "OWNER" },
      });
      return r;
    });

    const response = NextResponse.json(
      {
        id: restaurant.id,
        name: restaurant.name,
        parentId: restaurant.parentId,
        chainId: (restaurant as { chainId?: string | null }).chainId ?? null,
        createdAt: restaurant.createdAt,
      },
      { status: 201 }
    );

    // Automatically switch to the newly created restaurant
    response.cookies.set(ACTIVE_RESTAURANT_COOKIE, restaurant.id, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: COOKIE_MAX_AGE,
      path: "/",
    });

    log.done({ restaurantId: restaurant.id, parentId: restaurant.parentId ?? null });
    return response;
  } catch (error) {
    log.error("failed", error);
    try {
      return handleTenantError(error);
    } catch {
      return NextResponse.json({ error: "Internal server error" }, { status: 500 });
    }
  }
}

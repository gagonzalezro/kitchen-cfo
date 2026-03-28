// src/app/api/user/restaurants/route.ts
// GET /api/user/restaurants — List all restaurants/branches the current user has access to.
// Returns activeRestaurantId so the switcher knows which one is currently active.

import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { ACTIVE_RESTAURANT_COOKIE } from "@/lib/tenant";
import { createRouteLogger } from "@/lib/logger";

export async function GET() {
  const log = createRouteLogger("/api/user/restaurants");
  log.info("start");

  try {
    const session = (await auth.getSession()).data;
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    const userRestaurants = await prisma.userRestaurant.findMany({
      where: { userId: session.user.id },
      include: {
        restaurant: {
          select: {
            id: true,
            name: true,
            concept: true,
            parentId: true,
          },
        },
      },
      orderBy: { createdAt: "asc" },
    });

    // Determine active restaurant from cookie, fall back to first
    const cookieStore = await cookies();
    const cookieActiveId = cookieStore.get(ACTIVE_RESTAURANT_COOKIE)?.value;
    const ids = userRestaurants.map((ur) => ur.restaurant.id);
    const activeRestaurantId =
      cookieActiveId && ids.includes(cookieActiveId)
        ? cookieActiveId
        : ids[0] ?? null;

    const restaurants = userRestaurants.map((ur) => ({
      id: ur.restaurant.id,
      name: ur.restaurant.name,
      concept: ur.restaurant.concept,
      parentId: ur.restaurant.parentId,
      role: ur.role,
      isActive: ur.restaurant.id === activeRestaurantId,
    }));

    log.done({ count: restaurants.length, activeRestaurantId });
    return NextResponse.json({ restaurants, activeRestaurantId });
  } catch (error) {
    log.error("failed", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

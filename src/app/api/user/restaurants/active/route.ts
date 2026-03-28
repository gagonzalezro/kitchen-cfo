// src/app/api/user/restaurants/active/route.ts
// POST /api/user/restaurants/active — Switch the active restaurant/branch for the session.
// Validates user access, then sets an HTTP-only cookie that requireTenantRestaurantId() reads.

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { ACTIVE_RESTAURANT_COOKIE } from "@/lib/tenant";
import { createRouteLogger } from "@/lib/logger";

const BodySchema = z.object({
  restaurantId: z.string().min(1),
});

const COOKIE_MAX_AGE = 60 * 60 * 24 * 30; // 30 days

export async function POST(request: NextRequest) {
  const log = createRouteLogger("/api/user/restaurants/active", request);
  log.info("start");

  try {
    const session = (await auth.getSession()).data;
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    const body = await request.json();
    const parsed = BodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "restaurantId is required" }, { status: 400 });
    }

    const { restaurantId } = parsed.data;

    // Verify the user actually has access to this restaurant/branch
    const access = await prisma.userRestaurant.findUnique({
      where: {
        userId_restaurantId: {
          userId: session.user.id,
          restaurantId,
        },
      },
      include: {
        restaurant: { select: { id: true, name: true, parentId: true } },
      },
    });

    if (!access) {
      return NextResponse.json({ error: "Access denied" }, { status: 403 });
    }

    const response = NextResponse.json({
      restaurantId: access.restaurant.id,
      name: access.restaurant.name,
      parentId: access.restaurant.parentId,
    });

    response.cookies.set(ACTIVE_RESTAURANT_COOKIE, restaurantId, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: COOKIE_MAX_AGE,
      path: "/",
    });

    log.done({ restaurantId });
    return response;
  } catch (error) {
    log.error("failed", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

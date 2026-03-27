// src/app/api/user/restaurants/route.ts
// GET /api/user/restaurants — List all restaurants the current user has access to

import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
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
          select: { id: true, name: true, concept: true },
        },
      },
      orderBy: { createdAt: "asc" },
    });

    const result = userRestaurants.map((ur) => ({
      id: ur.restaurant.id,
      name: ur.restaurant.name,
      concept: ur.restaurant.concept,
      role: ur.role,
    }));

    log.done();
    return NextResponse.json(result);
  } catch (error) {
    log.error("failed", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

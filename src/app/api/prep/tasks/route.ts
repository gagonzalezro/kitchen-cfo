// src/app/api/prep/tasks/route.ts
// GET /api/prep/tasks?date=YYYY-MM-DD — day's prep list
// Creates missing tasks for active items with freshly computed suggestions.
// Defaults to today in the restaurant's timezone.

import { NextRequest, NextResponse } from "next/server";
import { requirePermission } from "@/lib/route-guards";
import { handleTenantError } from "@/lib/tenant";
import { requireModuleRead } from "@/services/modules/module-access-service";
import { getTasksForDate, todayForRestaurant } from "@/services/prep/prep-service";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(request: NextRequest) {
  try {
    const { restaurantId } = await requirePermission("prep:write");
    await requireModuleRead(restaurantId, "PREP");

    const dateParam = request.nextUrl.searchParams.get("date");
    let date: Date;
    if (dateParam) {
      if (!DATE_RE.test(dateParam)) {
        return NextResponse.json(
          { error: "Invalid date. Expected YYYY-MM-DD." },
          { status: 400 }
        );
      }
      date = new Date(`${dateParam}T00:00:00.000Z`);
      if (Number.isNaN(date.getTime())) {
        return NextResponse.json({ error: "Invalid date." }, { status: 400 });
      }
    } else {
      date = await todayForRestaurant(restaurantId);
    }

    const tasks = await getTasksForDate(restaurantId, date);
    return NextResponse.json({
      date: date.toISOString().slice(0, 10),
      tasks,
    });
  } catch (error) {
    return handleTenantError(error);
  }
}

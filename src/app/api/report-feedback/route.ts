// src/app/api/report-feedback/route.ts
// POST /api/report-feedback — capture accuracy rating + comment
// V1 scope: capture only. No automated recalibration.

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireTenantRestaurantId, handleTenantError } from "@/lib/tenant";
import { z } from "zod";

const FeedbackSchema = z.object({
  weeklyReportId: z.string().min(1, "weeklyReportId required"),
  accuracyRating: z.number().int().min(1).max(5),
  comment: z.string().max(2000).optional(),
});

export async function POST(request: NextRequest) {
  try {
    const { restaurantId } = await requireTenantRestaurantId();

    const body = await request.json();
    const parsed = FeedbackSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { weeklyReportId, accuracyRating, comment } = parsed.data;

    // Verify report belongs to this restaurant
    const report = await prisma.weeklyReport.findFirst({
      where: { id: weeklyReportId, restaurantId },
    });
    if (!report) {
      return NextResponse.json({ error: "Report not found" }, { status: 404 });
    }

    const feedback = await prisma.reportFeedback.create({
      data: { weeklyReportId, accuracyRating, comment },
    });

    return NextResponse.json(feedback, { status: 201 });
  } catch (error) {
    return handleTenantError(error);
  }
}

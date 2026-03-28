// src/app/api/cron/weekly-reports/route.ts
// GET /api/cron/weekly-reports — Scheduled weekly report generation
// Called by Vercel Cron every Monday at 6am AEST.
// Generates reports for all restaurants that have sales data for the prior week.

import { timingSafeEqual } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { createRouteLogger } from "@/lib/logger";
import { calculateWeeklyMetrics, EngineGuardrailError } from "@/domain/engine/calculateWeeklyMetrics";
import { fetchReportData } from "@/app/api/reports/_queries";
import { generateNarrative } from "@/services/llm/generateNarrative";
import { sendOwnerReport, sendChefReport } from "@/services/email/sendReport";
import type { WeeklyMetricsJSON } from "@/domain/types";

export const dynamic = "force-dynamic";
export const maxDuration = 120; // 2 minutes max for all restaurants

export async function GET(request: NextRequest) {
  const log = createRouteLogger("/api/cron/weekly-reports", request);
  log.info("start");

  // Verify cron secret to prevent unauthorized access
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    console.error("CRON_SECRET is not configured");
    return NextResponse.json({ error: "Server misconfigured" }, { status: 500 });
  }
  const authHeader = request.headers.get("authorization") ?? "";
  const expected = Buffer.from(`Bearer ${cronSecret}`);
  const actual = Buffer.from(authHeader);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    // Calculate prior week dates (Monday to Sunday)
    const now = new Date();
    const dayOfWeek = now.getDay(); // 0=Sun, 1=Mon
    const daysBack = dayOfWeek === 0 ? 7 : dayOfWeek + 6; // Go back to prior Monday
    const weekStart = new Date(now);
    weekStart.setDate(now.getDate() - daysBack);
    weekStart.setHours(0, 0, 0, 0);

    const weekEnd = new Date(weekStart);
    weekEnd.setDate(weekStart.getDate() + 6);

    const weekStartStr = weekStart.toISOString().split("T")[0];
    const weekEndStr = weekEnd.toISOString().split("T")[0];

    // Find all restaurants
    const restaurants = await prisma.restaurant.findMany({
      select: { id: true, name: true, ownerEmail: true, chefEmail: true },
    });

    const results: { restaurant: string; status: string; error?: string }[] = [];

    for (const restaurant of restaurants) {
      try {
        // Skip if report already exists
        const existing = await prisma.weeklyReport.findUnique({
          where: {
            restaurantId_weekStart: {
              restaurantId: restaurant.id,
              weekStart: new Date(weekStartStr),
            },
          },
        });

        if (existing) {
          results.push({ restaurant: restaurant.name, status: "skipped", error: "Report already exists" });
          continue;
        }

        // Check if there's sales data
        const salesCount = await prisma.salesLine.count({
          where: {
            salesBatch: { restaurantId: restaurant.id },
            date: { gte: new Date(weekStartStr), lte: new Date(weekEndStr) },
          },
        });

        if (salesCount === 0) {
          results.push({ restaurant: restaurant.name, status: "skipped", error: "No sales data" });
          continue;
        }

        // Generate report
        const engineInput = await fetchReportData(restaurant.id, weekStartStr, weekEndStr);
        const metricsJson = calculateWeeklyMetrics(engineInput);

        // Persist as DRAFT
        const report = await prisma.weeklyReport.create({
          data: {
            restaurantId: restaurant.id,
            weekStart: new Date(weekStartStr),
            weekEnd: new Date(weekEndStr),
            metricsJson: metricsJson as object,
            dataConfidence: metricsJson.dci,
            savingsEstimated: metricsJson.potentialSavingsAud,
            status: "DRAFT",
          },
        });

        // Generate narratives
        try {
          const [narrativeOwner, narrativeChef] = await Promise.all([
            generateNarrative(metricsJson, "owner"),
            generateNarrative(metricsJson, "chef"),
          ]);

          await prisma.weeklyReport.update({
            where: { id: report.id },
            data: { narrativeOwner, narrativeChef, status: "GENERATED" },
          });

          // Send emails if configured — only mark SENT if at least one succeeds
          let emailSent = false;
          if (restaurant.ownerEmail) {
            try {
              await sendOwnerReport(metricsJson, narrativeOwner, restaurant.ownerEmail, report.id);
              emailSent = true;
            } catch (emailErr) {
              console.error(`[cron] Owner email failed for ${restaurant.name}:`, emailErr);
            }
          }
          if (restaurant.chefEmail) {
            try {
              await sendChefReport(metricsJson, narrativeChef, restaurant.chefEmail, report.id);
              emailSent = true;
            } catch (emailErr) {
              console.error(`[cron] Chef email failed for ${restaurant.name}:`, emailErr);
            }
          }

          if (emailSent) {
            await prisma.weeklyReport.update({ where: { id: report.id }, data: { status: "SENT" } });
          }

          results.push({ restaurant: restaurant.name, status: emailSent ? "SENT" : "GENERATED" });
        } catch (llmError) {
          await prisma.weeklyReport.update({
            where: { id: report.id },
            data: { status: "FAILED" },
          });
          results.push({ restaurant: restaurant.name, status: "FAILED", error: "Narrative generation failed" });
        }
      } catch (err) {
        const msg = err instanceof EngineGuardrailError ? err.message : "Engine error";
        results.push({ restaurant: restaurant.name, status: "error", error: msg });
      }
    }

    log.done({ weekStart: weekStartStr, weekEnd: weekEndStr, restaurants: results.length });
    return NextResponse.json({ weekStart: weekStartStr, weekEnd: weekEndStr, results });
  } catch (error) {
    log.error("failed", error);
    return NextResponse.json({ error: "Cron job failed" }, { status: 500 });
  }
}

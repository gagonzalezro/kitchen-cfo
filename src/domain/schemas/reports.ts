// src/domain/schemas/reports.ts
// Kitchen CFO AI-v2 — Report Generation Validation

import { z } from "zod";

export const GenerateReportSchema = z
  .object({
    weekStart: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Format must be YYYY-MM-DD")
      .refine((d) => !isNaN(Date.parse(d)), "Invalid date"),
    weekEnd: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Format must be YYYY-MM-DD")
      .refine((d) => !isNaN(Date.parse(d)), "Invalid date"),
    sendEmail: z.boolean().default(false),
  })
  .refine((d) => new Date(d.weekEnd) >= new Date(d.weekStart), {
    message: "weekEnd must be on or after weekStart",
    path: ["weekEnd"],
  });

export type GenerateReportInput = z.infer<typeof GenerateReportSchema>;

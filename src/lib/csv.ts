// src/lib/csv.ts
// Small CSV helpers shared by admin export endpoints.

import { NextResponse } from "next/server";

type CsvValue = string | number | boolean | null | undefined;

function escapeCsvValue(value: CsvValue): string {
  if (value == null) return "";

  const normalized =
    typeof value === "string"
      ? value
      : typeof value === "boolean"
        ? String(value)
        : String(value);

  if (
    normalized.includes(",") ||
    normalized.includes('"') ||
    normalized.includes("\n") ||
    normalized.includes("\r")
  ) {
    return `"${normalized.replace(/"/g, '""')}"`;
  }

  return normalized;
}

export function serializeCsvRows(
  rows: Array<Record<string, CsvValue>>,
  headers?: string[],
): string {
  const resolvedHeaders =
    headers ?? Array.from(new Set(rows.flatMap((row) => Object.keys(row))));

  const lines = [
    resolvedHeaders.join(","),
    ...rows.map((row) =>
      resolvedHeaders.map((header) => escapeCsvValue(row[header])).join(","),
    ),
  ];

  return `${lines.join("\n")}\n`;
}

export function createCsvResponse(
  fileName: string,
  rows: Array<Record<string, CsvValue>>,
  headers?: string[],
) {
  return new NextResponse(serializeCsvRows(rows, headers), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${fileName}"`,
      "Cache-Control": "no-store",
    },
  });
}

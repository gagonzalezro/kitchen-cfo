// src/lib/csv.ts
// Small CSV helpers shared by admin export endpoints.

import { NextResponse } from "next/server";

type CsvValue = string | number | boolean | null | undefined;

// Characters that trigger formula evaluation when a CSV cell is opened in
// Excel / Google Sheets / LibreOffice. Values starting with one of these are
// prefixed with a single quote so the spreadsheet treats them as plain text.
const FORMULA_TRIGGERS = ["=", "+", "-", "@", "\t", "\r"];

function neutralizeFormula(value: string): string {
  // Genuine numbers (incl. negatives like -579.76) are safe and must keep
  // their type so spreadsheet sums still work.
  if (value.trim() !== "" && Number.isFinite(Number(value))) return value;
  return FORMULA_TRIGGERS.some((c) => value.startsWith(c)) ? `'${value}` : value;
}

function escapeCsvValue(value: CsvValue): string {
  if (value == null) return "";

  const raw =
    typeof value === "string"
      ? value
      : typeof value === "boolean"
        ? String(value)
        : String(value);

  const normalized = neutralizeFormula(raw);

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

import { describe, expect, it } from "vitest";
import { detectImportType, parseFile } from "@/lib/parse-file";
import { serializeCsvRows } from "@/lib/csv";
import { SalesLineSchema } from "@/validators/salesCsv";
import { ManualSalesSchema } from "@/validators/manualSales";

// Small, deterministic mutation corpus; each case is independently reproducible.
describe("import detection: malformed JSON mutations", () => {
  const malformed: Array<[string, unknown]> = [
    ["null Data row", { Data: [null] }],
    ["number Data row", { Data: [42] }],
    ["string Data row", { Data: ["x"] }],
    ["null inventory row", { ItemData: { Lines: [null] } }],
    ["number inventory row", { ItemData: { Lines: [42] } }],
    ["empty object", {}],
    ["empty data array", { Data: [] }],
  ];
  it.each(malformed)("does not throw for %s", (_label, input) => {
    expect(() => detectImportType(input)).not.toThrow();
  });
});

describe("sales CSV: boundary mutations", () => {
  const valid = { date: "2026-03-16", pos_item_code: "P1", item_name: "Meal", quantity: 1, revenue: 10 };
  it.each(["2026-02-29", "2026-02-30", "2026-04-31"])("rejects non-existent date %s", (date) => {
    expect(SalesLineSchema.safeParse({ ...valid, date }).success).toBe(false);
  });
  it.each(["", "  "])("rejects missing revenue %j", (revenue) => {
    expect(SalesLineSchema.safeParse({ ...valid, revenue }).success).toBe(false);
  });
});

describe("manual sales: date mutations", () => {
  it("rejects a non-existent Monday that JavaScript normalizes to a real Monday", () => {
    const entries = Array.from({ length: 7 }, (_, i) => ({ date: `2026-03-0${i + 2}`, revenue: 100 }));
    expect(ManualSalesSchema.safeParse({ weekStart: "2026-02-30", entries }).success).toBe(false);
  });
});

describe("CSV export/import round trip", () => {
  it.each(["line one\nline two", 'a "quoted" item', "a,b"])("preserves cell %j", (value) => {
    const csv = serializeCsvRows([{ name: value, quantity: 2 }]);
    const bytes = new TextEncoder().encode(csv);
    const parsed = parseFile("test.csv", bytes.buffer as ArrayBuffer);
    expect(parsed.rows).toEqual([{ name: value, quantity: 2 }]);
  });

  it("handles CRLF records and embedded CRLF with escaped quotes", () => {
    const csv = 'name,quantity\r\n"first\r\n""second""",2\r\n';
    const bytes = new TextEncoder().encode(csv);
    expect(parseFile("test.csv", bytes.buffer as ArrayBuffer).rows).toEqual([
      { name: 'first\r\n"second"', quantity: 2 },
    ]);
  });

  it("rejects an unclosed quoted field", () => {
    const bytes = new TextEncoder().encode('name\n"unfinished');
    expect(() => parseFile("test.csv", bytes.buffer as ArrayBuffer)).toThrow("unclosed quoted field");
  });
});

import { describe, expect, it } from "vitest";
import { ManualSalesSchema } from "@/validators/manualSales";

// Deterministic JSON mutation corpus: rerunning the test reproduces each failure.
// A missing or non-numeric revenue must never silently become a recorded amount.
const invalidRevenues: Array<[string, unknown]> = [
  ["null", null],
  ["false", false],
  ["true", true],
  ["empty string", ""],
  ["whitespace", "  "],
  ["empty array", []],
  ["single-element array", [42]],
  ["object", {}],
  ["non-numeric string", "not-a-number"],
  ["negative number", -1],
];

function submission(revenue: unknown) {
  return {
    weekStart: "2026-03-16",
    entries: Array.from({ length: 7 }, (_, day) => ({
      date: `2026-03-${String(16 + day).padStart(2, "0")}`,
      revenue: day === 0 ? revenue : 100,
    })),
  };
}

describe("manual sales revenue mutation fuzzing", () => {
  it.each(invalidRevenues)("rejects %s as revenue", (_label, revenue) => {
    const result = ManualSalesSchema.safeParse(submission(revenue));
    expect(result.success, `Unexpectedly accepted ${JSON.stringify(revenue)}`).toBe(false);
  });
});

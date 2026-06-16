import { describe, expect, it } from "vitest";
import { serializeCsvRows } from "@/lib/csv";

describe("serializeCsvRows", () => {
  it("quotes commas, quotes, and line breaks", () => {
    const csv = serializeCsvRows([
      {
        name: 'Tomato "Roma"',
        notes: "line 1\nline 2",
        code: "A,1",
      },
    ]);

    expect(csv).toContain('name,notes,code');
    expect(csv).toContain('"Tomato ""Roma"""');
    expect(csv).toContain('"line 1\nline 2"');
    expect(csv).toContain('"A,1"');
  });

  it("neutralizes formula injection in text values", () => {
    const csv = serializeCsvRows([
      { name: '=HYPERLINK("http://evil.test","click")', code: "@SUM(A1)" },
      { name: "+IMPORTXML(1,2)", code: "-cmd|' /C calc'!A0" },
    ]);

    expect(csv).toContain("'=HYPERLINK");
    expect(csv).toContain("'@SUM(A1)");
    expect(csv).toContain("'+IMPORTXML");
    expect(csv).toContain("'-cmd");
  });

  it("leaves genuine numbers untouched, including negatives", () => {
    const csv = serializeCsvRows([
      { amount: -579.76, qty: 12, pct: "-3.5" },
    ]);

    expect(csv).toContain("-579.76");
    expect(csv).toContain("-3.5");
    expect(csv).not.toContain("'-579.76");
    expect(csv).not.toContain("'-3.5");
  });
});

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
});

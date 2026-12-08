import { describe, expect, it } from "vitest";
import { parseFile } from "@/lib/parse-file";

function bytes(value: string): ArrayBuffer {
  const encoded = new TextEncoder().encode(value);
  return encoded.buffer.slice(encoded.byteOffset, encoded.byteOffset + encoded.byteLength);
}

function random(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

function csvCell(value: string): string {
  return `"${value.replaceAll('"', '""')}"`;
}

describe("file parser deterministic fuzzing", () => {
  it("round-trips seeded CSV fields containing delimiters, quotes and newlines", () => {
    const rand = random(0x435356);
    const alphabet = ["a", "Z", ",", '"', "\n", "\r", "0"];
    for (let run = 0; run < 500; run++) {
      const fields = Array.from({ length: 1 + Math.floor(rand() * 5) }, () =>
        Array.from({ length: Math.floor(rand() * 14) }, () => alphabet[Math.floor(rand() * alphabet.length)]).join(""),
      );
      const serialized = `${fields.map((_, index) => `h${index}`).join(",")}\r\n${fields.map(csvCell).join(",")}`;
      const parsed = parseFile("fuzz.csv", bytes(serialized));
      expect(parsed.rows).toHaveLength(1);
      fields.forEach((field, index) => {
        const expected = field !== "" && !Number.isNaN(Number(field)) ? Number(field) : field;
        expect(parsed.rows[0][`h${index}`]).toBe(expected);
      });
    }
  });

  it("preserves hostile CSV header names as own data properties", () => {
    const parsed = parseFile("fuzz.csv", bytes("__proto__,constructor\nvalue,other"));
    expect(Object.hasOwn(parsed.rows[0], "__proto__")).toBe(true);
    expect(parsed.rows[0]["__proto__"]).toBe("value");
    expect(Object.getPrototypeOf(parsed.rows[0])).toBe(Object.prototype);
  });
});

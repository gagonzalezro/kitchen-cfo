import { describe, expect, it } from "vitest";
import { mapConcurrent, mapConcurrentSettled } from "@/lib/map-concurrent";

describe("bounded async mapping", () => {
  it("limits active work and preserves input order", async () => {
    let active = 0;
    let peak = 0;
    const result = await mapConcurrent([3, 2, 1, 0, 4, 5], 3, async (item) => {
      active++;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, item));
      active--;
      return item * 2;
    });
    expect(peak).toBeLessThanOrEqual(3);
    expect(peak).toBe(3);
    expect(result).toEqual([6, 4, 2, 0, 8, 10]);
  });

  it("settles failures individually and continues processing", async () => {
    const results = await mapConcurrentSettled([0, 1, 2], 1, async (item) => {
      if (item === 1) throw new Error("failed");
      return item;
    });
    expect(results.map((result) => result.status)).toEqual(["fulfilled", "rejected", "fulfilled"]);
    expect(results[2]).toEqual({ status: "fulfilled", value: 2 });
  });

  it("stops scheduling after a failure and waits for active work", async () => {
    const started: number[] = [];
    let release!: () => void;
    const activeWork = new Promise<void>((resolve) => { release = resolve; });
    let finished = false;
    const operation = mapConcurrent([0, 1, 2], 2, async (item) => {
      started.push(item);
      if (item === 0) throw new Error("failed");
      await activeWork;
      finished = true;
      return item;
    });
    const rejection = expect(operation).rejects.toThrow("failed");
    await Promise.resolve();
    expect(started).toEqual([0, 1]);
    expect(finished).toBe(false);
    release();
    await rejection;
    expect(finished).toBe(true);
    expect(started).toEqual([0, 1]);
  });
});

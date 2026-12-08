import { expect, it, vi } from "vitest";
import { groupedImportUpdates } from "@/lib/grouped-import-updates";

it("groups identical values while retaining individual updates for distinct values", async () => {
  const one = vi.fn(async () => ({}));
  const many = vi.fn(async (ids: string[]) => ({ count: ids.length }));
  await groupedImportUpdates([{ id: "a", price: 2 }, { id: "b", price: 2 }, { id: "c", price: 3 }], one, many);
  expect(many).toHaveBeenCalledWith(["a", "b"], { id: "a", price: 2 });
  expect(one).toHaveBeenCalledWith({ id: "c", price: 3 });
});

it("uses the existing per-row path for duplicate IDs and rejects incomplete groups", async () => {
  const one = vi.fn(async () => ({}));
  const many = vi.fn(async () => ({ count: 1 }));
  await groupedImportUpdates([{ id: "a", price: 2 }, { id: "a", price: 3 }], one, many);
  expect(one).toHaveBeenCalledTimes(2); expect(many).not.toHaveBeenCalled();
  await expect(groupedImportUpdates([{ id: "a", price: 2 }, { id: "b", price: 2 }], one, many)).rejects.toThrow("could not be updated");
});

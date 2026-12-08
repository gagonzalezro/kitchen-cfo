import { mapConcurrent } from "@/lib/map-concurrent";

/** Group identical updates within each existing chunk, retaining the original duplicate-ID path. */
export async function groupedImportUpdates<T extends { id: string }>(
  rows: readonly T[],
  updateOne: (row: T) => Promise<unknown>,
  updateGroup: (ids: string[], row: T) => Promise<{ count: number }>,
): Promise<void> {
  for (let start = 0; start < rows.length; start += 50) {
    const chunk = rows.slice(start, start + 50);
    if (new Set(chunk.map((row) => row.id)).size !== chunk.length) {
      // Different values for the same record must retain the original per-row behaviour.
      await Promise.all(chunk.map(updateOne));
      continue;
    }
    const groups = new Map<string, T[]>();
    for (const row of chunk) {
      const { id: _id, ...values } = row;
      void _id;
      const key = JSON.stringify(values);
      const group = groups.get(key) ?? [];
      group.push(row);
      groups.set(key, group);
    }
    await mapConcurrent([...groups.values()], 5, async (group) => {
      if (group.length === 1) { await updateOne(group[0]); return; }
      const result = await updateGroup(group.map((row) => row.id), group[0]);
      if (result.count !== group.length) throw new Error("Some import records could not be updated");
    });
  }
}

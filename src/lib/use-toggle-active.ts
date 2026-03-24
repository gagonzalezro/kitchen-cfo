"use client";

import { useCallback, useState } from "react";

/**
 * Shared hook for optimistic isActive toggling on list pages.
 * Works with any entity that has { id: string; isActive: boolean }.
 */
export function useToggleActive<T extends { id: string; isActive: boolean }>(
  apiPrefix: string,
  setItems: React.Dispatch<React.SetStateAction<T[]>>,
) {
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const toggle = useCallback(
    async (item: T) => {
      const next = !item.isActive;
      setTogglingId(item.id);

      // Optimistic update
      setItems((prev) =>
        prev.map((i) => (i.id === item.id ? { ...i, isActive: next } : i)),
      );

      const res = await fetch(`${apiPrefix}/${item.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: next }),
      });

      if (!res.ok) {
        // Rollback on failure
        setItems((prev) =>
          prev.map((i) =>
            i.id === item.id ? { ...i, isActive: !next } : i,
          ),
        );
      }

      setTogglingId(null);
    },
    [apiPrefix, setItems],
  );

  return { toggle, togglingId };
}

"use client";

import { startTransition, useCallback } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

/**
 * Shared hook for syncing view/filter + search query to URL search params.
 * Used by ingredients, recipes, and purchases list pages.
 */
export function useViewParams<V extends string>({
  currentView,
  currentSearch,
  defaultView,
  resetPage,
}: {
  currentView: V;
  currentSearch: string;
  defaultView: V;
  resetPage: () => void;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const updateViewParams = useCallback(
    (next: { view?: V; q?: string }) => {
      const params = new URLSearchParams(searchParams.toString());
      const nextView = next.view ?? currentView;
      const nextQuery = next.q ?? currentSearch;

      if (nextView === defaultView) {
        params.delete("view");
      } else {
        params.set("view", nextView);
      }

      if (nextQuery.trim()) {
        params.set("q", nextQuery);
      } else {
        params.delete("q");
      }

      const query = params.toString();
      resetPage();
      startTransition(() => {
        router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
      });
    },
    [searchParams, currentView, currentSearch, defaultView, resetPage, router, pathname],
  );

  return updateViewParams;
}

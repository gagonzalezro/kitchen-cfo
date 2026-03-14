import type { AriaAttributes } from "react";

export type SortDirection = "asc" | "desc";

export interface SortState<K extends string> {
  key: K;
  direction: SortDirection;
}

export type SortableValue = string | number | boolean | Date | null | undefined;

export type SortAccessorMap<T, K extends string> = Record<
  K,
  (item: T) => SortableValue
>;

const SORT_COLLATOR = new Intl.Collator("en", {
  numeric: true,
  sensitivity: "base",
});

export function getNextSort<K extends string>(
  current: SortState<K>,
  key: K,
): SortState<K> {
  if (current.key === key) {
    return {
      key,
      direction: current.direction === "asc" ? "desc" : "asc",
    };
  }

  return { key, direction: "asc" };
}

export function getAriaSort<K extends string>(
  sort: SortState<K>,
  key: K,
): AriaAttributes["aria-sort"] {
  if (sort.key !== key) return "none";
  return sort.direction === "asc" ? "ascending" : "descending";
}

export function sortItems<T, K extends string>(
  items: readonly T[],
  sort: SortState<K>,
  accessors: SortAccessorMap<T, K>,
): T[] {
  const accessor = accessors[sort.key];
  const direction = sort.direction === "asc" ? 1 : -1;

  return [...items].sort((left, right) => {
    const leftValue = accessor(left);
    const rightValue = accessor(right);

    if (leftValue == null && rightValue == null) return 0;
    if (leftValue == null) return 1;
    if (rightValue == null) return -1;

    return compareNonNullValues(leftValue, rightValue) * direction;
  });
}

function compareNonNullValues(
  left: Exclude<SortableValue, null | undefined>,
  right: Exclude<SortableValue, null | undefined>,
): number {
  if (left instanceof Date && right instanceof Date) {
    return left.getTime() - right.getTime();
  }

  if (typeof left === "number" && typeof right === "number") {
    return left - right;
  }

  if (typeof left === "boolean" && typeof right === "boolean") {
    return Number(left) - Number(right);
  }

  return SORT_COLLATOR.compare(String(left), String(right));
}

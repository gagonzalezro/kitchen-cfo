import { Skeleton } from "@/components/ui/skeleton";

interface TableSkeletonProps {
  columns?: number;
  rows?: number;
}

export function TableSkeleton({ columns = 5, rows = 5 }: TableSkeletonProps) {
  return (
    <div className="flex flex-col gap-3">
      {Array.from({ length: rows }, (_, r) => (
        <div key={r} className="flex items-center gap-4">
          {Array.from({ length: columns }, (_, c) => (
            <Skeleton
              key={c}
              className={`h-4 ${c === 0 ? "w-[30%]" : "flex-1"}`}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

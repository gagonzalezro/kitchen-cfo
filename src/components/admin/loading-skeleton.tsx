import { Skeleton } from "@/components/ui/skeleton";
export { TableSkeleton } from "@/components/admin/table-skeleton";

export function CardSkeleton() {
  return (
    <div className="rounded-xl border border-border/55 bg-card/35 px-5 py-5">
      <Skeleton className="h-4 w-28" />
      <Skeleton className="mt-4 h-8 w-40" />
      <div className="mt-5 flex flex-col gap-2">
        <Skeleton className="h-3 w-full" />
        <Skeleton className="h-3 w-5/6" />
        <Skeleton className="h-3 w-2/3" />
      </div>
    </div>
  );
}

export function PageSkeleton() {
  return (
    <div className="mx-auto flex max-w-[96rem] flex-col gap-6 px-4 py-6 sm:px-5 md:px-8 md:py-10">
      <div className="flex flex-col gap-3">
        <Skeleton className="h-5 w-36" />
        <Skeleton className="h-9 w-72 max-w-full" />
        <Skeleton className="h-4 w-full max-w-2xl" />
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <CardSkeleton />
        <CardSkeleton />
      </div>
      <Skeleton className="h-72 w-full rounded-xl" />
    </div>
  );
}

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface AdminTableCellStackProps {
  title: ReactNode;
  description?: ReactNode;
  meta?: ReactNode;
  className?: string;
  titleClassName?: string;
  descriptionClassName?: string;
  metaClassName?: string;
}

export function AdminTableCellStack({
  title,
  description,
  meta,
  className,
  titleClassName,
  descriptionClassName,
  metaClassName,
}: AdminTableCellStackProps) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-1", className)}>
      <div className={cn("min-w-0 font-medium text-foreground", titleClassName)}>
        {title}
      </div>
      {description ? (
        <div
          className={cn(
            "text-xs leading-5 text-muted-foreground",
            descriptionClassName,
          )}
        >
          {description}
        </div>
      ) : null}
      {meta ? (
        <div
          className={cn(
            "flex flex-wrap items-center gap-2 text-xs text-muted-foreground",
            metaClassName,
          )}
        >
          {meta}
        </div>
      ) : null}
    </div>
  );
}

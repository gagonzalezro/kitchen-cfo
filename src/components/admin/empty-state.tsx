import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { cn } from "@/lib/utils";

type AdminEmptyStateProps = {
  icon?: React.ReactNode;
  title: React.ReactNode;
  description: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
  contentClassName?: string;
  iconVariant?: "default" | "icon";
};

export function AdminEmptyState({
  icon,
  title,
  description,
  action,
  className,
  contentClassName,
  iconVariant = "icon",
}: AdminEmptyStateProps) {
  return (
    <Empty
      className={cn(
        "border-border/70 bg-secondary/20 py-8 md:py-10",
        className
      )}
    >
      <EmptyHeader>
        {icon ? <EmptyMedia variant={iconVariant}>{icon}</EmptyMedia> : null}
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>{description}</EmptyDescription>
      </EmptyHeader>
      {action ? (
        <EmptyContent className={contentClassName}>{action}</EmptyContent>
      ) : null}
    </Empty>
  );
}

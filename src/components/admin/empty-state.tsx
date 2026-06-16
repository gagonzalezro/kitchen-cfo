import Link from "next/link";
import { Button } from "@/components/ui/button";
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
  reason?: React.ReactNode;
  impact?: React.ReactNode;
  action?:
    | React.ReactNode
    | {
        label: string;
        href?: string;
        onClick?: () => void;
      };
  className?: string;
  contentClassName?: string;
  iconVariant?: "default" | "icon";
};

export function AdminEmptyState({
  icon,
  title,
  description,
  reason,
  impact,
  action,
  className,
  contentClassName,
  iconVariant = "icon",
}: AdminEmptyStateProps) {
  const renderedAction =
    action && typeof action === "object" && "label" in action ? (
      action.href ? (
        <Button asChild>
          <Link href={action.href}>{action.label}</Link>
        </Button>
      ) : (
        <Button type="button" onClick={action.onClick}>
          {action.label}
        </Button>
      )
    ) : (
      action
    );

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
        {reason || impact ? (
          <div className="mt-2 flex max-w-sm flex-col gap-2 text-left text-sm leading-6">
            {reason ? (
              <p>
                <span className="font-medium text-foreground">Reason: </span>
                <span className="text-muted-foreground">{reason}</span>
              </p>
            ) : null}
            {impact ? (
              <p>
                <span className="font-medium text-foreground">Impact: </span>
                <span className="text-muted-foreground">{impact}</span>
              </p>
            ) : null}
          </div>
        ) : null}
      </EmptyHeader>
      {renderedAction ? (
        <EmptyContent className={contentClassName}>{renderedAction}</EmptyContent>
      ) : null}
    </Empty>
  );
}

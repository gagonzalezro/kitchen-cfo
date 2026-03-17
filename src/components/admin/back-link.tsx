import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type BackLinkProps = {
  href: string;
  label: string;
  className?: string;
  onClick?: () => void;
};

export function BackLink({ href, label, className, onClick }: BackLinkProps) {
  if (onClick) {
    return (
      <Button
        variant="ghost"
        size="sm"
        className={cn(
          "w-fit px-0 text-sm font-medium text-muted-foreground hover:bg-transparent hover:text-foreground",
          className
        )}
        type="button"
        onClick={onClick}
      >
        <ArrowLeft data-icon="inline-start" />
        {label}
      </Button>
    );
  }

  return (
    <Button
      variant="ghost"
      size="sm"
      className={cn(
        "w-fit px-0 text-sm font-medium text-muted-foreground hover:bg-transparent hover:text-foreground",
        className
      )}
      asChild
    >
      <Link href={href}>
        <ArrowLeft data-icon="inline-start" />
        {label}
      </Link>
    </Button>
  );
}

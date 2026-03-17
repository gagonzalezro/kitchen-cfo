import { BackLink } from "@/components/admin/back-link";
import { cn } from "@/lib/utils";

type AdminDetailHeaderProps = {
  backHref: string;
  backLabel: string;
  backOnClick?: () => void;
  title: string;
  badge?: React.ReactNode;
  meta?: React.ReactNode;
  trailing?: React.ReactNode;
  className?: string;
};

export function AdminDetailHeader({
  backHref,
  backLabel,
  backOnClick,
  title,
  badge,
  meta,
  trailing,
  className,
}: AdminDetailHeaderProps) {
  return (
    <div className={cn("flex flex-col gap-5", className)}>
      <BackLink href={backHref} label={backLabel} onClick={backOnClick} />

      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex min-w-0 flex-col gap-2">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-3xl font-semibold tracking-[-0.04em] text-foreground md:text-[2.5rem]">
              {title}
            </h1>
            {badge}
          </div>
          {meta ? (
            <div className="max-w-3xl text-sm leading-6 text-muted-foreground">
              {meta}
            </div>
          ) : null}
        </div>
        {trailing ? <div className="flex shrink-0 flex-wrap items-center gap-2">{trailing}</div> : null}
      </div>
    </div>
  );
}

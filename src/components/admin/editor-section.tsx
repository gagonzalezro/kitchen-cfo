import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

type AdminEditorSectionProps = {
  title: string;
  description: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  contentClassName?: string;
};

export function AdminEditorSection({
  title,
  description,
  action,
  children,
  className,
  contentClassName,
}: AdminEditorSectionProps) {
  return (
    <Card
      className={cn(
        "gap-0 py-0 rounded-xl border-border/45 bg-card/40 shadow-none backdrop-blur-sm",
        className
      )}
    >
      <div className="flex flex-col gap-3 px-5 py-5 pb-0 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex max-w-2xl flex-col gap-1">
          <h3 className="text-[0.9375rem] font-semibold tracking-[-0.02em] text-foreground">
            {title}
          </h3>
          <p className="text-sm leading-6 text-muted-foreground">
            {description}
          </p>
        </div>
        {action ? <div className="shrink-0 pt-0.5">{action}</div> : null}
      </div>
      <CardContent className={cn("flex flex-col gap-4 px-5 py-5", contentClassName)}>
        {children}
      </CardContent>
    </Card>
  );
}

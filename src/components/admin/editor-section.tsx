import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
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
        "rounded-[1.6rem] border-border/55 bg-card/42 shadow-none backdrop-blur-sm",
        className
      )}
    >
      <CardHeader className="flex flex-col gap-4 px-6 py-6 pb-0 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex max-w-2xl flex-col gap-2">
          <CardTitle className="text-base font-semibold tracking-[-0.02em] text-foreground">
            {title}
          </CardTitle>
          <CardDescription className="text-sm leading-6 text-muted-foreground">
            {description}
          </CardDescription>
        </div>
        {action ? <div className="shrink-0 pt-0.5">{action}</div> : null}
      </CardHeader>
      <CardContent className={cn("flex flex-col gap-5 px-6 py-6", contentClassName)}>
        {children}
      </CardContent>
    </Card>
  );
}

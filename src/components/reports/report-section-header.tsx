import { Separator } from "@/components/ui/separator";

type ReportSectionHeaderProps = {
  eyebrow: string;
  title: string;
  description: string;
};

export function ReportSectionHeader({
  eyebrow,
  title,
  description,
}: ReportSectionHeaderProps) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <p className="eyebrow">{eyebrow}</p>
        <Separator className="max-w-16 flex-1 bg-border/45" />
      </div>
      <div className="flex flex-col gap-2">
        <h2 className="text-[1.45rem] font-semibold tracking-[-0.03em] text-foreground">
          {title}
        </h2>
        <p className="max-w-3xl text-sm leading-6 text-muted-foreground">{description}</p>
      </div>
    </div>
  );
}

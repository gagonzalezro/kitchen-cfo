import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "@/components/ui/card";
import { cn } from "@/lib/utils";

type MetricCardProps = {
  label: string;
  value: React.ReactNode;
  description: string;
  emphasis?: "default" | "primary" | "secondary";
};

export function MetricCard({
  label,
  value,
  description,
  emphasis = "default",
}: MetricCardProps) {
  return (
    <Card
      className={cn(
        "rounded-xl border-border/40 bg-card/50 shadow-none backdrop-blur-sm",
        emphasis === "primary" && "border-border/55 bg-card/65",
        emphasis === "secondary" && "border-border/30 bg-card/30",
      )}
    >
      <CardHeader className="gap-0 px-4 pb-0 pt-3.5">
        <CardDescription className="text-[0.65rem] font-medium uppercase tracking-[0.14em] text-muted-foreground/80">
          {label}
        </CardDescription>
      </CardHeader>
      <CardContent className="px-4 pb-3.5 pt-2">
        <div
          className={cn(
            "leading-none tracking-[-0.04em] text-foreground",
            emphasis === "primary"
              ? "text-2xl font-semibold"
              : emphasis === "secondary"
                ? "text-lg font-medium"
                : "text-xl font-semibold",
          )}
        >
          {value}
        </div>
        <p className="mt-1 text-xs leading-5 text-muted-foreground">
          {description}
        </p>
      </CardContent>
    </Card>
  );
}

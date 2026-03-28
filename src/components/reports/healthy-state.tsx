// Shared "healthy" indicator used by chef-panel and report-insight-lists.

export function HealthyState({
  icon: Icon,
  title,
  description,
}: {
  icon: React.ElementType;
  title: string;
  description: string;
}) {
  return (
    <div className="rounded-[1.2rem] border border-(--tone-success-border) bg-(--tone-success-bg)/60 px-4 py-4">
      <div className="flex items-start gap-3">
        <Icon className="mt-0.5 size-4 shrink-0 text-(--tone-success-foreground)" />
        <div>
          <p className="text-sm font-semibold text-(--tone-success-foreground)">
            {title}
          </p>
          <p className="mt-1 text-sm leading-6 text-(--tone-success-foreground)/82">
            {description}
          </p>
        </div>
      </div>
    </div>
  );
}

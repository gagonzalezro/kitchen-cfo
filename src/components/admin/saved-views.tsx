"use client";

import { Badge } from "@/components/ui/badge";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

type SavedViewOption<T extends string> = {
  value: T;
  label: string;
  description: string;
  count?: number;
};

type AdminSavedViewsProps<T extends string> = {
  value: T;
  onValueChange: (value: T) => void;
  options: Array<SavedViewOption<T>>;
  label?: string;
};

export function AdminSavedViews<T extends string>({
  value,
  onValueChange,
  options,
  label = "Views",
}: AdminSavedViewsProps<T>) {
  const activeOption = options.find((option) => option.value === value) ?? options[0];

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="flex items-center gap-2">
        <span className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
          {label}
        </span>
        {activeOption?.count !== undefined ? (
          <Badge variant="secondary" className="h-5 px-1.5 text-[0.65rem]">
            {activeOption.count}
          </Badge>
        ) : null}
      </div>

      <ToggleGroup
        type="single"
        value={value}
        onValueChange={(nextValue) => {
          if (nextValue) {
            onValueChange(nextValue as T);
          }
        }}
        variant="outline"
        size="sm"
        spacing={1}
        aria-label={label}
        className="flex w-full flex-wrap"
      >
        {options.map((option) => (
          <ToggleGroupItem key={option.value} value={option.value} className="gap-1.5">
            <span>{option.label}</span>
            {option.count !== undefined ? (
              <Badge variant="secondary" className="pointer-events-none h-5 px-1.5 text-[0.65rem]">
                {option.count}
              </Badge>
            ) : null}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>

      {activeOption ? (
        <p className="text-xs text-muted-foreground">{activeOption.description}</p>
      ) : null}
    </div>
  );
}

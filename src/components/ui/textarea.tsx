import * as React from "react"

import { cn } from "@/lib/utils"

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "flex min-h-20 w-full rounded-xl border border-input bg-background px-3 py-2.5 text-sm text-foreground shadow-xs transition-[border-color,box-shadow] duration-150 outline-none resize-none",
        "placeholder:text-muted-foreground/60",
        "hover:border-border",
        "focus-visible:border-primary/60 focus-visible:ring-3 focus-visible:ring-primary/20",
        "disabled:cursor-not-allowed disabled:opacity-50",
        "aria-invalid:border-destructive/60 aria-invalid:ring-2 aria-invalid:ring-destructive/20",
        className
      )}
      {...props}
    />
  )
}

export { Textarea }

"use client";

import { useRef, useState } from "react";
import { UploadCloud } from "lucide-react";
import { cn } from "@/lib/utils";

type FileDropzoneProps = {
  file: File | null;
  onSelect: (file: File | null | undefined) => void;
  accept?: string;
  capture?: "user" | "environment";
  title: string;
  hint: string;
  ariaLabel: string;
  className?: string;
};

export function FileDropzone({
  file,
  onSelect,
  accept,
  capture,
  title,
  hint,
  ariaLabel,
  className,
}: FileDropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);

  function openPicker() {
    inputRef.current?.click();
  }

  function handleDrop(event: React.DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setIsDragging(false);
    onSelect(event.dataTransfer.files[0]);
  }

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={ariaLabel}
      className={cn(
        "flex cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed px-6 py-8 text-center transition-colors",
        isDragging
          ? "border-primary/60 bg-primary/5"
          : file
            ? "border-border bg-secondary/50"
            : "border-border/70 bg-secondary/30 hover:border-border hover:bg-secondary/50",
        className
      )}
      onClick={openPicker}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          openPicker();
        }
      }}
      onDragOver={(event) => {
        event.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={handleDrop}
    >
      <div
        className={cn(
          "flex size-12 items-center justify-center rounded-xl",
          isDragging
            ? "bg-primary/10 text-primary"
            : "bg-secondary text-muted-foreground"
        )}
      >
        <UploadCloud />
      </div>

      {file ? (
        <div className="flex flex-col gap-1">
          <p className="text-sm font-semibold text-foreground">{file.name}</p>
          <p className="text-xs text-muted-foreground">
            {(file.size / 1024).toFixed(1)} KB
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-1">
          <p className="text-sm font-semibold text-foreground">{title}</p>
          <p className="text-xs text-muted-foreground">{hint}</p>
        </div>
      )}

      <input
        ref={inputRef}
        type="file"
        accept={accept}
        capture={capture}
        className="hidden"
        aria-label={ariaLabel}
        onChange={(event) => onSelect(event.target.files?.[0])}
      />
    </div>
  );
}

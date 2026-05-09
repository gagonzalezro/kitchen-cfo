"use client";

import { useCallback, useRef, useState } from "react";

export type BulkFileStatus =
  | "pending"
  | "uploading"
  | "success"
  | "error"
  | "duplicate";

export type BulkFileEntry = {
  file: File;
  status: BulkFileStatus;
  result?: Record<string, unknown>;
  error?: string;
};

/**
 * Hook for uploading multiple files sequentially to an existing endpoint.
 * Sends each file as multipart FormData with field name "file".
 */
export function useBulkUpload(endpoint: string) {
  const [entries, setEntries] = useState<BulkFileEntry[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const abortRef = useRef(false);

  const setFiles = useCallback((files: File[]) => {
    setEntries(files.map((file) => ({ file, status: "pending" })));
  }, []);

  const removeFile = useCallback((index: number) => {
    setEntries((prev) => prev.filter((_, i) => i !== index));
  }, []);

  const reset = useCallback(() => {
    abortRef.current = true;
    setEntries([]);
    setIsProcessing(false);
  }, []);

  const processAll = useCallback(async () => {
    abortRef.current = false;
    setIsProcessing(true);

    // Take a snapshot of current entries to iterate
    const snapshot = await new Promise<BulkFileEntry[]>((resolve) => {
      setEntries((prev) => {
        resolve(prev);
        return prev;
      });
    });

    for (let i = 0; i < snapshot.length; i++) {
      if (abortRef.current) break;

      const entry = snapshot[i];
      if (entry.status !== "pending") continue;

      // Mark uploading
      setEntries((prev) =>
        prev.map((e, idx) =>
          idx === i ? { ...e, status: "uploading" as const } : e,
        ),
      );

      try {
        const formData = new FormData();
        formData.append("file", entry.file);

        const res = await fetch(endpoint, {
          method: "POST",
          body: formData,
        });

        const data = await res
          .json()
          .catch(() => ({ error: `Server error (${res.status})` }));

        if (res.status === 409) {
          setEntries((prev) =>
            prev.map((e, idx) =>
              idx === i
                ? {
                    ...e,
                    status: "duplicate" as const,
                    error: data.message ?? "Duplicate file",
                    result: data,
                  }
                : e,
            ),
          );
        } else if (res.ok || res.status === 201) {
          setEntries((prev) =>
            prev.map((e, idx) =>
              idx === i
                ? { ...e, status: "success" as const, result: data }
                : e,
            ),
          );
        } else {
          setEntries((prev) =>
            prev.map((e, idx) =>
              idx === i
                ? {
                    ...e,
                    status: "error" as const,
                    error: data.error ?? "Upload failed",
                    result: data,
                  }
                : e,
            ),
          );
        }
      } catch {
        setEntries((prev) =>
          prev.map((e, idx) =>
            idx === i
              ? { ...e, status: "error" as const, error: "Network error" }
              : e,
          ),
        );
      }
    }

    setIsProcessing(false);
  }, [endpoint]);

  const stats = {
    total: entries.length,
    pending: entries.filter((e) => e.status === "pending").length,
    success: entries.filter((e) => e.status === "success").length,
    error: entries.filter((e) => e.status === "error").length,
    duplicate: entries.filter((e) => e.status === "duplicate").length,
    uploading: entries.filter((e) => e.status === "uploading").length,
  };

  return {
    entries,
    isProcessing,
    stats,
    setFiles,
    removeFile,
    processAll,
    reset,
  };
}

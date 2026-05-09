"use client";

import { useEffect, useState } from "react";

type LocalAiAvailabilityState = {
  available: boolean;
  checking: boolean;
  error: string | null;
};

const DEFAULT_UNAVAILABLE_MESSAGE =
  "Local AI is unavailable right now. Deterministic data remains available.";

export function useLocalAiAvailability(
  shouldCheck: boolean,
): LocalAiAvailabilityState {
  const [state, setState] = useState<LocalAiAvailabilityState>({
    available: false,
    checking: false,
    error: null,
  });

  useEffect(() => {
    if (!shouldCheck) return;

    let cancelled = false;

    async function loadAvailability() {
      setState((current) => ({ ...current, checking: true }));

      try {
        const response = await fetch("/api/ai/local", { cache: "no-store" });
        const payload = (await response.json()) as {
          available?: boolean;
          error?: string | null;
        };

        if (cancelled) return;

        setState({
          available: payload.available === true,
          checking: false,
          error:
            payload.available === true
              ? null
              : payload.error ?? DEFAULT_UNAVAILABLE_MESSAGE,
        });
      } catch {
        if (cancelled) return;

        setState({
          available: false,
          checking: false,
          error: DEFAULT_UNAVAILABLE_MESSAGE,
        });
      }
    }

    void loadAvailability();

    return () => {
      cancelled = true;
    };
  }, [shouldCheck]);

  if (!shouldCheck) {
    return {
      available: false,
      checking: false,
      error: null,
    };
  }

  return state;
}

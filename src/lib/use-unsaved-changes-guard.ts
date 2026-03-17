"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type UseUnsavedChangesGuardOptions = {
  isDirty: boolean;
  onNavigate?: (href: string) => void;
};

export function useUnsavedChangesGuard({
  isDirty,
  onNavigate,
}: UseUnsavedChangesGuardOptions) {
  const pendingActionRef = useRef<null | (() => void)>(null);
  const [dialogOpen, setDialogOpen] = useState(false);

  useEffect(() => {
    if (!isDirty) return;

    function handleBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = "";
    }

    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, [isDirty]);

  useEffect(() => {
    if (!isDirty || !onNavigate) return;
    const navigate = onNavigate;

    function handleDocumentClick(event: MouseEvent) {
      if (event.defaultPrevented) return;
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
        return;
      }

      const target = event.target;
      if (!(target instanceof Element)) return;

      const anchor = target.closest("a[href]");
      if (!(anchor instanceof HTMLAnchorElement)) return;
      if (anchor.target === "_blank" || anchor.hasAttribute("download")) return;

      const url = new URL(anchor.href, window.location.href);
      if (url.origin !== window.location.origin) return;

      const nextHref = `${url.pathname}${url.search}${url.hash}`;
      const currentHref = `${window.location.pathname}${window.location.search}${window.location.hash}`;

      if (nextHref === currentHref) return;

      event.preventDefault();
      pendingActionRef.current = () => navigate(nextHref);
      setDialogOpen(true);
    }

    document.addEventListener("click", handleDocumentClick, true);
    return () => {
      document.removeEventListener("click", handleDocumentClick, true);
    };
  }, [isDirty, onNavigate]);

  const requestDiscard = useCallback(
    (action: () => void) => {
      if (!isDirty) {
        action();
        return;
      }

      pendingActionRef.current = action;
      setDialogOpen(true);
    },
    [isDirty]
  );

  const cancelDiscard = useCallback(() => {
    pendingActionRef.current = null;
    setDialogOpen(false);
  }, []);

  const confirmDiscard = useCallback(() => {
    const action = pendingActionRef.current;
    pendingActionRef.current = null;
    setDialogOpen(false);
    action?.();
  }, []);

  return {
    dialogOpen,
    requestDiscard,
    cancelDiscard,
    confirmDiscard,
  };
}

"use client";

import { useCallback, useEffect, useRef } from "react";

/**
 * Where focus goes back to when a dialog or sheet that has no trigger of its own closes (one opened
 * through its `open` prop): the control that had focus before it opened. Recorded while it is
 * closed, from every focus change outside a dialog, so content that takes focus as it mounts (an
 * `autoFocus` field) is never mistaken for the opener. Pass the result as `onCloseAutoFocus`. When
 * the opener has left the page, Radix's own close behaviour stands.
 *
 * @internal
 */
export function useReturnFocus(open: boolean): (event: Event) => void {
  const opener = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (open || typeof document === "undefined") return;
    const insideDialog = (el: Element) =>
      el.closest('[role="dialog"], [role="alertdialog"]') !== null;
    const active = document.activeElement;
    if (
      active instanceof HTMLElement &&
      active !== document.body &&
      !insideDialog(active)
    )
      opener.current = active;
    const onFocus = (event: FocusEvent) => {
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        target !== document.body &&
        !insideDialog(target)
      )
        opener.current = target;
    };
    document.addEventListener("focusin", onFocus, true);
    return () => document.removeEventListener("focusin", onFocus, true);
  }, [open]);
  return useCallback((event: Event) => {
    const target = opener.current;
    if (target?.isConnected) {
      event.preventDefault();
      target.focus();
    }
  }, []);
}

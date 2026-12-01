"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  type RefObject,
} from "react";

/**
 * Where focus goes back to when a dialog or sheet that has no trigger of its own closes (one opened
 * through its `open` prop): the control that had focus before it opened. Radix's modal content
 * would focus its trigger, and with none focus falls to the page.
 *
 * The opener is the last control focused outside this dialog's own content: recorded on mount
 * (a dialog that mounts open, as `useConfirm`'s does for each request) and on every focus change
 * while it's closed. Controls inside another dialog count, so a confirm asked from a button in a
 * peek or a panel goes back to that button, inside the dialog still open; content that takes
 * focus as it mounts (an `autoFocus` field) is this dialog's own and never mistaken for the
 * opener. Pass the result as `onCloseAutoFocus`. When the opener has left the page, Radix's own
 * close behaviour stands.
 *
 * @internal
 */
export function useReturnFocus(
  open: boolean,
  content: RefObject<HTMLElement | null>,
): (event: Event) => void {
  const opener = useRef<HTMLElement | null>(null);
  const record = useCallback(
    (el: EventTarget | Element | null) => {
      if (typeof document === "undefined") return;
      if (!(el instanceof HTMLElement) || el === document.body) return;
      if (content.current?.contains(el)) return;
      opener.current = el;
    },
    [content],
  );
  // On mount, before Radix moves focus in (its focus scope does that in a passive effect).
  useLayoutEffect(() => {
    if (typeof document !== "undefined") record(document.activeElement);
  }, [record]);
  useEffect(() => {
    if (open || typeof document === "undefined") return;
    record(document.activeElement);
    const onFocus = (event: FocusEvent) => record(event.target);
    document.addEventListener("focusin", onFocus, true);
    return () => document.removeEventListener("focusin", onFocus, true);
  }, [open, record]);
  return useCallback((event: Event) => {
    const target = opener.current;
    if (target?.isConnected) {
      event.preventDefault();
      target.focus();
    }
  }, []);
}

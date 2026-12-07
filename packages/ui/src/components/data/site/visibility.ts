"use client";

import { useCallback, useEffect, useState } from "react";
import type { SiteList, SiteVisibility } from "@marktiderman/genesis-core/resource-view";

const STORAGE_KEY = "genesis:site-visibility";
const EVENT = "genesis:site-visibility";

const read = (): SiteVisibility => {
  try {
    const raw = typeof localStorage === "undefined" ? null : localStorage.getItem(STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as SiteVisibility) : {};
  } catch {
    return {};
  }
};

/**
 * An admin's Site contents choices kept in this browser: the fallback `SiteContents` uses when the
 * app keeps none of its own, shared with `SiteSettings` and `ListSettings` on other pages. An app
 * that keeps them for everyone (a tenant setting) passes `visibility` and `onVisibilityChange` instead.
 *
 * @stability Beta
 */
export function useStoredSiteVisibility(): [SiteVisibility, (next: SiteVisibility) => void] {
  const [value, setValue] = useState<SiteVisibility>({});
  useEffect(() => {
    setValue(read());
    const sync = () => setValue(read());
    window.addEventListener(EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);
  const set = useCallback((next: SiteVisibility) => {
    setValue(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Private mode: kept for this visit only.
    }
    window.dispatchEvent(new Event(EVENT));
  }, []);
  return [value, set];
}

/**
 * One list hidden or shown: back to the code's own choice (no entry) when that's what the admin
 * picks, so a later change to `defineSite` still reaches it.
 */
export function toggleSiteVisibility(visibility: SiteVisibility, list: Pick<SiteList, "id">, hide: boolean, codeHidden: boolean): SiteVisibility {
  const next: Record<string, boolean> = { ...visibility };
  if (hide === codeHidden) delete next[list.id];
  else next[list.id] = hide;
  return next;
}

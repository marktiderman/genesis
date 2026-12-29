// The crafted layer as a page reads it: what genesisRegistry()'s `virtual:genesis/site` served, kept
// current across every page after a save. An app makes its hook once from that module:
//
//   import { siteDefinition, setListsHidden } from "virtual:genesis/site";
//   export const useSite = createSiteStore(siteDefinition, setListsHidden);
//
// and a page passes `site` and `save` to SiteContents (`onHiddenChange`) and ListSettings.
import { useSyncExternalStore } from "react";
import type { SiteDefinition } from "@marktiderman/genesis-core/resource-view";

/** Turn lists off (`true`), on (`false`) or back to their default (`null`). */
export type SiteHiddenChanges = Record<string, boolean | null>;

export interface SiteStore {
  /** The crafted layer now. */
  site: SiteDefinition;
  /** Save visibility changes (null where nothing can save them: a production build). */
  save: ((changes: SiteHiddenChanges) => Promise<void>) | null;
}

/** A hook over the crafted layer and its save, shared by every page that calls it. */
export function createSiteStore(initial: SiteDefinition, setListsHidden: ((changes: SiteHiddenChanges) => Promise<SiteDefinition>) | null): () => SiteStore {
  let current = initial;
  const listeners = new Set<() => void>();
  const subscribe = (fn: () => void) => {
    listeners.add(fn);
    return () => void listeners.delete(fn);
  };
  const read = () => current;
  const save = setListsHidden
    ? async (changes: SiteHiddenChanges) => {
        current = await setListsHidden(changes);
        for (const fn of listeners) fn();
      }
    : null;
  return function useSite(): SiteStore {
    const site = useSyncExternalStore(subscribe, read, read);
    return { site, save };
  };
}

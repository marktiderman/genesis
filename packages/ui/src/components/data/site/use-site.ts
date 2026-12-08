// The site as a page reads it: loaded once from genesisRegistry()'s `virtual:genesis/site` (the dev
// server in `vite dev`, the app's admin-only route in a build: never the bundle), kept current
// across every page after a save. An app makes its hook once from that module:
//
//   import { loadSite, setListsHidden } from "virtual:genesis/site";
//   export const useSite = createSiteStore(loadSite, setListsHidden);
//
// and a page passes `manifest`, `site` and `save` to SiteContents, SiteSettings and SiteListPage.
import { useEffect, useSyncExternalStore } from "react";
import type { SiteBundle, SiteDefinition, SiteManifest } from "@marktiderman/genesis-core/resource-view";

/** Turn lists off (`true`), on (`false`) or back to their default (`null`). */
export type SiteHiddenChanges = Record<string, boolean | null>;

export interface SiteStore {
  /** The generated manifest; `null` until it has loaded, or when it couldn't (`error`). */
  manifest: SiteManifest | null;
  /** The crafted layer now. */
  site: SiteDefinition;
  /** Save visibility changes (null where nothing can save them: a build). */
  save: ((changes: SiteHiddenChanges) => Promise<void>) | null;
  /** Why the site didn't load (not an admin, no server route), or null. */
  error: string | null;
  /** Load it again (after signing in, say). */
  reload: () => void;
}

export interface SiteStoreOptions {
  /** The fetch `loadSite` uses: one that adds the app's credentials when they aren't cookies (a bearer token). */
  fetch?: typeof fetch;
}

type Loader = (init?: { fetch?: typeof fetch }) => Promise<SiteBundle>;
type Saver = ((changes: SiteHiddenChanges) => Promise<SiteDefinition>) | null;
type State = { manifest: SiteManifest | null; site: SiteDefinition; error: string | null };

/** A hook over the site, loaded once and shared by every page that calls it. */
export function createSiteStore(loadSite: Loader, setListsHidden: Saver, options: SiteStoreOptions = {}): () => SiteStore {
  let state: State = { manifest: null, site: {}, error: null };
  let loading: Promise<void> | null = null;
  const listeners = new Set<() => void>();
  const set = (next: State) => {
    state = next;
    for (const fn of listeners) fn();
  };
  const subscribe = (fn: () => void) => {
    listeners.add(fn);
    return () => void listeners.delete(fn);
  };
  const read = () => state;
  const load = (again = false) => {
    if (loading && !again) return;
    loading = loadSite(options.fetch ? { fetch: options.fetch } : undefined).then(
      (bundle) => set({ manifest: bundle.manifest, site: bundle.site ?? {}, error: null }),
      (err: unknown) => set({ ...state, error: err instanceof Error ? err.message : String(err) }),
    );
  };
  const reload = () => load(true);
  const save = setListsHidden
    ? async (changes: SiteHiddenChanges) => {
        const site = await setListsHidden(changes);
        set({ ...state, site });
      }
    : null;
  return function useSite(): SiteStore {
    useEffect(() => load(), []);
    const now = useSyncExternalStore(subscribe, read, read);
    return { ...now, save, reload };
  };
}

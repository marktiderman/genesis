"use client";

// The palette's actions (ADR 0030, point 4): the screens on show register the actions they offer,
// and CommandPalette lists them beside its own commands. An action on nothing (`target: "none"`)
// is offered while its screen is mounted; one on a record (`"one"`) only while a screen shows that
// record. Each runs through the screen's own runner, so it asks, refreshes and reports the way the
// screen's own buttons do.

import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useSyncExternalStore, type ReactNode } from "react";
import { ActionRegistry, type AnyActionDefinition, type ResolvedAvailability } from "@marktiderman/genesis-core/actions";
import type { CommandPaletteItem } from "./command-palette";

/**
 * What a screen offers the palette while it's mounted: its actions, the record it shows (for its
 * `one` actions), and how it runs them.
 *
 * @stability Beta
 */
export interface ActionSource {
  readonly actions: readonly AnyActionDefinition[];
  /** The record the screen shows, for its `one` actions. Without it, only `none` actions are offered. */
  readonly target?: { readonly item: unknown } | undefined;
  /** Whether an action is offered for the target: the screen's runner's answer. */
  readonly availability: (action: AnyActionDefinition, target?: unknown) => ResolvedAvailability;
  /** Runs it the screen's way: input, confirm, run once, refresh, report. */
  readonly run: (action: AnyActionDefinition, target?: unknown) => unknown;
  /** The palette group. Default "Actions". */
  readonly group?: string | undefined;
}

interface ActionsStore {
  readonly registry: ActionRegistry;
  register(source: ActionSource): () => void;
  subscribe(listener: () => void): () => void;
  snapshot(): readonly ActionSource[];
}

function createActionsStore(registry: ActionRegistry): ActionsStore {
  let sources: readonly ActionSource[] = [];
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((l) => l());
  return {
    registry,
    register(source) {
      // Each action by itself: an id another screen holds under another definition (two lists of
      // one resource) stays the first one's in the registry, and the palette lists the id once.
      const taken: (() => void)[] = [];
      for (const a of source.actions) {
        try {
          taken.push(registry.register(a));
        } catch {
          // Another mounted screen registered this id first: by ADR 0030 one id is one action, so its copy answers.
        }
      }
      sources = [...sources, source];
      notify();
      let done = false;
      return () => {
        if (done) return;
        done = true;
        for (const t of taken) t();
        sources = sources.filter((s) => s !== source);
        notify();
      };
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    snapshot: () => sources,
  };
}

const ActionsContext = createContext<ActionsStore | null>(null);
const NONE: readonly ActionSource[] = [];

/**
 * Where the palette finds the actions the screens on show offer: mount it once, around the app
 * shell and its CommandPalette. ResourceView and RecordView register their actions inside it with
 * no screen code; `useRegisterActions` does the same for a screen of your own.
 *
 * @stability Beta
 */
export function ActionsProvider({ registry, children }: { registry?: ActionRegistry; children?: ReactNode }) {
  const store = useMemo(() => createActionsStore(registry ?? new ActionRegistry()), [registry]);
  return <ActionsContext.Provider value={store}>{children}</ActionsContext.Provider>;
}

/** The registry of the actions on show, by id (`get("tasks.archive")`), for a keyboard shortcut. Null outside an ActionsProvider. @stability Beta */
export function useActionRegistry(): ActionRegistry | null {
  return useContext(ActionsContext)?.registry ?? null;
}

/**
 * Offer actions to the palette while this component is mounted. Pass a memoised list: the source
 * is registered again when `actions` or the target's item changes, and `run` and `availability`
 * are read when the palette asks. Does nothing outside an ActionsProvider.
 *
 * @stability Beta
 */
export function useRegisterActions(source: ActionSource | null): void {
  const store = useContext(ActionsContext);
  const latest = useRef(source);
  useLayoutEffect(() => {
    latest.current = source;
  });
  const actions = source?.actions;
  const hasTarget = source?.target !== undefined;
  const item = source?.target?.item;
  const group = source?.group;
  useEffect(() => {
    if (!store || !actions || actions.length === 0) return;
    return store.register({
      actions,
      ...(hasTarget ? { target: { item } } : {}),
      ...(group ? { group } : {}),
      availability: (a, t) => latest.current?.availability(a, t) ?? { state: "hidden" },
      run: (a, t) => latest.current?.run(a, t),
    });
  }, [store, actions, hasTarget, item, group]);
}

/**
 * The actions on show as palette commands: `none` actions always, `one` actions on the record a
 * screen shows; hidden ones left out, refused ones disabled with their reason. CommandPalette adds
 * them itself; use this for a palette of your own.
 *
 * @stability Beta
 */
export function useActionCommands(): CommandPaletteItem[] {
  const store = useContext(ActionsContext);
  const sources = useSyncExternalStore(store?.subscribe ?? noSubscribe, store?.snapshot ?? noSources, store?.snapshot ?? noSources);
  // Asked on each render (the palette renders as it opens), so a guard reads the viewer as it is now.
  {
    const out: CommandPaletteItem[] = [];
    const seen = new Set<string>();
    for (const source of sources) {
      for (const action of source.actions) {
        if (action.target === "many") continue;
        if (action.target === "one" && !source.target) continue;
        if (seen.has(action.id)) continue;
        const target = action.target === "one" ? source.target!.item : undefined;
        const offered = source.availability(action, target);
        if (offered.state === "hidden") continue;
        seen.add(action.id);
        out.push({
          id: action.id,
          label: action.label,
          group: source.group ?? "Actions",
          ...(action.shortcut ? { shortcut: action.shortcut } : {}),
          ...(offered.state === "disabled" ? { disabled: true, description: offered.reason } : action.description ? { description: action.description } : {}),
          onSelect: () => void source.run(action, target),
        });
      }
    }
    return out;
  }
}

const noSubscribe = () => () => undefined;
const noSources = () => NONE;

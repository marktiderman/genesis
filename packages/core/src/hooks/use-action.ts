import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useOptionalDataProvider } from "../provider/context";
import { useViewer } from "./viewer-scope";
import {
  createActionRunner,
  type ActionEvent,
  type ActionInputOf,
  type ActionResult,
  type ActionResultOf,
  type ActionRunParams,
  type ActionTargetOfDefinition,
  type AnyActionDefinition,
  type ConfirmSpec,
  type ResolvedAvailability,
} from "../actions/index";

/** What `useAction` gives, typed by the definition. @stability Beta */
export interface UseActionResult<TResult = unknown, TTarget = unknown, TInput = unknown, TParams extends unknown[] = [target?: TTarget, input?: TInput]> {
  /** Runs it on a target (with its input): availability, input check, confirm, run once, invalidate. Never throws. */
  run: (...params: TParams) => Promise<ActionResult<TResult>>;
  /** True while a run started here is going. */
  pending: boolean;
  /** Whether it's offered for a target: enabled, disabled with its reason, or hidden. */
  availability: (target?: TTarget) => ResolvedAvailability;
  /** The last run's result, until the next one starts. */
  last: ActionResult<TResult> | null;
}

/**
 * Run one action from a drawer, a wizard or a button (ADR 0030): the same runner as the row menu,
 * with the app's provider, viewer and query client. Pass `confirm` (genesis-ui's `useConfirm`, the
 * system alert on the phone): an action that declares `confirm` fails closed without it (it doesn't run).
 *
 * The run-once guard (a second press with the same target and input gets the first run's promise)
 * belongs to this hook: two `useAction`s for the same action, or a hook and a list's runner, each keep
 * their own. To guard across them, share one `createActionRunner` and call its `run`.
 *
 * ```tsx
 * const { confirm, dialog } = useConfirm();
 * const remove = useAction(removeMembers, { confirm: (s) => confirm({ title: s.title, description: s.body, confirmLabel: s.confirmLabel ?? "Remove" }) });
 * <>
 *   {dialog}
 *   <Button loading={remove.pending} onClick={() => remove.run(selected)}>Remove</Button>
 * </>
 * ```
 *
 * @stability Beta
 */
export function useAction<A extends AnyActionDefinition>(
  action: A,
  options: { confirm?: (spec: ConfirmSpec, action: AnyActionDefinition) => Promise<boolean>; onActionEvent?: (event: ActionEvent) => void } = {},
): UseActionResult<ActionResultOf<A>, ActionTargetOfDefinition<A>, ActionInputOf<A>, ActionRunParams<A>> {
  const queryClient = useQueryClient();
  const provider = useOptionalDataProvider();
  const viewer = useViewer();
  // The newest callbacks, read when a run starts, so the runner (and its once-per-target guard) lives
  // as long as the screen. Written after commit, never during render: a render React discards must
  // not leave its callbacks behind.
  const latest = useRef(options);
  useLayoutEffect(() => {
    latest.current = options;
  });
  const runner = useMemo(
    () =>
      createActionRunner({
        provider,
        viewer,
        // Fail closed: with no confirm from the screen, an action that asks first doesn't run.
        confirm: (spec, a) => {
          const ask = latest.current.confirm;
          if (!ask) return Promise.reject(new Error(`"${a.label}" asks before it runs, and this screen passed useAction no confirm.`));
          return ask(spec, a);
        },
        invalidate: (key) => queryClient.invalidateQueries({ queryKey: [...key] }),
        onActionEvent: (event) => latest.current.onActionEvent?.(event),
      }),
    [provider, viewer, queryClient],
  );
  const [pending, setPending] = useState(0);
  const [last, setLast] = useState<ActionResult<ActionResultOf<A>> | null>(null);
  // The newest run started here: an older one finishing later doesn't overwrite `last`. A new
  // action (or runner) starts over, so a run of the one before never lands in this one's `last`.
  const newest = useRef(0);
  // Only another action (by id) or runner starts over: not the mount (a run a child started while
  // mounting keeps its result), not Strict Mode's second setup, and not an action a screen builds
  // inline on each render.
  const bound = useRef({ runner, id: action.id });
  useEffect(() => {
    if (bound.current.runner === runner && bound.current.id === action.id) return;
    bound.current = { runner, id: action.id };
    newest.current += 1;
    setLast(null);
  }, [runner, action.id]);
  const run = useCallback(
    async (...params: ActionRunParams<A>) => {
      const mine = ++newest.current;
      setPending((n) => n + 1);
      setLast(null);
      try {
        const result = await runner.run(action, ...params);
        if (mine === newest.current) setLast(result);
        return result;
      } finally {
        setPending((n) => n - 1);
      }
    },
    [runner, action],
  );
  const availability = useCallback((target?: ActionTargetOfDefinition<A>) => runner.availability(action, target), [runner, action]);
  return { run, pending: pending > 0, availability, last };
}

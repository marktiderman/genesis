import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useOptionalDataProvider } from "../provider/context";
import { useViewer } from "./viewer-scope";
import { createActionRunner, type ActionEvent, type ActionResult, type AnyActionDefinition, type ConfirmSpec, type ResolvedAvailability } from "../actions/index";

/** What `useAction` gives. @stability Beta */
export interface UseActionResult<TResult = unknown> {
  /** Runs it on a target (with its input): availability, confirm, run once, invalidate. Never throws. */
  run: (target?: unknown, input?: unknown) => Promise<ActionResult<TResult>>;
  /** True while a run started here is going. */
  pending: boolean;
  /** Whether it's offered for a target: enabled, disabled with its reason, or hidden. */
  availability: (target?: unknown) => ResolvedAvailability;
  /** The last run's result, until the next one starts. */
  last: ActionResult<TResult> | null;
}

/**
 * Run one action from a drawer, a wizard or a button (ADR 0030): the same runner as the row menu,
 * with the app's provider, viewer and query client. Pass `confirm` (genesis-ui's `useConfirm`, the
 * system alert on the phone): an action that declares `confirm` fails closed without it (it doesn't run).
 *
 * ```tsx
 * const { confirm, dialog } = useConfirm();
 * const remove = useAction(removeMembers, { confirm: (s) => confirm({ title: s.title, description: s.body, confirmLabel: s.confirmLabel ?? "Remove" }) });
 * <Button loading={remove.pending} onClick={() => remove.run(selected)}>Remove</Button>
 * ```
 *
 * @stability Beta
 */
export function useAction<TResult = unknown>(
  action: AnyActionDefinition,
  options: { confirm?: (spec: ConfirmSpec, action: AnyActionDefinition) => Promise<boolean>; onActionEvent?: (event: ActionEvent) => void } = {},
): UseActionResult<TResult> {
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
  const [last, setLast] = useState<ActionResult<TResult> | null>(null);
  // The newest run started here: an older one finishing later doesn't overwrite `last`.
  const newest = useRef(0);
  const run = useCallback(
    async (target?: unknown, input?: unknown) => {
      const mine = ++newest.current;
      setPending((n) => n + 1);
      setLast(null);
      try {
        const result = await runner.run<TResult>(action, target, input);
        if (mine === newest.current) setLast(result);
        return result;
      } finally {
        setPending((n) => n - 1);
      }
    },
    [runner, action],
  );
  const availability = useCallback((target?: unknown) => runner.availability(action, target), [runner, action]);
  return { run, pending: pending > 0, availability, last };
}

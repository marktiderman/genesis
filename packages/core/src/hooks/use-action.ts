import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo, useRef, useState } from "react";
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
 * system alert on the phone) to ask before a destructive run; without it nothing is asked.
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
  // The newest callbacks, read when a run starts, so the runner (and its once-per-target guard) lives as long as the screen.
  const latest = useRef(options);
  latest.current = options;
  const runner = useMemo(
    () =>
      createActionRunner({
        provider,
        viewer,
        confirm: (spec, a) => (latest.current.confirm ? latest.current.confirm(spec, a) : Promise.resolve(true)),
        invalidate: (key) => queryClient.invalidateQueries({ queryKey: [...key] }),
        onActionEvent: (event) => latest.current.onActionEvent?.(event),
      }),
    [provider, viewer, queryClient],
  );
  const [pending, setPending] = useState(0);
  const [last, setLast] = useState<ActionResult<TResult> | null>(null);
  const run = useCallback(
    async (target?: unknown, input?: unknown) => {
      setPending((n) => n + 1);
      setLast(null);
      try {
        const result = await runner.run<TResult>(action, target, input);
        setLast(result);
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

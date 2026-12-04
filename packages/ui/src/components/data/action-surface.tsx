"use client";

// Declared actions on the web (ADR 0030, stage b): one runner per surface (a list, a record page),
// wired to the app's provider, viewer and query client, asking with useConfirm, taking an
// action's input through its own `form`, and showing a bulk run's outcome item by item.

import { useCallback, useLayoutEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useOptionalDataProvider, useViewer } from "@marktiderman/genesis-core";
import {
  createActionRunner,
  type ActionEvent,
  type ActionResult,
  type ActionRunner,
  type AnyActionDefinition,
  type ConfirmSpec,
  type ItemOutcome,
  type ResolvedAvailability,
} from "@marktiderman/genesis-core/actions";
import { Button } from "../ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "../ui/dialog";
import { toast } from "../ui/sonner";
import { VisuallyHidden } from "../ui/visually-hidden";
import { useConfirm } from "../patterns/confirm-dialog";
import { OutcomeList, outcomeCounts } from "../patterns/outcome-list";
import { fillMessage, useUiMessages } from "../../messages";

/**
 * What an action's own dialog gets (`defineAction({ form })`): the action, its target, and how to
 * answer. `submit(input)` runs the action with that input (the runner checks it against the
 * action's `input` schema first); `cancel()` runs nothing.
 *
 * @stability Beta
 */
export interface ActionFormProps<TTarget = unknown, TInput = unknown> {
  action: AnyActionDefinition;
  target: TTarget;
  submit: (input: TInput) => void;
  cancel: () => void;
}

/** A React component, as an action's `form` holds it (a function, or a memo or forwardRef object). */
function formOf(action: AnyActionDefinition): ComponentType<ActionFormProps> | undefined {
  const form = action.form as unknown;
  if (typeof form === "function") return form as ComponentType<ActionFormProps>;
  if (form && typeof form === "object" && "$$typeof" in form) return form as ComponentType<ActionFormProps>;
  return undefined;
}

/**
 * Whether a surface can offer this action: one that takes input needs a way to ask for it, its
 * own `form`. An `input` schema without a form is run from code (`useAction`), not offered on a
 * button: the generated dialog is planned (ADR 0030, stage b).
 *
 * @stability Beta
 */
export function canOfferAction(action: AnyActionDefinition): boolean {
  return action.input === undefined || formOf(action) !== undefined;
}

/**
 * A runner for one surface: the app's provider, viewer and query client, with the confirm the
 * surface gives (read when a run asks, so the runner and its run-once guard live as long as the
 * surface).
 */
export function useSurfaceRunner(
  confirm: (spec: ConfirmSpec, action: AnyActionDefinition) => Promise<boolean>,
  options: { onActionEvent?: ((event: ActionEvent) => void) | undefined; messageOf?: ((error: unknown) => string) | undefined } = {},
): ActionRunner {
  const queryClient = useQueryClient();
  const provider = useOptionalDataProvider();
  const viewer = useViewer();
  const latest = useRef({ confirm, ...options });
  useLayoutEffect(() => {
    latest.current = { confirm, ...options };
  });
  return useMemo(
    () =>
      createActionRunner({
        provider,
        viewer,
        confirm: (spec, a) => latest.current.confirm(spec, a),
        invalidate: (key) => queryClient.invalidateQueries({ queryKey: [...key] }),
        onActionEvent: (event) => latest.current.onActionEvent?.(event),
        messageOf: (error) => (latest.current.messageOf ? latest.current.messageOf(error) : error instanceof Error && error.message ? error.message : String(error)),
      }),
    [provider, viewer, queryClient],
  );
}

/** A bulk run's outcome, shown item by item. */
export function OutcomeDialog({ outcome, onClose, testID = "action-outcome" }: { outcome: { label: string; items: readonly ItemOutcome[] } | null; onClose: () => void; testID?: string }) {
  const m = useUiMessages();
  return (
    <Dialog open={outcome !== null} onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent data-testid={`${testID}-dialog`}>
        <DialogHeader>
          <DialogTitle>{outcome?.label ?? ""}</DialogTitle>
          <VisuallyHidden asChild>
            <DialogDescription>{outcome ? fillMessage(m.outcome.done, { count: outcomeCounts(outcome.items).done, verb: m.actions.doneVerb }) : ""}</DialogDescription>
          </VisuallyHidden>
        </DialogHeader>
        {outcome ? <OutcomeList verb={m.actions.doneVerb} items={outcome.items} testID={testID} /> : null}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} data-testid={`${testID}-close`}>
            {m.common.close}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * What `useActionSurface` gives: its runner, a `run` that asks for input, confirms, runs and
 * reports, and the dialogs to render once.
 *
 * @stability Beta
 */
export interface ActionSurface {
  runner: ActionRunner;
  /**
   * Runs an action the surface's way: its `form` for input (when it has one), then the runner
   * (availability, the input's schema, confirm, run once, invalidate), then the result: a failure
   * as an error toast, a bulk run's items in an outcome list when any weren't done, the action's
   * `success` words as a toast. Never throws.
   */
  run: (action: AnyActionDefinition, target?: unknown) => Promise<ActionResult>;
  availability: (action: AnyActionDefinition, target?: unknown) => ResolvedAvailability;
  /** Whether a run of this action (without one: of any action) started here is going. */
  pending: (action?: AnyActionDefinition) => boolean;
  /** The confirm, input and outcome dialogs: render once, beside the surface. */
  dialogs: ReactNode;
}

const CANCELLED = Symbol("cancelled");

/** What `useActionSurface` takes. @stability Beta */
export interface ActionSurfaceOptions {
  /** Each run's steps, for the app's analytics. */
  onActionEvent?: ((event: ActionEvent) => void) | undefined;
  /** The words for a failure. Default the error's own message. */
  messageOf?: ((error: unknown) => string) | undefined;
  /** Show a failure the surface's own way (inline, say) in place of the error toast. */
  onFailed?: ((result: Extract<ActionResult, { status: "failed" }>, action: AnyActionDefinition) => void) | undefined;
  /** Names the dialogs' parts: `<testID>-confirm`, `-input-dialog`, `-outcome`. Default `action`. */
  testID?: string | undefined;
}

/**
 * Declared actions on a surface of your own (ADR 0030): a toolbar, a drawer, a page header.
 * ResourceView and RecordView use it for their `actions`; the runner is core's
 * `createActionRunner`, so it behaves as `useAction` does, with genesis-ui's confirm, an action's
 * `form` for input, and per-item outcomes.
 *
 * ```tsx
 * const surface = useActionSurface();
 * <>
 *   <Button onClick={() => surface.run(closeQuarter)}>{closeQuarter.label}</Button>
 *   {surface.dialogs}
 * </>
 * ```
 *
 * @stability Beta
 */
export function useActionSurface(options: ActionSurfaceOptions = {}): ActionSurface {
  const m = useUiMessages();
  const testID = options.testID ?? "action";
  const { confirm, dialog } = useConfirm({ testID });
  const latestFailed = useRef(options.onFailed);
  useLayoutEffect(() => {
    latestFailed.current = options.onFailed;
  });
  const ask = useCallback(
    (spec: ConfirmSpec, action: AnyActionDefinition) =>
      confirm({
        title: spec.title,
        ...((spec.body ?? action.description) ? { description: spec.body ?? action.description } : {}),
        confirmLabel: spec.confirmLabel ?? action.label,
        tone: action.tone === "destructive" ? "destructive" : "default",
      }),
    [confirm],
  );
  const runner = useSurfaceRunner(ask, { onActionEvent: options.onActionEvent, messageOf: options.messageOf });
  const [asking, setAsking] = useState<{ action: AnyActionDefinition; target: unknown; answer: (input: unknown) => void } | null>(null);
  const [outcome, setOutcome] = useState<{ label: string; items: readonly ItemOutcome[] } | null>(null);
  const [running, setRunning] = useState<ReadonlyMap<string, number>>(new Map());
  const count = useCallback((id: string, step: number) => {
    setRunning((now) => {
      const next = new Map(now);
      const n = (next.get(id) ?? 0) + step;
      if (n > 0) next.set(id, n);
      else next.delete(id);
      return next;
    });
  }, []);

  const run = useCallback(
    async (action: AnyActionDefinition, target?: unknown): Promise<ActionResult> => {
      const offered = runner.availability(action, target);
      if (offered.state !== "enabled") return { status: "unavailable", ...(offered.state === "disabled" ? { reason: offered.reason } : {}) };
      let input: unknown;
      const Form = formOf(action);
      if (Form) {
        input = await new Promise<unknown>((resolve) => setAsking({ action, target, answer: resolve }));
        setAsking(null);
        if (input === CANCELLED) return { status: "cancelled" };
      } else if (action.input !== undefined) {
        return { status: "unavailable", reason: `"${action.label}" takes input, and has no form to ask for it.` };
      }
      count(action.id, 1);
      let result: ActionResult;
      try {
        result = await runner.run(action, target, input);
      } finally {
        count(action.id, -1);
      }
      if (result.status === "failed") {
        if (latestFailed.current) latestFailed.current(result, action);
        else toast.error(result.message);
      } else if (result.status === "done") {
        if (result.outcomes && (result.failedCount ?? 0) > 0) setOutcome({ label: action.label, items: result.outcomes });
        else if (result.message) toast.success(result.message);
        else if (result.outcomes) toast.success(fillMessage(m.bulk.done, { label: action.label, done: outcomeCounts(result.outcomes).done }));
      }
      return result;
    },
    [runner, count, m],
  );

  const Form = asking ? formOf(asking.action) : undefined;
  const dialogs = (
    <>
      {dialog}
      <Dialog open={asking !== null} onOpenChange={(open) => (open ? undefined : asking?.answer(CANCELLED))}>
        <DialogContent data-testid={`${testID}-input-dialog`}>
          <DialogHeader>
            <DialogTitle>{asking?.action.label ?? ""}</DialogTitle>
            {asking?.action.description ? <DialogDescription>{asking.action.description}</DialogDescription> : null}
          </DialogHeader>
          {asking && Form ? <Form action={asking.action} target={asking.target} submit={(input) => asking.answer(input)} cancel={() => asking.answer(CANCELLED)} /> : null}
        </DialogContent>
      </Dialog>
      <OutcomeDialog outcome={outcome} onClose={() => setOutcome(null)} testID={`${testID}-outcome`} />
    </>
  );

  return {
    runner,
    run,
    availability: useCallback((action: AnyActionDefinition, target?: unknown) => runner.availability(action, target), [runner]),
    pending: (action) => (action ? (running.get(action.id) ?? 0) > 0 : running.size > 0),
    dialogs,
  };
}

/**
 * One declared action as a button: hidden when it isn't offered, disabled with its reason when it's
 * refused (the reason is its title and its accessible description, so screen readers hear it), and
 * busy while it runs.
 *
 * @stability Beta
 */
export function ActionButton({
  action,
  target,
  surface,
  variant,
  testID,
}: {
  action: AnyActionDefinition;
  target?: unknown;
  surface: Pick<ActionSurface, "run" | "availability" | "pending">;
  variant?: "default" | "outline" | "destructive" | "ghost" | undefined;
  testID?: string | undefined;
}) {
  const offered = surface.availability(action, target);
  const reasonId = `${testID ?? `action-${action.id}`}-reason`;
  if (offered.state === "hidden") return null;
  const refused = offered.state === "disabled";
  return (
    <>
    <Button
      variant={variant ?? (action.tone === "destructive" ? "destructive" : "outline")}
      aria-disabled={refused || undefined}
      {...(refused ? { "aria-describedby": reasonId, title: offered.reason } : action.description ? { title: action.description } : {})}
      loading={surface.pending(action)}
      onClick={() => {
        if (!refused) void surface.run(action, target);
      }}
      className={refused ? "opacity-50" : undefined}
      data-testid={testID ?? `action-${action.id}`}
    >
      {action.label}
    </Button>
    {refused ? <VisuallyHidden id={reasonId}>{offered.reason}</VisuallyHidden> : null}
    </>
  );
}

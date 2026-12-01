"use client";

import { AlertTriangle, Check, X } from "lucide-react";
import { cn } from "../../utils";
import { fillMessage, useUiMessages } from "../../messages";

/**
 * What an action did to one item of a bulk run.
 *
 * - `ok: true`: done, nothing of the old state remains.
 * - `ok: false, committed: true`: the database did it, but something is left to say ("moved;
 *   still in a nested group"). Counted as done, with its note.
 * - `ok: false`: not done; `note` says why, in the reader's words.
 *
 * @stability Beta
 */
export interface ItemOutcome {
  /** The item as people know it: a name, a title. */
  name: string;
  ok: boolean;
  committed?: boolean | undefined;
  /** Why it failed, or what remains. */
  note?: string | undefined;
}

/**
 * The summary's numbers: `done` counts every item the database carried out, clean or with a note
 * (`withNote` is the subset left with something to say); `failed` is the rest.
 *
 * @stability Beta
 */
export function outcomeCounts(items: readonly ItemOutcome[]): { done: number; withNote: number; failed: number } {
  const done = items.filter((i) => i.ok || i.committed).length;
  const withNote = items.filter((i) => !i.ok && i.committed).length;
  return { done, withNote, failed: items.length - done };
}

/**
 * Props for {@link OutcomeList}.
 *
 * @stability Beta
 */
export interface OutcomeListProps {
  /** Past tense: "moved", "added", "removed". */
  verb: string;
  items: readonly ItemOutcome[];
  className?: string | undefined;
  /** Default `outcome-list`. */
  testID?: string | undefined;
}

/**
 * What a bulk action did, item by item: a counted summary ("12 removed (1 with a note) · 2 could
 * not be removed"), then one line per item with its mark and note. Put it in the dialog or panel
 * the action ran from; a toast that says "2 failed" and hides which is what it replaces.
 *
 * @stability Beta
 */
export function OutcomeList({ verb, items, className, testID = "outcome-list" }: OutcomeListProps) {
  const m = useUiMessages().outcome;
  const { done, withNote, failed } = outcomeCounts(items);
  return (
    <div data-slot="outcome-list" data-testid={testID} className={cn("flex flex-col gap-3", className)}>
      <p className="text-sm text-foreground" data-testid={`${testID}-summary`} role="status">
        {fillMessage(m.done, { count: done, verb })}
        {withNote ? ` ${fillMessage(m.withNote, { count: withNote })}` : null}
        {failed ? (
          <>
            {" · "}
            <span className="font-semibold text-destructive">{fillMessage(m.failed, { count: failed, verb })}</span>
          </>
        ) : null}
      </p>
      <ul className="flex max-h-56 flex-col divide-y divide-border overflow-auto rounded-lg border border-border">
        {items.map((item, index) => (
          <li key={`${index}-${item.name}`} className="flex items-start gap-2 px-3 py-2 text-sm" data-outcome={item.ok ? "done" : item.committed ? "note" : "failed"}>
            {item.ok ? (
              <Check className="mt-0.5 size-4 shrink-0 text-success" role="img" aria-label={m.doneIcon} />
            ) : item.committed ? (
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" role="img" aria-label={m.noteIcon} />
            ) : (
              <X className="mt-0.5 size-4 shrink-0 text-destructive" role="img" aria-label={m.failedIcon} />
            )}
            <span className="min-w-0">
              <span className="text-foreground">{item.name}</span>
              {item.note ? <span className="block text-xs text-muted-foreground">{item.note}</span> : null}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

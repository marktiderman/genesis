"use client";

import * as React from "react";
import { useEffect, useState } from "react";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut,
} from "./command";
import { useActionCommands } from "./action-commands";

export interface CommandPaletteItem {
  id: string;
  label: string;
  shortcut?: string;
  group?: string;
  /** Shown but not runnable: an action refused here, with its reason as the `description`. */
  disabled?: boolean;
  /** A line under the label (an action's reason it's refused, or its description), read with it. */
  description?: string;
  onSelect: () => void;
}

export interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  commands: CommandPaletteItem[];
  placeholder?: string;
  emptyMessage?: string;
  title?: string | undefined;
  /**
   * List the actions the screens on show offer (ADR 0030) after `commands`: inside an
   * `ActionsProvider`, `none` actions always and `one` actions on the record a screen shows.
   * Default true; nothing changes outside an ActionsProvider.
   */
  actions?: boolean | undefined;
}

/**
 * Thin action registry over `CommandDialog` / cmdk.
 * Consumers register flat commands; optional `group` buckets them. Inside an `ActionsProvider` it
 * also lists the declared actions the screens on show offer (`actions`), run through their runner.
 */
export function CommandPalette({
  open,
  onOpenChange,
  commands,
  placeholder = "Type a command or search…",
  emptyMessage = "No results found.",
  title = "Command palette",
  actions = true,
}: CommandPaletteProps) {
  const declared = useActionCommands();
  const all = React.useMemo(() => {
    if (!actions || declared.length === 0) return commands;
    const ids = new Set(commands.map((c) => c.id));
    return [...commands, ...declared.filter((c) => !ids.has(c.id))];
  }, [commands, declared, actions]);
  const groups = React.useMemo(() => {
    const map = new Map<string, CommandPaletteItem[]>();
    for (const cmd of all) {
      const key = cmd.group ?? "Actions";
      const list = map.get(key) ?? [];
      list.push(cmd);
      map.set(key, list);
    }
    return map;
  }, [all]);

  return (
    <CommandDialog open={open} onOpenChange={onOpenChange}>
      <CommandInput placeholder={placeholder} aria-label={title} />
      <CommandList>
        <CommandEmpty>{emptyMessage}</CommandEmpty>
        {Array.from(groups.entries()).map(([group, items]) => (
          <CommandGroup key={group} heading={group}>
            {items.map((cmd) => (
              <CommandItem
                key={cmd.id}
                value={`${cmd.id} ${cmd.label}`}
                {...(cmd.disabled ? { disabled: true } : {})}
                onSelect={() => {
                  if (cmd.disabled) return;
                  onOpenChange(false);
                  cmd.onSelect();
                }}
              >
                {cmd.description ? (
                  <span className="flex min-w-0 flex-col">
                    <span>{cmd.label}</span>
                    <span className="text-xs text-muted-foreground">{cmd.description}</span>
                  </span>
                ) : (
                  cmd.label
                )}
                {cmd.shortcut ? (
                  <CommandShortcut>{cmd.shortcut}</CommandShortcut>
                ) : null}
              </CommandItem>
            ))}
          </CommandGroup>
        ))}
      </CommandList>
    </CommandDialog>
  );
}

/**
 * Toggle a command palette with Cmd/Ctrl+K.
 * Returns `[open, setOpen]` — pass into `<CommandPalette open onOpenChange />`.
 */
export function useCommandPaletteHotkey(
  enabled = true,
): [boolean, React.Dispatch<React.SetStateAction<boolean>>] {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key?.toLowerCase() !== "k") return;
      if (!(e.metaKey || e.ctrlKey)) return;
      e.preventDefault();
      setOpen((prev) => !prev);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [enabled]);

  return [open, setOpen];
}

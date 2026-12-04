/**
 * The Redirects section of the Pages tab: the site's redirects (old address,
 * where it goes, permanent or temporary), and add, edit and remove. The
 * destination is picked from the site's pages and landing pages and the
 * places the host app offers (`destinations`), or typed as any address.
 * Changes save with the site, like the menu, and go live at the next publish.
 */
import * as React from "react";
import { ArrowRight, Plus, Trash2 } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@marktiderman/genesis-ui/alert-dialog";
import { Badge } from "@marktiderman/genesis-ui/badge";
import { Button } from "@marktiderman/genesis-ui/button";
import { Checkbox } from "@marktiderman/genesis-ui/checkbox";
import { Combobox } from "@marktiderman/genesis-ui/combobox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@marktiderman/genesis-ui/dialog";
import { Input } from "@marktiderman/genesis-ui/input";
import { Label } from "@marktiderman/genesis-ui/label";
import { RadioGroup, RadioGroupItem } from "@marktiderman/genesis-ui/radio-group";
import { redirectFromProblems, redirectToProblems, removeRedirect, upsertRedirect, type RedirectDestination, type RedirectMatch } from "../core/redirects";
import type { PageMeta, Redirect } from "../core/schemas";
import type { ReservedPaths } from "../core/urls";

export interface RedirectsPanelProps {
  redirects: readonly Redirect[];
  /** Every page of the site: their addresses can't redirect. */
  pages: readonly PageMeta[];
  /** Where a redirect can go: `redirectDestinations(pages, hostDestinations)`. */
  destinations: readonly RedirectDestination[];
  reserved?: ReservedPaths | undefined;
  busy: boolean;
  readOnly?: boolean | undefined;
  /** Save the site's new redirects; returns why they can't be saved, or null. */
  onChange(redirects: Redirect[]): string | null;
}

const OTHER = "\u0000other";

function describe(to: string, destinations: readonly RedirectDestination[]): string {
  const d = destinations.find((x) => x.path === to);
  return d ? `${d.label} (${to})` : to;
}

function RedirectDialog({
  editing,
  open,
  onClose,
  props,
}: {
  editing: Redirect | null;
  open: boolean;
  onClose(): void;
  props: RedirectsPanelProps;
}) {
  const [from, setFrom] = React.useState("");
  const [choice, setChoice] = React.useState<string | undefined>(undefined);
  const [other, setOther] = React.useState("");
  const [status, setStatus] = React.useState<"301" | "302">("301");
  const [prefix, setPrefix] = React.useState(false);
  const [keepRest, setKeepRest] = React.useState(false);
  const [touched, setTouched] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const id = React.useId();
  React.useEffect(() => {
    if (!open) return;
    setFrom(editing?.from ?? "");
    const known = editing && props.destinations.some((d) => d.path === editing.to);
    setChoice(editing ? (known ? editing.to : OTHER) : undefined);
    setOther(editing && !known ? editing.to : "");
    setStatus(editing?.status === 302 ? "302" : "301");
    setPrefix(editing?.match === "prefix");
    setKeepRest(Boolean(editing?.keepRest));
    setTouched(false);
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing]);

  const to = choice === OTHER ? other.trim() : (choice ?? "");
  const ctx = { redirects: props.redirects, pages: props.pages, reserved: props.reserved, editing: editing?.from };
  const how: RedirectMatch = prefix ? { match: "prefix", keepRest: keepRest || undefined } : {};
  const fromProblems = from ? redirectFromProblems(from, ctx, how) : [];
  const toProblems = touched || to ? redirectToProblems(from, to, ctx, how) : [];
  const options = [
    ...props.destinations.map((d) => ({ value: d.path, label: d.label, description: `${d.group} · ${d.path}` })),
    { value: OTHER, label: "Another address…", description: "A site path or a full https link" },
  ];

  return (
    <Dialog open={open} onOpenChange={(o) => (o ? null : onClose())}>
      <DialogContent className="sm:max-w-lg">
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            setTouched(true);
            if (!from) return setError("Give the old address.");
            const problems = [...redirectFromProblems(from, ctx, how), ...redirectToProblems(from, to, ctx, how)];
            if (problems.length) return setError(problems.join(" "));
            const next = { from, to, status: status === "302" ? 302 : 301, ...(how.match ? { match: how.match } : {}), ...(how.keepRest ? { keepRest: true } : {}) } as Redirect;
            const failed = props.onChange(upsertRedirect(props.redirects, next, editing?.from));
            if (failed) return setError(failed);
            onClose();
          }}
        >
          <DialogHeader>
            <DialogTitle>{editing ? "Edit redirect" : "New redirect"}</DialogTitle>
            <DialogDescription>Visitors to the old address go to the one you choose. It goes live at the next publish.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${id}-from`}>Old address</Label>
            <Input
              id={`${id}-from`}
              value={from}
              placeholder="/feedback"
              autoFocus
              aria-invalid={fromProblems.length > 0 || undefined}
              aria-describedby={`${id}-from-hint`}
              onChange={(e) => setFrom(e.currentTarget.value.trim().toLowerCase())}
            />
            <p id={`${id}-from-hint`} className={fromProblems.length ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>
              {fromProblems.length ? fromProblems.join(" ") : "A path on this site that has no page, like /feedback."}
            </p>
          </div>
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-sm font-medium">Matches</legend>
            <RadioGroup value={prefix ? "prefix" : "exact"} onValueChange={(v) => setPrefix(v === "prefix")} className="flex flex-col gap-2">
              <div className="flex items-start gap-2">
                <RadioGroupItem id={`${id}-exact`} value="exact" className="mt-0.5" />
                <Label htmlFor={`${id}-exact`} className="font-normal">
                  Only this address
                </Label>
              </div>
              <div className="flex items-start gap-2">
                <RadioGroupItem id={`${id}-prefix`} value="prefix" className="mt-0.5" />
                <Label htmlFor={`${id}-prefix`} className="font-normal">
                  This address and everything under it ({from || "/old"}/…). Pages there still show.
                </Label>
              </div>
            </RadioGroup>
            {prefix ? (
              <div className="flex items-start gap-2 pl-6">
                <Checkbox id={`${id}-rest`} checked={keepRest} onCheckedChange={(v) => setKeepRest(v === true)} className="mt-0.5" />
                <Label htmlFor={`${id}-rest`} className="font-normal">
                  Keep the rest of the address ({from || "/old"}/ana goes to {(choice === OTHER ? other.trim() : choice) || "/new"}/ana)
                </Label>
              </div>
            ) : null}
          </fieldset>
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${id}-to`}>Goes to</Label>
            <Combobox
              id={`${id}-to`}
              options={options}
              value={choice}
              onChange={(v) => {
                setChoice(v);
                setTouched(true);
              }}
              placeholder="Choose a page, a landing page or another place"
              searchPlaceholder="Search"
              emptyText="Nothing matches."
              contentClassName="w-[var(--radix-popover-trigger-width)]"
            />
            {choice === OTHER ? (
              <Input aria-label="Other address" value={other} placeholder="https://example.com/page or /about" onChange={(e) => setOther(e.currentTarget.value)} />
            ) : null}
            {toProblems.length ? <p className="text-sm text-destructive">{toProblems.join(" ")}</p> : null}
          </div>
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-sm font-medium">Kind</legend>
            <RadioGroup value={status} onValueChange={(v) => setStatus(v as "301" | "302")} className="flex flex-col gap-2">
              <div className="flex items-start gap-2">
                <RadioGroupItem id={`${id}-301`} value="301" className="mt-0.5" />
                <Label htmlFor={`${id}-301`} className="font-normal">
                  Permanent (301): the address has moved for good; search engines follow it.
                </Label>
              </div>
              <div className="flex items-start gap-2">
                <RadioGroupItem id={`${id}-302`} value="302" className="mt-0.5" />
                <Label htmlFor={`${id}-302`} className="font-normal">
                  Temporary (302): a short link, or for now.
                </Label>
              </div>
            </RadioGroup>
          </fieldset>
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit">Save</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function RedirectsPanel(props: RedirectsPanelProps) {
  const [editing, setEditing] = React.useState<Redirect | null>(null);
  const [adding, setAdding] = React.useState(false);
  const [removing, setRemoving] = React.useState<Redirect | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const headingId = React.useId();
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2" data-gs-redirects="">
      <div className="flex items-center justify-between">
        <h2 id={headingId} className="text-sm font-semibold">
          Redirects
        </h2>
        {props.readOnly ? null : (
          <Button type="button" size="sm" onClick={() => setAdding(true)} disabled={props.busy}>
            <Plus className="mr-1 h-4 w-4" /> New redirect
          </Button>
        )}
      </div>
      <p className="text-sm text-muted-foreground">Send an old or short address to a page, a landing page, a form or anywhere else. Moving a page adds one for you.</p>
      {props.redirects.length === 0 ? <p className="text-sm text-muted-foreground">No redirects yet.</p> : null}
      <ul className="flex flex-col gap-1" aria-label="Redirects">
        {props.redirects.map((r) => (
          <li key={r.from} className="flex flex-col gap-1 rounded-md border border-transparent p-2 hover:border-border">
            <span className="flex items-center gap-2 text-sm">
              <span className="min-w-0 flex-1 truncate font-medium">
                {r.from}
                {r.match === "prefix" ? <span className="font-normal text-muted-foreground"> and everything under it</span> : null}
              </span>
              <Badge variant="secondary">{r.status === 301 ? "Permanent" : "Temporary"}</Badge>
            </span>
            <span className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
              <ArrowRight aria-label="goes to" className="h-3 w-3 shrink-0" />
              <span className="min-w-0 break-all">
                {describe(r.to, props.destinations)}
                {r.keepRest ? " (keeping the rest of the address)" : null}
              </span>
            </span>
            {props.readOnly ? null : (
              <div className="flex flex-wrap gap-1">
                <Button type="button" size="sm" variant="ghost" disabled={props.busy} aria-label={`Edit the redirect from ${r.from}`} onClick={() => setEditing(r)}>
                  Edit
                </Button>
                <Button type="button" size="icon" variant="ghost" disabled={props.busy} aria-label={`Remove the redirect from ${r.from}`} onClick={() => setRemoving(r)}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <RedirectDialog open={adding || editing !== null} editing={editing} props={props} onClose={() => (setAdding(false), setEditing(null))} />
      <AlertDialog open={removing !== null} onOpenChange={(o) => (o ? null : setRemoving(null))}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove the redirect from {removing?.from}?</AlertDialogTitle>
            <AlertDialogDescription>From the next publish, visitors to {removing?.from} see the page-not-found page.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (removing) setError(props.onChange(removeRedirect(props.redirects, removing.from)));
                setRemoving(null);
              }}
            >
              Remove redirect
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

"use client";

import { useRef, type ReactNode } from "react";
import { Button } from "../ui/button";
import { Separator } from "../ui/separator";
import { Pencil, Trash2, X } from "lucide-react";
import { cn } from "../../utils";
import { useUiMessages, type UiMessages } from "../../messages";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "../ui/dialog";
import { Sheet, SheetContent, SheetTitle, SheetDescription } from "../ui/sheet";
import { useReturnFocus } from "../return-focus";

/**
 * Props for {@link DetailPanel} — a shell-agnostic record detail view.
 * `layout` selects only the surrounding shell (inline / dialog / sheet);
 * the header and content below it render identically across all three.
 *
 * @stability Beta
 */
export interface DetailPanelProps<T> {
  /** The record to display */
  item: T | null;
  /** Whether panel is visible */
  open: boolean;
  /** Close handler */
  onClose: () => void;
  /** Header title */
  title?: string | undefined;
  /** Header subtitle */
  subtitle?: string | undefined;
  /** Shows edit button if provided */
  onEdit?: ((item: T) => void) | undefined;
  /** Shows delete button if provided */
  onDelete?: ((item: T) => void) | undefined;
  /**
   * The body: a renderer given the record, or the body itself. With the body itself the panel
   * needs no `item` (a drawer about anything: a job, an order, a person's activity).
   */
  children?: ((item: T) => ReactNode) | ReactNode;
  /** A small word above the title saying what kind of thing this is: "Job", "Invoice". */
  eyebrow?: string | undefined;
  /**
   * The header's own actions, before Edit, Delete and Close: "Open the page", a menu. Focus opens
   * on the panel itself, not on the first of them, so none reads as the default.
   */
  actions?: ReactNode;
  /** Field definitions for auto-rendering */
  fields?: Array<{
    key: string;
    label: string;
    render?: ((value: unknown, item: T) => ReactNode) | undefined;
  }> | undefined;
  /**
   * Panel width. For `"sheet"` / `"inline"` this is a fixed pixel width
   * (matching this component's original, pre-`layout` sizing exactly). For
   * `"dialog"` it maps to Tailwind's modal max-width scale instead, since a
   * centered modal has a different sizing idiom than an edge-anchored panel.
   */
  width?: "sm" | "md" | "lg" | "xl" | undefined;
  /**
   * Rendering shell for the header + content below.
   * - `"sheet"` (default): fixed, right-anchored slide-in panel, composed
   *   from the shared `Sheet` primitive. Matches this component's original
   *   (pre-`layout`-prop) behavior — existing consumers that don't pass
   *   `layout` see no change, other than an overlay now present at all
   *   breakpoints (previously mobile-only) since it's a real `Sheet`.
   * - `"dialog"`: centered modal overlay, composed from the shared `Dialog`
   *   primitive.
   * - `"inline"`: plain in-flow panel — no overlay, backdrop, or fixed
   *   positioning — for master-detail / split-pane layouts.
   */
  layout?: "inline" | "dialog" | "sheet";
}

const widthClasses = {
  sm: "w-80",
  md: "w-96",
  lg: "w-[480px]",
  /** A reading column: a drawer with sections and a table in it. */
  xl: "w-[560px]",
} as const;

/** `dialog` layout's width idiom: a centered modal, not an edge panel. */
const dialogMaxWidthClasses = {
  sm: "sm:max-w-sm",
  md: "sm:max-w-lg",
  lg: "sm:max-w-2xl",
  xl: "sm:max-w-3xl",
} as const;

/** Convert a snake_case or camelCase key to Title Case label */
function keyToLabel(key: string): string {
  return key
    .replace(/_/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatValue(value: unknown, m: UiMessages): string {
  if (value === null || value === undefined) return m.common.empty;
  if (typeof value === "boolean") return value ? m.common.yes : m.common.no;
  if (value instanceof Date) return value.toLocaleDateString();
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

/**
 * Title/subtitle block for the panel header. `"dialog"` / `"sheet"` render
 * through the composed primitive's own `Title`/`Description` so Radix's
 * accessibility wiring (`aria-labelledby` / `aria-describedby`) stays
 * correct — falling back to visually-hidden text when `title`/`subtitle`
 * are omitted so Radix always has something to point at, without changing
 * what's visibly shown. `"inline"` isn't a Radix primitive, so it renders
 * the original plain conditional markup.
 */
function renderTitleBlock(
  layout: "inline" | "dialog" | "sheet",
  title: string | undefined,
  subtitle: string | undefined,
  fallbackTitle: string,
  eyebrow?: string | undefined,
) {
  const titleText = title || fallbackTitle;
  const kind = eyebrow ? (
    <p className="mb-0.5 text-xs font-medium uppercase tracking-wider text-muted-foreground" data-testid="detail-panel-eyebrow">
      {eyebrow}
    </p>
  ) : null;

  if (layout === "dialog") {
    return (
      <>
        {kind}
        <DialogTitle className={cn("text-sm font-semibold truncate", !title && "sr-only")}>
          {titleText}
        </DialogTitle>
        <DialogDescription
          className={cn("text-xs text-muted-foreground truncate", !subtitle && "sr-only")}
        >
          {subtitle || titleText}
        </DialogDescription>
      </>
    );
  }

  if (layout === "sheet") {
    return (
      <>
        {kind}
        <SheetTitle className={cn("text-sm font-semibold truncate", !title && "sr-only")}>
          {titleText}
        </SheetTitle>
        <SheetDescription
          className={cn("text-xs text-muted-foreground truncate", !subtitle && "sr-only")}
        >
          {subtitle || titleText}
        </SheetDescription>
      </>
    );
  }

  return (
    <>
      {kind}
      {title && <h2 className="text-sm font-semibold truncate">{title}</h2>}
      {subtitle && <p className="text-xs text-muted-foreground truncate">{subtitle}</p>}
    </>
  );
}

export function DetailPanel<T extends Record<string, unknown>>({
  item,
  open,
  onClose,
  title,
  subtitle,
  onEdit,
  onDelete,
  children,
  fields,
  width = "md",
  layout = "sheet",
  eyebrow,
  actions,
}: DetailPanelProps<T>) {
  const m = useUiMessages();
  // The control that opened the panel, to give focus back to: the panel has no trigger of its own.
  // Recorded while it's closed, so content that takes focus as it mounts can't take its place.
  const body = useRef<HTMLDivElement | null>(null);
  const returnFocus = useReturnFocus(open, body);
  const renders = typeof children === "function" ? item !== null : children !== undefined && children !== null ? true : item !== null;
  if (!open || !renders) return null;

  // Radix would focus the first control, an action of the caller's; land on the panel instead,
  // so its title is read first and no action reads as the default.
  const focusProps = {
    tabIndex: -1,
    onOpenAutoFocus: (e: Event) => {
      e.preventDefault();
      // Content that focused a field of its own as it mounted keeps it.
      if (body.current && !body.current.contains(document.activeElement)) body.current.focus();
    },
    onCloseAutoFocus: returnFocus,
  };

  const renderContent = () => {
    if (typeof children === "function") {
      return item ? children(item) : null;
    }
    if (children !== undefined && children !== null) return children;
    if (!item) return null;

    if (fields) {
      return (
        <dl className="space-y-0">
          {fields.map((field, index) => (
            <div key={field.key}>
              {index > 0 && <Separator />}
              <div className="py-3">
                <dt className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                  {field.label}
                </dt>
                <dd className="mt-1 text-sm text-foreground">
                  {field.render
                    ? field.render(item[field.key], item)
                    : formatValue(item[field.key], m)}
                </dd>
              </div>
            </div>
          ))}
        </dl>
      );
    }

    // Auto-render all fields except "id"
    const entries = Object.entries(item).filter(([key]) => key !== "id");
    return (
      <dl className="space-y-0">
        {entries.map(([key, value], index) => (
          <div key={key}>
            {index > 0 && <Separator />}
            <div className="py-3">
              <dt className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                {keyToLabel(key)}
              </dt>
              <dd className="mt-1 text-sm text-foreground">
                {formatValue(value, m)}
              </dd>
            </div>
          </div>
        ))}
      </dl>
    );
  };

  const header = (
    <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
      <div className="min-w-0">{renderTitleBlock(layout, title, subtitle, m.detail.fallbackTitle, eyebrow)}</div>
      <div className="flex items-center gap-1 shrink-0">
        {actions}
        {onEdit && item && (
          <Button
            testID="detail-panel-edit"
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            onClick={() => item && onEdit(item)}
            aria-label={m.common.edit}
          >
            <Pencil className="h-4 w-4" />
          </Button>
        )}
        {onDelete && item && (
          <Button
            testID="detail-panel-delete"
            variant="ghost"
            size="icon"
            className="h-8 w-8 text-destructive hover:text-destructive"
            onClick={() => item && onDelete(item)}
            aria-label={m.common.delete}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        )}
        <Button
          testID="detail-panel-close"
          variant="ghost"
          size="icon"
          className="h-8 w-8"
          onClick={onClose}
          aria-label={m.common.close}
        >
          <X className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );

  const content = (
    <div className="flex-1 overflow-y-auto px-4 py-3">{renderContent()}</div>
  );

  // ── "dialog": centered modal overlay, composed from the shared Dialog ──
  if (layout === "dialog") {
    return (
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!next) onClose();
        }}
      >
        <DialogContent
          ref={body}
          {...focusProps}
          showCloseButton={false}
          className={cn(
            // The panel's own body scrolls. 85vh where the browser has no dvh; otherwise the
            // screen's height inside its safe areas, which a phone's toolbar doesn't cut off.
            "flex max-h-[85vh] flex-col gap-0 overflow-hidden p-0 supports-[height:100dvh]:max-h-[calc(100dvh-2rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))]",
            dialogMaxWidthClasses[width],
          )}
        >
          {header}
          {content}
        </DialogContent>
      </Dialog>
    );
  }

  // ── "sheet" (default): fixed right-anchored slide-in, composed from the
  //    shared Sheet primitive — this is the original DetailPanel look. ──
  if (layout === "sheet") {
    return (
      <Sheet
        open={open}
        onOpenChange={(next) => {
          if (!next) onClose();
        }}
      >
        <SheetContent
          ref={body}
          {...focusProps}
          side="right"
          showCloseButton={false}
          className={cn(
            // `p-0` drops the sheet's own safe-area padding, so it is put back here.
            "flex flex-col gap-0 overflow-hidden p-0 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] max-w-[90vw] sm:max-w-[90vw]",
            widthClasses[width],
          )}
        >
          {header}
          {content}
        </SheetContent>
      </Sheet>
    );
  }

  // ── "inline": plain in-flow panel, no overlay/backdrop/fixed position ──
  return (
    <div
      role="region"
      aria-label={title || m.detail.fallbackTitle}
      className={cn(
        "flex flex-col rounded-lg border border-border bg-card",
        widthClasses[width],
      )}
    >
      {header}
      {content}
    </div>
  );
}

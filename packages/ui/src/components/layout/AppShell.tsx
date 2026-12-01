"use client";

import {
  type CSSProperties,
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Menu,
  X,
  Sun,
  Moon,
  SlidersHorizontal,
  PanelLeftClose,
  PanelLeft,
  ChevronDown,
  ChevronRight,
  ArrowLeft,
  Ellipsis,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Button } from "../ui/button";
import { Badge } from "../ui/badge";
import { Label } from "../ui/label";
import { Switch } from "../ui/switch";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "../ui/popover";
import { Collapsible, CollapsibleContent } from "../ui/collapsible";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "../ui/sheet";
import { Tooltip } from "../ui/tooltip";
import {
  itemIsActive,
  layoutSubNavLevels,
  mostSpecificActive,
  SubNavBreadcrumb,
  SubNavContext,
  SubNavHub,
  SubNavList,
  SubNavSegmented,
  SubNavTabs,
  useSubNavChannel,
  type SubNavItem,
  type SubNavLevel,
  type SubNavMode,
} from "./sub-nav";
import { cn } from "../../utils";
import { useIsMobile } from "../../hooks/use-mobile";
import type { DensityLevel } from "@marktiderman/genesis-design-system/app-styles";
import { useUiMessages } from "../../messages";
import { splitTabBarItems, TAB_BAR_MAX } from "@marktiderman/genesis-core/navigation";
import { usePersistedUiState } from "@marktiderman/genesis-core/hooks";
import { resolveAppearancePreferences, useOptionalAppearancePreferences } from "@marktiderman/genesis-core";
import {
  DefaultLink,
  isPathActive,
  resolveNavigation,
  type LinkComponent,
  type NavigationNode,
} from "../../navigation";

export interface NavItem {
  /** Route, optionally with `?search` / `#hash` (see `isPathActive`). */
  to: string;
  icon: LucideIcon;
  label: string;
  /** Nested items — rendered as a collapsible group when the rail is expanded */
  children?: NavItem[] | undefined;
  /**
   * A count (`3`) or a short status (`"New"`), shown as a chip: in the
   * sidebar, the sub-navigation tabs and the mobile bar; as a dot on the
   * collapsed rail. It is part of the item's accessible name where the label
   * is hidden.
   */
  badge?: string | number;
  disabled?: boolean | undefined;
  /**
   * Exact-match active state (e.g. overview `/`). Exact on the path only, so
   * an `activePath` carrying `?search#hash` still matches.
   */
  end?: boolean;
}

/**
 * The "up" link AppShell renders above page content: a real link to the
 * logical parent, never `history.back()`.
 *
 * @stability Beta
 */
export interface ParentNavigation {
  href: string;
  label: string;
}

/**
 * How AppShell lays out an app's navigation (ADR 0022), from one navigation
 * tree and the same `NavItem`s:
 * - `sidebar` (default): the sidebar as it always was, collapsible to a rail.
 * - `rail`: the same sidebar, opening collapsed to its icon rail (the person
 *   can still expand it).
 * - `top-tabs`: on a desktop, the top-level items as tabs in a bar across the
 *   top, with the brand and the account; an active item's children as a
 *   second row. Phones keep the drawer and the bottom bar.
 * - `bottom-bar`: the phone's bottom tab bar on every width, with the drawer
 *   (secondary items, the account) behind the top bar's menu button.
 * - `page-tree`: the sidebar as a nested, collapsible tree of pages,
 *   indented by depth, as in a notebook app. Collapsed, it is the rail.
 *
 * @stability Beta
 */
export type AppShellNavigation = "sidebar" | "rail" | "top-tabs" | "bottom-bar" | "page-tree";

/**
 * The page area's frame (ADR 0022): `flush` (default) against the sidebar as
 * it always was, or `inset`, a panel with a margin, rounded corners and a
 * border over the sidebar's colour. The inset frame reads the component
 * tokens `--shell-frame-gap`, `--shell-frame-radius`,
 * `--shell-frame-border-width` and `--shell-frame-shadow`, and is the
 * `shell-frame` part. Phones are always flush.
 *
 * @stability Beta
 */
export type AppShellFrame = "flush" | "inset";

/**
 * The shell's density, in Genesis's one vocabulary (`DENSITY_LEVELS`):
 * `compact`, `comfortable` (default) or `spacious`.
 *
 * @stability Beta
 */
export type AppShellDensity = DensityLevel;

/** A sidebar row's padding for a density. */
function rowPadding(density: AppShellDensity): string {
  const pad = density === "compact" ? "px-2.5 py-1.5" : density === "spacious" ? "px-3 py-2.5" : "px-3 py-2";
  // On touch, every sidebar row is at least 44px tall (docs/RESPONSIVE.md rule 3), whatever the density.
  return `${pad} pointer-coarse:min-h-11`;
}

/**
 * Declarative chrome for AppShell — developer defaults + optional
 * in-sidebar user toggles (Notion/Linear “customize chrome” pattern).
 *
 * @stability Beta
 */
export interface AppShellOptions {
  showLogo?: boolean;
  showAppName?: boolean;
  showThemeToggle?: boolean;
  /** Desktop rail collapse control */
  showCollapse?: boolean;
  showUserSlot?: boolean;
  showFooter?: boolean;
  showSecondaryNav?: boolean;
  /** Mobile fixed bottom tab bar */
  showMobileBottomNav?: boolean;
  /**
   * Open the desktop sidebar collapsed (an icon rail, `collapsedRailWidth` wide) when the user hasn't
   * chosen. The app-wide default; a page asks for its own through
   * `AppShellProps.defaultCollapsed` or `NavigationNode.defaultCollapsed`.
   */
  defaultCollapsed?: boolean;
  /**
   * Opt-in key that toggles the desktop sidebar, e.g. `"["` as in Linear and
   * Notion. Off (`false`) by default. It never fires while typing in a field,
   * while a listbox, combobox or menu has focus (Select typeahead), while a
   * dialog is open, with Ctrl/Cmd/Alt held, or when `showCollapse` is off.
   */
  collapseShortcut?: string | false;
  /**
   * Width of the collapsed icon rail in px: `56` (default, as before) or
   * `64` (a wider rail some apps use).
   */
  collapsedRailWidth?: 56 | 64;
  /**
   * Shell sub-navigation, opt-in. `"section"` (default) renders a page's
   * children exactly as AppShell always has; `"tabs"` or `"sidebar"` turn
   * sub-navigation on, `"list"` and `"hub"` draw them in the content (see
   * `SubNavMode`), and `"off"` hides them. A
   * navigation node, the `subNav` prop or the page
   * (`useAppShellSubNav(items, { mode })`) can override it.
   */
  subNav?: SubNavMode;
  /**
   * Where tab rows go on a phone. `"bottom"` (default, as always): the first
   * tab row becomes the bottom bar, led by a back item. `"top"`: tab rows
   * stay at the top of the page as a row you swipe, and the bottom bar keeps
   * the app's own items. Either way a second tab row is a segmented control.
   *
   * @stability Beta
   */
  phoneTabs?: "bottom" | "top";
  /**
   * Show the in-sidebar Sidebar options popover so users can customize chrome.
   * Default true when collapse / secondary / theme / slots are available.
   */
  configurable?: boolean | undefined;
  /**
   * Toggle keys the developer has decided on and users may not override —
   * e.g. hiding `showThemeToggle` for a brand that manages theme elsewhere.
   * Locked keys are dropped from the options popover and any stored user
   * override for them is ignored on resolve.
   */
  lockedOptions?: (keyof AppShellOptions)[];
  /**
   * Row padding: `comfortable` (default), `compact` or `spacious`. The same
   * three words as lists and tables (`useViewSettings`) and sites' design
   * systems; it is also the shell part's `data-density`.
   */
  density?: AppShellDensity | undefined;
  /**
   * How the navigation is laid out: `sidebar` (default, as always), `rail`,
   * `top-tabs`, `bottom-bar` or `page-tree` (see `AppShellNavigation`). The
   * shell part's `data-navigation`. An app theme's layout may set it as a
   * default.
   *
   * @stability Beta
   */
  navigation?: AppShellNavigation | undefined;
  /**
   * The page area's frame: `flush` (default, as always) or `inset` (see
   * `AppShellFrame`). The shell part's `data-frame`.
   *
   * @stability Beta
   */
  frame?: AppShellFrame | undefined;
  /** Expanded rail width in rem-ish tokens: narrow ≈ 13rem, wide ≈ 16rem */
  railWidth?: "narrow" | "wide";
  /**
   * Where page content scrolls.
   * - `container` (default): main panel scrolls — classic app-shell chrome.
   * - `window`: document/window scrolls with a sticky rail so React Router
   *   `ScrollRestoration` keeps working (dashboard dogfood).
   */
  scrollRoot?: "container" | "window";
}

const OPTION_DEFAULTS: Required<
  Omit<
    AppShellOptions,
    | "configurable"
    | "defaultCollapsed"
    | "lockedOptions"
    | "collapseShortcut"
    | "subNav"
    | "phoneTabs"
    | "collapsedRailWidth"
  >
> &
  Pick<
    AppShellOptions,
    | "configurable"
    | "defaultCollapsed"
    | "lockedOptions"
    | "collapseShortcut"
    | "subNav"
    | "phoneTabs"
    | "collapsedRailWidth"
  > = {
  showLogo: true,
  showAppName: true,
  showThemeToggle: true,
  showCollapse: true,
  showUserSlot: true,
  showFooter: true,
  showSecondaryNav: true,
  showMobileBottomNav: true,
  defaultCollapsed: false,
  collapseShortcut: false,
  collapsedRailWidth: 56,
  subNav: "section",
  phoneTabs: "bottom",
  configurable: undefined,
  density: "comfortable",
  navigation: "sidebar",
  frame: "flush",
  railWidth: "narrow",
  scrollRoot: "container",
};

// The user's options object, as JSON; anything but an object reads as none.
const NO_OVERRIDES: Partial<AppShellOptions> = {};
const OPTIONS_FORMAT = {
  parse: (raw: string): Partial<AppShellOptions> | undefined => {
    try {
      const value = JSON.parse(raw) as unknown;
      return value && typeof value === "object" && !Array.isArray(value) ? (value as Partial<AppShellOptions>) : undefined;
    } catch {
      return undefined;
    }
  },
};

// The user's collapse choice lives at `${optionsStorageKey}:collapsed` as "1" / "0"; no entry
// means they haven't chosen. usePersistedUiState reads it SSR-safely (no expanded-then-collapsed
// flash, no hydration mismatch) and keeps every shell on the page, and other tabs, in step.
const COLLAPSED_FORMAT = {
  parse: (raw: string) => (raw === "1" ? true : raw === "0" ? false : undefined),
  serialize: (collapsed: boolean | undefined) => (collapsed ? "1" : "0"),
};

function isTypingTarget(el: EventTarget | null): boolean {
  if (!el || typeof (el as HTMLElement).tagName !== "string") return false;
  const node = el as HTMLElement;
  const tag = node.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    node.isContentEditable === true ||
    node.closest?.('[contenteditable=""], [contenteditable="true"]') != null
  );
}

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** Focus is in a widget that uses printable keys itself (typeahead). */
function ownsKeys(el: EventTarget | null): boolean {
  const node = el as HTMLElement | null;
  return Boolean(
    node?.closest?.(
      '[role="listbox"], [role="combobox"], [role="menu"], [role="menubar"], [role="menuitem"], [role="option"], [role="tree"], [role="grid"]',
    ),
  );
}

/** A modal or Radix dialog is open somewhere on the page. */
function dialogOpen(): boolean {
  if (typeof document === "undefined") return false;
  return (
    document.querySelector('[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"], [aria-modal="true"]') !=
    null
  );
}

/** md breakpoint: the desktop sidebar only exists at this width and up. */
const DESKTOP_QUERY = "(min-width: 768px)";

/**
 * @stability Beta
 */
export interface AppShellProps {
  /** App name shown in sidebar header */
  appName: string;
  /** App logo letter or short text (ignored when `logo` is set) */
  appLogo?: string | undefined;
  /** Custom logo node — preferred over `appLogo` letter tile */
  logo?: ReactNode;
  /**
   * Primary navigation items. Optional when `navigation` is set: the tree
   * root's `items` are the global nav then.
   */
  navItems?: NavItem[];
  /**
   * The app's logical navigation hierarchy. AppShell resolves it against
   * `activePath` (see `resolveNavigation`) and derives:
   * - the sidebar's global items from the root's `items` (unless `navItems`),
   * - a contextual section from the current node's `items`, labelled with
   *   the node's `label` (`$param` segments in `to` filled from the URL),
   * - the mobile tab bar: the contextual items when there are any, else the
   *   global top-level items (unless `mobileNavItems`),
   * - a back link to the current node's logical parent (unless
   *   `parentNavigation`).
   *
   * @stability Beta
   */
  navigation?: NavigationNode<NavItem>;
  /**
   * Back-to-parent link rendered in the content header, above `children`, on
   * mobile and desktop. Derived from `navigation` when omitted; `null` hides
   * it. Use this instead of placing a back row inside page content.
   *
   * @stability Beta
   */
  parentNavigation?: ParentNavigation | null;
  /** Secondary nav (e.g. “More”) — rendered below a divider when shown */
  secondaryNavItems?: NavItem[] | undefined;
  /** Label above secondary nav (default “More”) */
  secondaryNavLabel?: string;
  /**
   * Items for the mobile bottom tab bar. Defaults to top-level `navItems`
   * (no children). Pass a short list for apps with large sidebars; pass `[]`
   * and set `options.showMobileBottomNav: false` to hide.
   */
  mobileNavItems?: NavItem[];
  /** Slot below the logo row (product switcher, workspace picker, …) */
  headerSlot?: ReactNode;
  /**
   * Links for the top bar (a "top" menu location: Help, a booking page, a
   * site). Drawn at the end of the top-tabs bar, in a thin row above the
   * page on other wide layouts, and in the phone's drawer.
   *
   * @stability Beta
   */
  headerItems?: NavItem[];
  /**
   * Compact slot shown in the **collapsed** desktop rail, where `headerSlot`
   * is hidden for space. Use it to keep a core affordance reachable without
   * expanding — e.g. an icon-only product switcher. Omit to hide the header
   * region entirely while collapsed.
   */
  collapsedHeaderSlot?: ReactNode;
  /**
   * Replaces the app name in the phone's top bar: a workspace switcher (`WorkspaceSwitcher
   * variant="bar"`), so the viewer always sees where they are working.
   *
   * @stability Beta
   */
  mobileHeaderSlot?: ReactNode;
  /** Footer region above the user slot (version, links) */
  footer?: ReactNode;
  /**
   * User / account block at the bottom of the sidebar. When the rail is
   * collapsed, AppShell hides any descendant carrying the
   * `data-shell-user-detail` attribute (e.g. name/email text) so only a
   * compact element (avatar, initial) remains — tag the detail wrapper you
   * want hidden in the collapsed rail with that attribute.
   */
  userSlot?: ReactNode;
  /** Page content */
  children: ReactNode;
  /**
   * Docked panels that stay open across pages, bottom-right: genesis-chat's `ChatDock`. Fixed
   * outside the scrolling page, above it, and lifted clear of the phone's bottom bar. The region
   * lets clicks through; the dock's own windows take them.
   *
   * @stability Beta
   */
  dock?: ReactNode;
  /**
   * Classes on the desktop sidebar (`<aside data-slot="shell-sidebar">`), after the shell's own:
   * a brand's texture, a different border. Its width is the shell's (`options`), not a class.
   */
  sidebarClassName?: string | undefined;
  /** Inline style on the desktop sidebar: a background image or a variable the brand sets per page. */
  sidebarStyle?: CSSProperties | undefined;
  /**
   * The content column's padding (`p-4 sm:p-6 lg:p-8`). `false` for a page that runs edge to
   * edge (a full-bleed board, a map, a projector view); the header slot and tab rows keep theirs.
   * Default `true`.
   */
  contentPadding?: boolean | undefined;
  /**
   * @deprecated Prefer `options.showThemeToggle`. Kept for sample-app
   * back-compat; merges into resolved options when `options` omits it.
   */
  showThemeToggle?: boolean;
  /** Chrome config (developer defaults + optional in-sidebar menu) */
  options?: AppShellOptions;
  /** Persist user sidebar-option overrides + collapse state (localStorage) */
  optionsStorageKey?: string;
  /**
   * Controlled collapse (desktop rail). Overrides the stored user choice and
   * every default.
   */
  collapsed?: boolean;
  /** Called with the new state whenever the user toggles the sidebar. */
  onCollapsedChange?: (collapsed: boolean) => void;
  /**
   * This page's default: open the desktop sidebar collapsed (`true`) or
   * expanded (`false`) until the user toggles it. Reactive, so a layout can
   * pass it per route. Wins over `navigation`'s `defaultCollapsed` and
   * `options.defaultCollapsed`; the user's own choice (persisted under
   * `optionsStorageKey`) wins over all of them.
   *
   * @stability Beta
   */
  defaultCollapsed?: boolean;
  /**
   * This page's sub-navigation mode (see `AppShellOptions.subNav`). Wins
   * over `navigation`'s `subNav` and `options.subNav`; the page's own
   * `useAppShellSubNav(items, { mode })` wins over it.
   *
   * @stability Beta
   */
  subNav?: SubNavMode;
  /**
   * Accessible name of the sub-navigation tab row. Defaults to the current
   * navigation node's label, else "Page sections".
   */
  subNavLabel?: string;
  /**
   * Injectable link component. Defaults to a plain `<a>` (no router). Pass a
   * router adapter — e.g. React Router `({ href, ...p }) => <Link to={href} {...p} />`
   * or Next.js `next/link` — to get client-side navigation.
   */
  linkComponent?: LinkComponent;
  /**
   * Current location used to highlight the active nav item. Pass the full
   * location, `pathname + search + hash` (React Router: `useLocation()`), so
   * items whose `to` names a query or hash (`/admin?tab=users`) can become
   * active. A pathname alone still works for path-only items, `end` included.
   * Omit to disable active highlighting.
   */
  activePath?: string | undefined;
  /**
   * Optional custom active-state matcher. Defaults to a prefix match (with `/`
   * treated as exact), mirroring React Router `NavLink`. The sub-navigation
   * levels above the page read it on navigation: a new matcher alone, with
   * no `activePath` change, applies from the next navigation.
   */
  isActive?: (to: string, activePath?: string) => boolean;
}

const PARAM = /^\$(.+)$/;

/**
 * Fill `$name` path segments from `params`; `undefined` if one is missing. A
 * `?query` / `#hash` on `to` is kept as is.
 */
function fillParams(to: string, params: Record<string, string>): string | undefined {
  const cut = to.search(/[?#]/);
  const path = cut === -1 ? to : to.slice(0, cut);
  const suffix = cut === -1 ? "" : to.slice(cut);
  let missing = false;
  const filled = path
    .split("/")
    .map((part) => {
      const name = PARAM.exec(part)?.[1];
      if (name == null) return part;
      const value = params[name];
      if (value == null) missing = true;
      return value == null ? part : encodeURIComponent(value);
    })
    .join("/");
  return missing ? undefined : filled + suffix;
}

/** Interpolate items (and children); drop any whose path the URL can't fill. */
function fillItems(items: NavItem[], params: Record<string, string>): NavItem[] {
  return items.flatMap((item) => {
    const to = fillParams(item.to, params);
    if (to == null) return [];
    return [
      {
        ...item,
        to,
        children: item.children ? fillItems(item.children, params) : undefined,
      },
    ];
  });
}

function ThemeToggle({ testId }: { testId: string }) {
  // Inside an AppearancePreferencesProvider the toggle changes the person's appearance there
  // (saved to their account); without one it keeps this device's choice, as it always has.
  const preferences = useOptionalAppearancePreferences();
  return preferences ? <PreferenceThemeToggle testId={testId} /> : <DeviceThemeToggle testId={testId} />;
}

const prefersDark = () => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-color-scheme: dark)").matches;

function PreferenceThemeToggle({ testId }: { testId: string }) {
  const preferences = useOptionalAppearancePreferences()!;
  const { appearance } = preferences;
  const [systemDark, setSystemDark] = useState(false);
  useEffect(() => setSystemDark(prefersDark()), [appearance]);
  const dark = appearance === "dark" || (appearance === "system" && systemDark);
  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
  }, [dark]);
  if (preferences.locked.appearance) return null;
  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={() => preferences.setAppearance(dark ? "light" : "dark")}
      className="h-8 w-8"
      title="Toggle theme"
      aria-label="Toggle theme"
      data-testid={testId}
      testID={testId}
    >
      {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </Button>
  );
}

function DeviceThemeToggle({ testId }: { testId: string }) {
  const [dark, setDark] = useState(false);

  useEffect(() => {
    const stored = localStorage.getItem("theme");
    const prefersDark = window.matchMedia(
      "(prefers-color-scheme: dark)",
    ).matches;
    const isDark = stored === "dark" || (!stored && prefersDark);
    setDark(isDark);
    document.documentElement.classList.toggle("dark", isDark);
  }, []);

  function toggle() {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    localStorage.setItem("theme", next ? "dark" : "light");
  }

  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={toggle}
      className="h-8 w-8"
      title="Toggle theme"
      aria-label="Toggle theme"
      data-testid={testId}
      testID={testId}
    >
      {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </Button>
  );
}

/** The item's icon, or its label's first letter when it has none. */
function NavIcon({ item, className }: { item: SubNavItem; className?: string }) {
  if (item.icon) {
    const Icon = item.icon;
    return <Icon className={className} />;
  }
  return (
    <span
      className={cn(
        className,
        "inline-flex items-center justify-center rounded text-[11px] font-semibold uppercase leading-none",
      )}
      aria-hidden
    >
      {item.label.trim().charAt(0)}
    </span>
  );
}

/**
 * Name tooltip for an icon-rail entry, on hover and on keyboard focus. The
 * trigger is a wrapper span rather than the link itself, so it works with any
 * injected `linkComponent` (Radix needs a ref and event props on its
 * trigger; a router adapter need not forward either). Focus and blur bubble
 * up to the span, so tabbing onto the link still opens it.
 */
function RailTooltip({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Tooltip content={label} side="right" className="flex w-full">
      <span className="flex w-full">{children}</span>
    </Tooltip>
  );
}

function NavLinkRow({
  item,
  collapsed,
  density,
  onNavClick,
  linkComponent: LinkComp,
  activePath,
  isActive,
  notCurrent = false,
  active: activeOverride,
}: {
  item: SubNavItem;
  collapsed: boolean;
  density: AppShellDensity;
  onNavClick?: (() => void) | undefined;
  linkComponent: LinkComponent;
  activePath?: string | undefined;
  isActive: (to: string, activePath?: string) => boolean;
  /** Highlight as usual but never claim `aria-current` (another section holds it). */
  notCurrent?: boolean;
  /** Decided by the caller (most specific of siblings) instead of by `isActive`. */
  active?: boolean | undefined;
}) {
  const active = activeOverride ?? itemIsActive(item, activePath, isActive);
  const pad = rowPadding(density);

  if (item.disabled) {
    if (!collapsed) {
      return (
        <span
          title={item.label}
          data-slot="shell-nav-item"
          className={cn(
            "flex items-center gap-3 rounded-[var(--sidebar-item-radius)] text-sm font-[number:var(--sidebar-item-font-weight)] opacity-40",
            pad,
          )}
          aria-disabled
        >
          <NavIcon item={item} className="h-4 w-4 shrink-0" />
          <span className="truncate">{item.label}</span>
        </span>
      );
    }
    // Rail: a disabled link, named so screen readers announce it (a bare
    // span's aria-label is not reliably read).
    return (
      <RailTooltip label={item.label}>
        <span
          role="link"
          aria-disabled="true"
          aria-label={item.label}
          data-slot="shell-nav-item"
          className="flex h-10 w-full items-center justify-center rounded-[var(--sidebar-item-radius)] text-sm font-[number:var(--sidebar-item-font-weight)] opacity-40"
        >
          <NavIcon item={item} className="h-4 w-4 shrink-0" />
        </span>
      </RailTooltip>
    );
  }

  const link = (
    <LinkComp
      href={item.to}
      onClick={onNavClick}
      aria-label={
        collapsed
          ? item.badge != null
            ? `${item.label} (${item.badge})`
            : item.label
          : undefined
      }
      aria-current={active && !notCurrent ? "page" : undefined}
      data-slot="shell-nav-item"
      data-active={active || undefined}
      className={cn(
        "flex items-center gap-3 rounded-[var(--sidebar-item-radius)] text-sm font-[number:var(--sidebar-item-font-weight)] transition-colors",
        pad,
        collapsed && "relative h-10 w-full justify-center px-0 py-0 motion-reduce:transition-none",
        active
          ? "bg-sidebar-accent text-sidebar-primary"
          : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
      )}
    >
      <NavIcon item={item} className="h-4 w-4 shrink-0" />
      {!collapsed ? (
        <>
          <span className="min-w-0 flex-1 truncate">{item.label}</span>
          {item.badge != null ? (
            <Badge variant="secondary" className="h-5 shrink-0 px-1.5 text-[10px]">
              {item.badge}
            </Badge>
          ) : null}
        </>
      ) : item.badge != null ? (
        // The rail has no room for the count: a dot shows there is one, and
        // the accessible name carries the number.
        <span
          className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-sidebar-primary"
          aria-hidden
        />
      ) : null}
    </LinkComp>
  );
  return collapsed ? <RailTooltip label={item.label}>{link}</RailTooltip> : link;
}

/**
 * A nested group on the collapsed rail: one icon button that opens a popover
 * listing the group's own page (when it has one) and its children. Radix
 * Popover moves focus into the list, closes on Escape / outside click and
 * hands focus back to the button.
 */
function RailGroup({
  item,
  density,
  linkComponent,
  activePath,
  isActive,
  notCurrent,
}: {
  item: SubNavItem;
  density: AppShellDensity;
  linkComponent: LinkComponent;
  activePath?: string | undefined;
  isActive: (to: string, activePath?: string) => boolean;
  notCurrent: boolean;
}) {
  const [open, setOpen] = useState(false);
  const children = item.children ?? [];
  const active = itemIsActive(item, activePath, isActive);
  const entries: SubNavItem[] = item.to
    ? [{ ...item, children: undefined, end: true }, ...children]
    : children;
  const current = mostSpecificActive(entries, activePath, isActive);

  // Close when navigation lands, whichever link (or the URL) caused it.
  useEffect(() => {
    setOpen(false);
  }, [activePath]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <RailTooltip label={item.label}>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label={item.label}
            disabled={item.disabled}
            data-testid={`nav-rail-group-${item.label}`}
            data-slot="shell-nav-item"
            data-active={active || undefined}
            className={cn(
              "relative flex h-10 w-full items-center justify-center rounded-[var(--sidebar-item-radius)] transition-colors motion-reduce:transition-none",
              active
                ? "bg-sidebar-accent text-sidebar-primary"
                : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
              item.disabled && "pointer-events-none opacity-40",
            )}
          >
            <NavIcon item={item} className="h-4 w-4 shrink-0" />
            <ChevronRight
              className="absolute right-0.5 h-3 w-3 opacity-50"
              aria-hidden
            />
          </button>
        </PopoverTrigger>
      </RailTooltip>
      <PopoverContent
        side="right"
        align="start"
        sideOffset={8}
        className="w-56 p-1.5 motion-reduce:animate-none"
        aria-label={item.label}
        data-testid={`nav-rail-popover-${item.label}`}
      >
        <p className="truncate px-2.5 pb-1 pt-1.5 text-xs font-medium uppercase tracking-wider text-muted-foreground">
          {item.label}
        </p>
        <nav aria-label={item.label} className="space-y-0.5">
          {entries.map((entry) => (
            <NavLinkRow
              key={entry.to + entry.label}
              item={entry}
              collapsed={false}
              density={density}
              onNavClick={() => setOpen(false)}
              linkComponent={linkComponent}
              activePath={activePath}
              isActive={isActive}
              notCurrent={notCurrent}
              active={entry === current}
            />
          ))}
        </nav>
      </PopoverContent>
    </Popover>
  );
}

function NavGroup({
  item,
  collapsed,
  density,
  onNavClick,
  linkComponent,
  activePath,
  isActive,
  notCurrent = false,
}: {
  item: SubNavItem;
  collapsed: boolean;
  density: AppShellDensity;
  onNavClick?: (() => void) | undefined;
  linkComponent: LinkComponent;
  activePath?: string | undefined;
  isActive: (to: string, activePath?: string) => boolean;
  /** Highlight as usual but never claim `aria-current` (another section holds it). */
  notCurrent?: boolean;
}) {
  const children = item.children ?? [];
  const childActive = children.some((c) =>
    itemIsActive(c, activePath, isActive),
  );
  const [open, setOpen] = useState(childActive);

  useEffect(() => {
    if (childActive) setOpen(true);
  }, [childActive]);

  if (children.length === 0) {
    return (
      <NavLinkRow
        item={item}
        collapsed={collapsed}
        density={density}
        onNavClick={onNavClick}
        linkComponent={linkComponent}
        activePath={activePath}
        isActive={isActive}
        notCurrent={notCurrent}
      />
    );
  }

  // Collapsed rail: the group becomes one icon that opens its items in a popover.
  if (collapsed) {
    return (
      <RailGroup
        item={item}
        density={density}
        linkComponent={linkComponent}
        activePath={activePath}
        isActive={isActive}
        notCurrent={notCurrent}
      />
    );
  }

  // Parent may be its own route (`item.to`) — keep a real link and a separate
  // expand control so groups under an existing page stay navigable + highlightable.
  // Visual highlight may use prefix match; aria-current is exact-only so a child
  // route does not leave two "page" currents in the tree (CMT-322-008). Exact
  // means the same path; a query/hash on `activePath` alone doesn't break it.
  const selfExact = Boolean(
    item.to && isPathActive(item.to, activePath, { end: true }),
  );
  const selfActive = item.to
    ? item.end
      ? selfExact
      : isActive(item.to, activePath)
    : false;
  const groupHighlight = selfActive || childActive;
  const pad = rowPadding(density);
  const LinkComp = linkComponent;
  const parentClass = cn(
    "flex min-w-0 flex-1 items-center gap-3 rounded-[var(--sidebar-item-radius)] text-sm font-[number:var(--sidebar-item-font-weight)] transition-colors",
    pad,
    groupHighlight
      ? "bg-sidebar-accent/60 text-sidebar-primary"
      : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
  );

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <div className="space-y-0.5">
        <div className="flex items-center gap-0.5" data-testid={`nav-group-${item.label}`}>
          {item.to && !item.disabled ? (
            <LinkComp
              href={item.to}
              onClick={onNavClick}
              aria-current={selfExact && !notCurrent ? "page" : undefined}
              data-slot="shell-nav-item"
              data-active={groupHighlight || undefined}
              className={parentClass}
            >
              <NavIcon item={item} className="h-4 w-4 shrink-0" />
              <span className="min-w-0 flex-1 truncate text-left">{item.label}</span>
            </LinkComp>
          ) : (
            <button
              type="button"
              data-slot="shell-nav-item"
              data-active={groupHighlight || undefined}
              className={parentClass}
              onClick={() => setOpen((o) => !o)}
              aria-expanded={open}
              aria-disabled={item.disabled || undefined}
              disabled={item.disabled}
            >
              <NavIcon item={item} className="h-4 w-4 shrink-0" />
              <span className="min-w-0 flex-1 truncate text-left">{item.label}</span>
            </button>
          )}
          <button
            type="button"
            className={cn(
              // 44×44 on touch, like the row beside it (docs/RESPONSIVE.md rule 3).
              "inline-flex shrink-0 items-center justify-center rounded-lg p-1.5 text-sidebar-foreground transition-colors hover:bg-sidebar-accent pointer-coarse:size-11",
              groupHighlight && "text-sidebar-primary",
              item.disabled && "pointer-events-none opacity-40",
            )}
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            aria-label={open ? `Collapse ${item.label}` : `Expand ${item.label}`}
            aria-disabled={item.disabled || undefined}
            disabled={item.disabled}
            data-testid={`nav-group-toggle-${item.label}`}
          >
            <ChevronDown
              className={cn(
                "h-3.5 w-3.5 opacity-60 transition-transform",
                open && "rotate-180",
              )}
            />
          </button>
        </div>
        <CollapsibleContent>
          <div className="ml-3 space-y-0.5 border-l border-sidebar-border pl-2">
            {children.map((child) => (
              <NavLinkRow
                key={child.to + child.label}
                item={child}
                collapsed={false}
                density={density}
                onNavClick={onNavClick}
                linkComponent={linkComponent}
                activePath={activePath}
                isActive={isActive}
                notCurrent={notCurrent}
              />
            ))}
          </div>
        </CollapsibleContent>
      </div>
    </Collapsible>
  );
}

/**
 * One page in the page tree (`navigation: "page-tree"`): a row indented by
 * its depth, with a chevron that opens its children (opened when one of them
 * is current), and the same at every level below. A page with children is
 * still a link to itself; only the exact page is current.
 */
function PageTreeItem({
  item,
  depth,
  density,
  onNavClick,
  linkComponent: LinkComp,
  activePath,
  isActive,
  notCurrent,
}: {
  item: SubNavItem;
  depth: number;
  density: AppShellDensity;
  onNavClick?: (() => void) | undefined;
  linkComponent: LinkComponent;
  activePath?: string | undefined;
  isActive: (to: string, activePath?: string) => boolean;
  notCurrent: boolean;
}) {
  const children = item.children ?? [];
  const childActive = children.some((c) => itemIsActive(c, activePath, isActive));
  const [open, setOpen] = useState(childActive);
  useEffect(() => {
    if (childActive) setOpen(true);
  }, [childActive]);
  // A leaf follows the usual rule; a page with children is current only on itself.
  const active =
    children.length > 0
      ? Boolean(item.to && isPathActive(item.to, activePath, { end: true }))
      : itemIsActive(item, activePath, isActive);
  const pad = rowPadding(density);
  const rowClass = cn(
    "flex min-w-0 flex-1 items-center gap-2 rounded-[var(--sidebar-item-radius)] text-sm font-[number:var(--sidebar-item-font-weight)] transition-colors motion-reduce:transition-none",
    pad,
    "pl-1",
    active
      ? "bg-sidebar-accent text-sidebar-primary"
      : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
  );
  const body = (
    <>
      <NavIcon item={item} className="h-4 w-4 shrink-0" />
      <span className="min-w-0 flex-1 truncate">{item.label}</span>
      {item.badge != null ? (
        <Badge variant="secondary" className="h-5 shrink-0 px-1.5 text-[10px]">
          {item.badge}
        </Badge>
      ) : null}
    </>
  );
  return (
    <li>
      <div className="flex min-w-0 items-center gap-0.5" style={{ paddingLeft: `${depth * 0.75}rem` }}>
        {children.length > 0 ? (
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            aria-label={open ? `Collapse ${item.label}` : `Expand ${item.label}`}
            className="flex h-6 w-5 shrink-0 items-center justify-center rounded text-sidebar-foreground/60 transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
            data-testid={`nav-tree-toggle-${item.label}`}
          >
            <ChevronRight
              className={cn("h-3.5 w-3.5 transition-transform motion-reduce:transition-none", open && "rotate-90")}
              aria-hidden
            />
          </button>
        ) : (
          <span className="w-5 shrink-0" aria-hidden />
        )}
        {item.disabled || !item.to ? (
          <span
            data-slot="shell-nav-item"
            data-depth={depth}
            className={cn(rowClass, item.disabled && "opacity-40")}
            aria-disabled={item.disabled || undefined}
          >
            {body}
          </span>
        ) : (
          <LinkComp
            href={item.to}
            onClick={onNavClick}
            aria-current={active && !notCurrent ? "page" : undefined}
            data-slot="shell-nav-item"
            data-depth={depth}
            data-active={active || undefined}
            className={rowClass}
          >
            {body}
          </LinkComp>
        )}
      </div>
      {open && children.length > 0 ? (
        <ul className="mt-0.5 space-y-0.5">
          {children.map((child) => (
            <PageTreeItem
              key={child.to + child.label}
              item={child}
              depth={depth + 1}
              density={density}
              onNavClick={onNavClick}
              linkComponent={LinkComp}
              activePath={activePath}
              isActive={isActive}
              notCurrent={notCurrent}
            />
          ))}
        </ul>
      ) : null}
    </li>
  );
}

function SidebarNav({
  navItems,
  contextualNavItems,
  contextualNavLabel,
  secondaryNavItems,
  secondaryNavLabel,
  showSecondary,
  collapsed,
  density,
  onNavClick,
  linkComponent,
  activePath,
  isActive,
  subActive = false,
  nest = false,
  tree = false,
}: {
  /** `navigation: "page-tree"`: the global items as a nested, collapsible tree (expanded sidebar only). */
  tree?: boolean;
  navItems: SubNavItem[];
  /** The page's children, in `subNav: "sidebar"` mode only. */
  contextualNavItems?: SubNavItem[] | undefined;
  contextualNavLabel?: string | undefined;
  /** A sub-navigation item (wherever it renders) is the current page. */
  subActive?: boolean;
  /**
   * `subNav: "sidebar"`: nest the children under the active item (a flyout on
   * the rail), and mark only the most specific one current. Off, they keep
   * the legacy section below the global items.
   */
  nest?: boolean | undefined;
  secondaryNavItems?: SubNavItem[] | undefined;
  secondaryNavLabel: string;
  showSecondary: boolean;
  collapsed: boolean;
  density: AppShellDensity;
  onNavClick?: (() => void) | undefined;
  linkComponent: LinkComponent;
  activePath?: string | undefined;
  isActive: (to: string, activePath?: string) => boolean;
}) {
  const contextualLabelId = useId();
  // While a contextual item is the current page, global items keep their
  // highlight (the section you are in) but leave `aria-current` to it, so
  // "Showcase" and "Overview" are never both the current page.
  const contextualActive =
    subActive ||
    Boolean(
      contextualNavItems?.some((item) => itemIsActive(item, activePath, isActive)),
    );
  const contextual = contextualNavItems ?? [];
  // Children nest under the active global item ("Forms" for a form's tabs).
  // With none active they get their own section below the global items.
  const host =
    nest && contextual.length > 0
      ? mostSpecificActive(navItems, activePath, isActive)
      : undefined;
  // Only the most specific sibling is current: `/forms/f1/edit/logic` must
  // not also light up a Questions item at `/forms/f1/edit`.
  const contextualCurrent = mostSpecificActive(contextual, activePath, isActive);

  const contextualGroup = (nested: boolean) => (
    <div
      className={cn(
        nested
          ? "ml-3 space-y-0.5 border-l border-sidebar-border pl-2"
          : "mt-4 space-y-1 border-t border-sidebar-border pt-4",
        !nested && collapsed && "mt-2 pt-2",
      )}
      data-testid="app-shell-contextual-nav"
      role="group"
      aria-labelledby={!collapsed && !nested && contextualNavLabel ? contextualLabelId : undefined}
      aria-label={collapsed || nested ? contextualNavLabel : undefined}
    >
      {!collapsed && !nested && contextualNavLabel ? (
        <p
          id={contextualLabelId}
          className="mb-2 truncate px-3 text-xs font-medium uppercase tracking-wider text-sidebar-foreground/40"
        >
          {contextualNavLabel}
        </p>
      ) : null}
      {contextual.map((item) =>
        item.children?.length ? (
          <NavGroup
            key={item.to + item.label}
            item={item}
            collapsed={collapsed}
            density={density}
            onNavClick={onNavClick}
            linkComponent={linkComponent}
            activePath={activePath}
            isActive={isActive}
          />
        ) : (
          <NavLinkRow
            key={item.to + item.label}
            item={item}
            collapsed={collapsed}
            density={density}
            onNavClick={onNavClick}
            linkComponent={linkComponent}
            activePath={activePath}
            isActive={isActive}
            active={nest ? item === contextualCurrent : undefined}
          />
        ),
      )}
    </div>
  );

  return (
    <nav
      className={cn(
        "flex-1 space-y-1 overflow-y-auto",
        collapsed ? "p-2" : "p-3",
      )}
      aria-label="Main"
    >
      {tree && !collapsed ? (
        <ul data-slot="shell-page-tree" className="space-y-0.5">
          {navItems.map((item) => (
            <PageTreeItem
              key={item.to + item.label}
              item={item}
              depth={0}
              density={density}
              onNavClick={onNavClick}
              linkComponent={linkComponent}
              activePath={activePath}
              isActive={isActive}
              notCurrent={contextualActive}
            />
          ))}
        </ul>
      ) : null}
      {(tree && !collapsed ? [] : navItems).map((item) => {
        if (item === host && collapsed) {
          // Rail: the active item opens a flyout with its children.
          return (
            <RailGroup
              key={item.to + item.label}
              item={{ ...item, children: [...(item.children ?? []), ...contextual] }}
              density={density}
              linkComponent={linkComponent}
              activePath={activePath}
              isActive={isActive}
              notCurrent={false}
            />
          );
        }
        const row = (
          <NavGroup
            key={item.to + item.label}
            item={item}
            collapsed={collapsed}
            density={density}
            onNavClick={onNavClick}
            linkComponent={linkComponent}
            activePath={activePath}
            isActive={isActive}
            notCurrent={contextualActive}
          />
        );
        if (item !== host) return row;
        return (
          <div key={item.to + item.label} className="space-y-0.5">
            {row}
            {contextualGroup(true)}
          </div>
        );
      })}

      {contextual.length > 0 && (!host || (tree && !collapsed)) ? contextualGroup(false) : null}

      {showSecondary && secondaryNavItems && secondaryNavItems.length > 0 ? (
        <div
          className={cn(
            "mt-4 space-y-1 border-t border-sidebar-border pt-4",
            collapsed && "mt-2 pt-2",
          )}
        >
          {!collapsed ? (
            <p className="mb-2 px-3 text-xs font-medium uppercase tracking-wider text-sidebar-foreground/40">
              {secondaryNavLabel}
            </p>
          ) : null}
          {secondaryNavItems.map((item) => (
            <NavGroup
              key={item.to + item.label}
              item={item}
              collapsed={collapsed}
              density={density}
              onNavClick={onNavClick}
              linkComponent={linkComponent}
              activePath={activePath}
              isActive={isActive}
            />
          ))}
        </div>
      ) : null}
    </nav>
  );
}

function SidebarBrand({
  appName,
  appLogo,
  logo,
  showLogo,
  showAppName,
  collapsed,
}: {
  appName: string;
  appLogo?: string | undefined;
  logo?: ReactNode;
  showLogo: boolean;
  showAppName: boolean;
  collapsed: boolean;
}) {
  if (!showLogo && !showAppName) return null;

  return (
    <div
      className={cn(
        "flex min-w-0 items-center gap-2",
        collapsed && "justify-center",
      )}
    >
      {showLogo ? (
        logo ? (
          <div className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden">
            {logo}
          </div>
        ) : appLogo || collapsed ? (
          // Collapsed with no logo at all: the app name's first letter keeps
          // a mark at the top of the rail.
          <div
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary"
            aria-hidden={!appLogo || undefined}
          >
            <span className="text-sm font-bold text-primary-foreground">
              {appLogo || appName.trim().charAt(0).toUpperCase()}
            </span>
          </div>
        ) : null
      ) : null}
      {showAppName && !collapsed ? (
        <span className="truncate font-semibold text-sidebar-foreground">
          {appName}
        </span>
      ) : null}
    </div>
  );
}

type ToggleDef = {
  key: keyof AppShellOptions;
  label: string;
  available: boolean;
};

export function AppShell({
  appName,
  appLogo,
  logo,
  navItems: navItemsProp,
  navigation,
  parentNavigation: parentNavigationProp,
  secondaryNavItems,
  secondaryNavLabel = "More",
  mobileNavItems,
  headerSlot,
  headerItems,
  collapsedHeaderSlot,
  mobileHeaderSlot,
  footer,
  userSlot,
  children,
  dock,
  sidebarClassName,
  sidebarStyle,
  contentPadding = true,
  showThemeToggle: showThemeToggleProp,
  options: optionsProp,
  optionsStorageKey,
  collapsed: collapsedProp,
  onCollapsedChange,
  defaultCollapsed: defaultCollapsedProp,
  subNav: subNavProp,
  subNavLabel,
  linkComponent = DefaultLink,
  activePath,
  isActive = isPathActive,
}: AppShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const m = useUiMessages().shell;

  // Read through a ref, so an inline `isActive` doesn't re-resolve the tree on every render. The
  // levels above the page take it on navigation (an `activePath` change), not when it alone changes.
  const isActiveRef = useRef(isActive);
  isActiveRef.current = isActive;

  // Hierarchical nav: resolve the tree against the current location once.
  const derived = useMemo(() => {
    if (!navigation) return undefined;
    const nav = resolveNavigation(navigation, activePath ?? "/");
    const atRoot = nav.trail.length === 1;
    const globalItems = fillItems(navigation.items, nav.params);
    const contextualItems = atRoot ? [] : fillItems(nav.items, nav.params);
    // No link up to the root from a top-level page (it is where the global
    // nav already goes), and none whose path the URL couldn't fill.
    const parent =
      nav.parent &&
      nav.trail.length > 2 &&
      !nav.parent.path.split("/").some((p) => PARAM.test(p))
        ? { href: nav.parent.path, label: nav.parent.label }
        : undefined;
    // Nearest node in the trail that states a sidebar default.
    const navDefaultCollapsed = [...nav.trail]
      .reverse()
      .find((node) => node.defaultCollapsed !== undefined)?.defaultCollapsed;
    const navSubNav = [...nav.trail]
      .reverse()
      .find((node) => node.subNav !== undefined)?.subNav;
    // Levels above the current page whose children still show (a tabbed
    // Products above its Offers): every node between the root and the
    // current one with items, one of which is the way here. Each is drawn by
    // its own `subNav`, else its nearest ancestor's (unset: the shell's).
    const ancestorLevels: Array<Omit<SubNavLevel, "mode"> & { mode: SubNavMode | undefined; back?: { href: string; label: string } | undefined }> = [];
    let inherited: SubNavMode | undefined;
    nav.trail.forEach((node, i) => {
      if (node.subNav !== undefined) inherited = node.subNav;
      if (i === 0 || i === nav.trail.length - 1) return;
      const items = fillItems(node.items, nav.params);
      if (!items.some((item) => itemIsActive(item, activePath ?? "/", isActiveRef.current))) return;
      const above = nav.trail[i - 1]!;
      const abovePath = fillParams(above.path, nav.params);
      ancestorLevels.push({
        label: node.label,
        href: fillParams(node.path, nav.params),
        items,
        mode: inherited,
        back: abovePath ? { href: abovePath, label: above.label } : undefined,
      });
    });
    // The mobile bar's back item: the logical parent, the root included.
    const navParentPath = nav.parent ? fillParams(nav.parent.path, nav.params) : undefined;
    const backItem =
      nav.parent && navParentPath ? { href: navParentPath, label: nav.parent.label } : undefined;
    return {
      current: nav.current,
      globalItems,
      contextualItems,
      parent,
      navDefaultCollapsed,
      navSubNav,
      backItem,
      ancestorLevels,
      zone: nav.zone,
    };
  }, [navigation, activePath]);

  const navItems = navItemsProp ?? derived?.globalItems ?? [];
  const subNavChannel = useSubNavChannel();
  const pageSubNav = subNavChannel.page;
  const hasPageHeader = subNavChannel.hasHeader;
  // The current page's children: the page's own (hook) over the node's items.
  const contextualNavItems = pageSubNav?.items ?? derived?.contextualItems ?? [];
  const parentNavigation =
    parentNavigationProp === undefined ? derived?.parent : parentNavigationProp ?? undefined;

  // The user's sidebar options, under the app's storage key (none: this session only).
  const [userOverrides, setUserOverrides] = usePersistedUiState<Partial<AppShellOptions>>(
    optionsStorageKey ?? null,
    NO_OVERRIDES,
    OPTIONS_FORMAT,
  );

  // Close the drawer on any path change (product switcher, deep links, …).
  useEffect(() => {
    setMobileOpen(false);
    setMoreOpen(false);
  }, [activePath]);

  // Both phone sheets (the drawer and More) are hidden from the md breakpoint up, so widening
  // past it closes them. Left open, Radix would keep the page modal (body pointer-events off,
  // a scrim) behind a sheet nobody can see.
  const mobileOpenButtonRef = useRef<HTMLButtonElement>(null);
  // The desktop sidebar's collapse toggle: where focus goes when the drawer closed because the
  // screen widened, since the menu button sits in the phone header, which is hidden then.
  const desktopToggleRef = useRef<HTMLButtonElement>(null);
  const phoneSheetOpen = mobileOpen || moreOpen;
  // `navigation: "bottom-bar"` keeps the phone's top bar, drawer and bottom bar on every width.
  // Read straight from the options (the resolved ones come later): the stored override first.
  const drawerEverywhere =
    (optionsProp?.lockedOptions?.includes("navigation")
      ? optionsProp?.navigation
      : (userOverrides.navigation ?? optionsProp?.navigation)) === "bottom-bar";
  useEffect(() => {
    if (!phoneSheetOpen || drawerEverywhere || typeof window.matchMedia !== "function") return;
    const wide = window.matchMedia(DESKTOP_QUERY);
    const close = () => {
      setMobileOpen(false);
      setMoreOpen(false);
    };
    const onChange = (event: MediaQueryListEvent) => {
      if (event.matches) close();
    };
    wide.addEventListener?.("change", onChange);
    return () => wide.removeEventListener?.("change", onChange);
  }, [phoneSheetOpen, drawerEverywhere]);

  const hasSecondary = Boolean(secondaryNavItems && secondaryNavItems.length);
  const hasUser = userSlot != null;
  const hasFooter = footer != null;
  const hasLogo = Boolean(logo || appLogo);

  const lockedOptions = optionsProp?.lockedOptions;

  const resolved = useMemo(() => {
    const merged: AppShellOptions = {
      ...OPTION_DEFAULTS,
      ...(showThemeToggleProp !== undefined
        ? { showThemeToggle: showThemeToggleProp }
        : {}),
      ...optionsProp,
      ...userOverrides,
    };
    if (merged.configurable === undefined) {
      merged.configurable =
        hasSecondary ||
        hasUser ||
        hasFooter ||
        Boolean(merged.showCollapse) ||
        Boolean(merged.showThemeToggle);
    }
    // Locked keys always resolve to the developer default, never a stored
    // or in-session user override.
    if (lockedOptions?.length) {
      const defaults = OPTION_DEFAULTS as Record<string, unknown>;
      const devOptions = optionsProp as Record<string, unknown> | undefined;
      const target = merged as Record<string, unknown>;
      for (const key of lockedOptions) {
        target[key] = devOptions?.[key] ?? defaults[key];
      }
    }
    return merged;
  }, [
    optionsProp,
    userOverrides,
    showThemeToggleProp,
    hasSecondary,
    hasUser,
    hasFooter,
    lockedOptions,
  ]);

  const patchOption = useCallback(
    (key: keyof AppShellOptions, value: boolean) => {
      if (lockedOptions?.includes(key)) return;
      setUserOverrides((prev) => ({ ...prev, [key]: value }));
    },
    [lockedOptions],
  );

  // Collapse precedence: controlled prop > the user's own choice (stored, or
  // this session's when there is no storage key) > this page's default
  // (prop, then the navigation trail) > the app default > expanded.
  // Without a storage key, the choice lasts this session (usePersistedUiState's null key).
  const [userCollapsed, setUserCollapsed] = usePersistedUiState<boolean | undefined>(
    optionsStorageKey ? `${optionsStorageKey}:collapsed` : null,
    undefined,
    COLLAPSED_FORMAT,
  );
  // The navigation style: `rail` opens collapsed unless something closer says otherwise.
  const navStyle: AppShellNavigation = resolved.navigation ?? "sidebar";
  const frame: AppShellFrame = resolved.frame ?? "flush";
  const inset = frame === "inset";
  const hasSidebar = navStyle === "sidebar" || navStyle === "rail" || navStyle === "page-tree";
  const topTabs = navStyle === "top-tabs";
  const bottomBar = navStyle === "bottom-bar";
  const pageDefaultCollapsed =
    defaultCollapsedProp ??
    derived?.navDefaultCollapsed ??
    optionsProp?.defaultCollapsed ??
    (navStyle === "rail" ? true : OPTION_DEFAULTS.defaultCollapsed!);

  const isCollapseControlled = collapsedProp !== undefined;
  const collapsed = isCollapseControlled
    ? collapsedProp!
    : (userCollapsed ?? pageDefaultCollapsed);

  const setCollapsed = useCallback(
    (next: boolean) => {
      if (!isCollapseControlled) {
        setUserCollapsed(next);
      }
      onCollapsedChange?.(next);
    },
    [isCollapseControlled, setUserCollapsed, onCollapsedChange],
  );

  const sidebarRef = useRef<HTMLElement>(null);

  // Collapsing re-renders the sidebar's insides: the toggle moves from the
  // header to the rail's foot, and rail links gain a tooltip wrapper. Both
  // remount, which would drop keyboard focus on <body>. So note what had
  // focus (the toggle, or a link by its href) and put focus back on the
  // matching element once the new layout has committed.
  const pendingFocus = useRef<{ toggle: true } | { href: string } | null>(null);
  const toggleCollapsed = useCallback(
    (fromToggle: boolean) => {
      const aside = sidebarRef.current;
      const focused = typeof document === "undefined" ? null : document.activeElement;
      if (fromToggle) {
        pendingFocus.current = { toggle: true };
      } else if (aside && focused instanceof HTMLElement && aside.contains(focused)) {
        const href = focused.getAttribute("href");
        pendingFocus.current = href ? { href } : { toggle: true };
      }
      setCollapsed(!collapsed);
    },
    [collapsed, setCollapsed],
  );
  // A collapse that no toggle asked for (a route's `defaultCollapsed`, a
  // controlled prop): capture what had focus during the render that changes
  // it, before the commit remounts the sidebar's insides.
  const renderedCollapsed = useRef(collapsed);
  if (renderedCollapsed.current !== collapsed && !pendingFocus.current) {
    const aside = sidebarRef.current;
    const focused = typeof document === "undefined" ? null : document.activeElement;
    if (aside && focused instanceof HTMLElement && aside.contains(focused)) {
      const href = focused.getAttribute("href");
      pendingFocus.current = href ? { href } : { toggle: true };
    }
  }
  // Runs on every commit, so a request is always consumed in the commit that
  // follows it: a controlled parent that keeps `collapsed` as it was, or a
  // discarded render, can't leave a stale request for a later collapse.
  useIsoLayoutEffect(() => {
    const changed = renderedCollapsed.current !== collapsed;
    renderedCollapsed.current = collapsed;
    const want = pendingFocus.current;
    pendingFocus.current = null;
    const aside = sidebarRef.current;
    if (!changed || !want || !aside) return;
    const toggleEl = aside.querySelector<HTMLElement>('[data-testid="app-shell-collapse"]');
    let target: HTMLElement | null = null;
    if ("href" in want) {
      target =
        Array.from(aside.querySelectorAll<HTMLElement>("a[href]")).find(
          (a) => a.getAttribute("href") === want.href,
        ) ?? null;
    }
    (target ?? toggleEl)?.focus();
  });
  const showCollapseCtrl = resolved.showCollapse !== false;
  const collapseShortcut =
    optionsProp?.collapseShortcut ?? OPTION_DEFAULTS.collapseShortcut!;

  // Opt-in shortcut (e.g. `[`) toggles the desktop sidebar. Skipped while
  // typing, in a listbox/combobox/menu (typeahead), while a dialog is open,
  // with a modifier held (those chords belong to the app or browser), when
  // another handler already took the key, below the md breakpoint (no
  // desktop sidebar there), and when the collapse control is hidden.
  useEffect(() => {
    if (!collapseShortcut || !showCollapseCtrl) return;
    if (typeof window === "undefined") return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== collapseShortcut || e.repeat || e.defaultPrevented) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (isTypingTarget(e.target)) return;
      if (ownsKeys(e.target)) return;
      if (dialogOpen()) return;
      if (window.matchMedia && !window.matchMedia(DESKTOP_QUERY).matches) return;
      e.preventDefault();
      toggleCollapsed(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [collapseShortcut, showCollapseCtrl, toggleCollapsed]);

  const ParentLink = linkComponent;
  const LinkComp = linkComponent;
  // Density is the person's (ADR 0024): inside an AppearancePreferencesProvider, the app's lock
  // (`lockedOptions` with "density"), then the person's choice, the organization's default, the
  // theme's, then these options' own.
  const appearancePreferences = useOptionalAppearancePreferences();
  const densityLocked = lockedOptions?.includes("density") ?? false;
  const density: AppShellDensity =
    !appearancePreferences || densityLocked
      ? (resolved.density ?? "comfortable")
      : resolveAppearancePreferences({
          ...appearancePreferences.layers,
          theme: { density: appearancePreferences.layers.theme?.density ?? optionsProp?.density },
        }).density;
  const scrollWindow = resolved.scrollRoot === "window";
  const railExpanded =
    resolved.railWidth === "wide" ? "md:w-64" : "md:w-52";
  // Collapsed icon rail: 56px as before, or 64px when asked for.
  const railCollapsed =
    (optionsProp?.collapsedRailWidth ?? OPTION_DEFAULTS.collapsedRailWidth) === 64
      ? "md:w-16"
      : "md:w-14";
  const railClass = collapsed ? railCollapsed : railExpanded;

  // Sub-navigation mode: page (hook) > prop > nearest node > app option.
  const subNavMode: SubNavMode =
    pageSubNav?.mode ??
    subNavProp ??
    derived?.navSubNav ??
    resolved.subNav ??
    OPTION_DEFAULTS.subNav!;
  const subActive = contextualNavItems.some((i) => itemIsActive(i, activePath, isActive));
  const phoneTop = (optionsProp?.phoneTabs ?? OPTION_DEFAULTS.phoneTabs) === "top";

  // Every level whose children show: the ones above this page (outermost
  // first), then this page's own. Tab levels stack two rows deep, the rest
  // fold into a breadcrumb; a list or hub level draws in the content.
  const ancestorLevels = (derived?.ancestorLevels ?? []).map((level) => ({
    ...level,
    mode: level.mode ?? resolved.subNav ?? OPTION_DEFAULTS.subNav!,
  }));
  const pageLevel: SubNavLevel = {
    label: subNavLabel ?? derived?.current.label ?? m.pageSections,
    href: derived?.current.path,
    items: contextualNavItems,
    mode: subNavMode,
  };
  const subLayout = layoutSubNavLevels([...ancestorLevels, pageLevel]);
  // A page with no children of its own under a `"sidebar"` level keeps that level's children in the
  // sidebar and the drawer (the nearest such level), so they don't vanish one level down. A page with
  // children of its own shows only its own there.
  const sidebarAncestor =
    contextualNavItems.length === 0
      ? [...ancestorLevels].reverse().find((level) => level.mode === "sidebar")
      : undefined;
  const sidebarMode: SubNavMode = sidebarAncestor ? "sidebar" : subNavMode;
  const sidebarItems = sidebarAncestor?.items ?? contextualNavItems;
  const primaryRow = subLayout.rows[0];
  const secondaryRow = subLayout.rows[1];
  const innermostRow = secondaryRow ?? primaryRow;
  const pathOf = (to: string) => to.split(/[?#]/)[0];
  // A child of a level is open when one of its items is active, except an item for the level's own
  // page (an "All", "General" or "Overview" at its path): there the level's own page shows.
  const childActive = (level: SubNavLevel) =>
    level.items.some(
      (i) =>
        !(level.href && pathOf(i.to) === pathOf(level.href)) && itemIsActive(i, activePath, isActive),
    );
  const listLevel = subLayout.list;
  const listItemActive = listLevel ? childActive(listLevel) : false;
  const hubLevel = subLayout.hub;
  const showHub = !!hubLevel && !childActive(hubLevel);

  // "tabs" and "sidebar" turn sub-navigation on (so does a tabbed level above
  // this page); "section" (the default) is the shell as it always was; "off"
  // hides the children entirely.
  const subNavOn = subNavMode === "tabs" || subNavMode === "sidebar" || subLayout.rows.length > 0;
  // Phones with "bottom" tabs: the first tab row becomes the bottom bar.
  const rowToBottom = !phoneTop ? primaryRow : undefined;

  const leaves = (items: SubNavItem[]) =>
    items.filter((i) => !i.children || i.children.length === 0);
  // Phones. On: a page with children swaps the bar to them, led by a back
  // item to the logical parent. "section": the children replace the bar
  // as before, with no back item. "off": the app's main bar. An explicit
  // `mobileNavItems` always wins.
  // What sub-navigation puts in the bottom bar: the first tab row ("bottom"),
  // a sidebar level's children, or a section's as always; a list, a hub,
  // "off" and top tabs leave the bar alone.
  const phoneSubSource = rowToBottom
    ? rowToBottom.items
    : subNavMode === "section" || subNavMode === "sidebar"
      ? contextualNavItems
      : [];
  const contextualLeaves = leaves(phoneSubSource).filter((i) => !i.hideOnPhone);
  // With sub-navigation on, a page's children win over an app-wide
  // `mobileNavItems` on that page; elsewhere `mobileNavItems` applies.
  const subBottom = subNavOn && contextualLeaves.length > 0;
  const legacyBottom = !subNavOn && !mobileNavItems && contextualLeaves.length > 0;
  // A row from a level above this page goes back to that level's own parent.
  // An app's own `parentNavigation` still wins.
  const rowFromAbove = rowToBottom && rowToBottom !== pageLevel ? (rowToBottom as (typeof ancestorLevels)[number]) : undefined;
  // The first tab row is in the bar only when the bar really shows it (not when every item is
  // `hideOnPhone`, say); otherwise the row stays on the page.
  const rowInBar = subBottom && !!rowToBottom;
  const backTarget = subBottom
    ? rowFromAbove && parentNavigationProp === undefined
      ? rowFromAbove.back
      : (parentNavigation ?? derived?.backItem ?? (() => {
        const hostItem = mostSpecificActive(navItems, activePath, isActive);
        return hostItem ? { href: hostItem.to, label: hostItem.label } : undefined;
      })())
    : undefined;
  const bottomItems = (
    subBottom
      ? contextualLeaves
      : (mobileNavItems ?? (legacyBottom ? contextualLeaves : leaves(navItems)))
  ).filter((i) => !i.disabled);
  // Global tabs keep their highlight, but leave `aria-current` to the sub
  // item that is the current page (see SidebarNav).
  const bottomNotCurrent =
    !mobileNavItems && !subBottom && !legacyBottom && subActive;
  const bottomCurrent = subBottom
    ? mostSpecificActive(bottomItems, activePath, isActive)
    : undefined;
  // A phone bar holds five slots at most (the back item counts as one), so each keeps a
  // readable label and a wide target. Past that, the last slot is "More", which opens the
  // rest in a bottom sheet.
  // The same split as TabBar's (and NativeTabBar's).
  const { shown: bottomShown, more: bottomMore } = splitTabBarItems(bottomItems, TAB_BAR_MAX - (backTarget ? 1 : 0));
  const bottomOverflows = bottomMore.length > 0;
  const bottomItemActive = (item: (typeof bottomItems)[number]) =>
    bottomCurrent ? item === bottomCurrent : itemIsActive(item, activePath, isActive);
  const moreActive = bottomMore.some(bottomItemActive);

  const toggles: ToggleDef[] = (
    [
      { key: "showLogo", label: "Logo", available: hasLogo },
      { key: "showAppName", label: "App name", available: true },
      {
        key: "showThemeToggle",
        label: "Theme toggle",
        available: true,
      },
      { key: "showCollapse", label: "Collapse control", available: true },
      {
        key: "showSecondaryNav",
        label: "Secondary nav",
        available: hasSecondary,
      },
      { key: "showFooter", label: "Footer", available: hasFooter },
      { key: "showUserSlot", label: "User block", available: hasUser },
      {
        key: "showMobileBottomNav",
        label: "Mobile bottom nav",
        available: bottomItems.length > 0,
      },
    ] as const satisfies readonly ToggleDef[]
  ).filter((t) => t.available && !lockedOptions?.includes(t.key));

  const showTheme = resolved.showThemeToggle !== false;
  const showSecondary = hasSecondary && resolved.showSecondaryNav !== false;
  const showFooterSlot = hasFooter && resolved.showFooter !== false;
  const showUser = hasUser && resolved.showUserSlot !== false;
  const showMobileBottom =
    bottomItems.length > 0 && resolved.showMobileBottomNav !== false;
  const showTabs = subLayout.rows.length > 0;
  // The content's "← parent" link, unless that parent's own tab row (or breadcrumb) already shows
  // above the page and holds a way to the parent's own page (an "All" or "Overview" item): then the
  // row marks where you are and leads back. Otherwise, and for an app's own link, it shows.
  const shownLevelHrefs = new Set(
    [...subLayout.folded, ...subLayout.rows]
      .filter((level) => !!level.href && level.items.some((item) => pathOf(item.to) === pathOf(level.href!)))
      .map((level) => level.href!),
  );
  const contentParent =
    parentNavigation && parentNavigationProp === undefined && shownLevelHrefs.has(parentNavigation.href)
      ? undefined
      : parentNavigation;
  // Top tabs: the active top item's own children, as a second row of tabs on a desktop.
  const topHost = topTabs ? mostSpecificActive(navItems, activePath, isActive) : undefined;
  const topChildren: SubNavItem[] = topHost?.children ?? [];
  // Phones hide the tab row behind the bottom bar, so the row's end slot (a
  // page's readiness chip) moves to a strip under the page header there.
  // One target at a time: the slot element is either in the row or in the
  // strip, never both, so the chip is never rendered twice.
  const isPhone = useIsMobile();
  // On a phone the innermost row is hidden behind the bottom bar ("bottom" tabs, one row) or drawn as
  // a segmented control (a second row): either way its end slot moves to a strip.
  const endOnPhone =
    showTabs && isPhone && subNavChannel.hasEnd && (!!secondaryRow || (!phoneTop && showMobileBottom));

  // Keyboard focus never comes to rest under the shell's own bars (WCAG 2.4.11; docs/RESPONSIVE.md,
  // rule 7): the scroller keeps a scroll padding the size of the phone's bottom bar and, when the
  // window scrolls, of the sticky header. A container scroller gets it as classes on <main> below;
  // the window gets it on <html> while this shell is mounted.
  const headerShows = bottomBar || isPhone;
  const barShows = showMobileBottom && (bottomBar || isPhone);
  useEffect(() => {
    if (!scrollWindow || typeof document === "undefined") return;
    const root = document.documentElement.style;
    const before = { top: root.scrollPaddingTop, bottom: root.scrollPaddingBottom };
    // The phone header, or on a wider screen the sticky top-tabs bar (h-14).
    root.scrollPaddingTop = headerShows
      ? "calc(3.5rem + env(safe-area-inset-top))"
      : topTabs
        ? "3.5rem"
        : "";
    root.scrollPaddingBottom = barShows ? "calc(4rem + env(safe-area-inset-bottom))" : "";
    return () => {
      root.scrollPaddingTop = before.top;
      root.scrollPaddingBottom = before.bottom;
    };
  }, [scrollWindow, headerShows, barShows, topTabs]);

  // The top bar's own links (`headerItems`): real links, the current one marked.
  const headerLinkItems = (headerItems ?? []).filter((i) => !i.disabled);
  const headerLinks =
    headerLinkItems.length > 0 ? (
      <nav aria-label={m.headerNavigation} data-slot="shell-header-items" data-testid="app-shell-header-items">
        <ul className="flex items-center gap-1">
          {headerLinkItems.map((item) => {
            const active = itemIsActive(item, activePath, isActive);
            return (
              <li key={item.to + item.label}>
                <LinkComp
                  href={item.to}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none pointer-coarse:min-h-11",
                    active ? "font-medium text-foreground" : "text-muted-foreground hover:text-foreground",
                  )}
                  testID={`app-shell-header-item-${item.label}`}
                >
                  <NavIcon item={item} className="h-4 w-4" />
                  <span className="whitespace-nowrap">{item.label}</span>
                </LinkComp>
              </li>
            );
          })}
        </ul>
      </nav>
    ) : null;

  const optionsControl =
    resolved.configurable && toggles.length > 0 ? (
      <Popover>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            title="Sidebar options"
            aria-label="Sidebar options"
            data-testid="app-shell-options"
            testID="app-shell-options"
          >
            <SlidersHorizontal className="h-4 w-4" />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" side="top" className="w-64 space-y-3">
          <div>
            <h4 className="text-sm font-semibold">Sidebar options</h4>
            <p className="text-xs text-muted-foreground">
              Customize this sidebar. Saved on this device when a storage key is
              set.
            </p>
          </div>
          <ul className="space-y-3">
            {toggles.map((t) => {
              const checked = Boolean(resolved[t.key] ?? true);
              return (
                <li
                  key={t.key}
                  className="flex items-center justify-between gap-3"
                >
                  <Label
                    htmlFor={`app-shell-opt-${t.key}`}
                    className="text-sm font-normal"
                  >
                    {t.label}
                  </Label>
                  <Switch
                    id={`app-shell-opt-${t.key}`}
                    checked={checked}
                    onCheckedChange={(v) => patchOption(t.key, v)}
                  />
                </li>
              );
            })}
          </ul>
          {optionsStorageKey &&
          (Object.keys(userOverrides).length > 0 ||
            userCollapsed !== undefined) ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 w-full text-xs"
              onClick={() => {
                setUserOverrides(undefined);
                // Hand the sidebar back to the page defaults too.
                setUserCollapsed(undefined);
              }}
              data-testid="app-shell-options-reset"
              aria-label="Reset sidebar options"
              testID="app-shell-options-reset"
            >
              Reset to defaults
            </Button>
          ) : null}
        </PopoverContent>
      </Popover>
    ) : null;

  const collapseLabel = collapsed ? m.expandSidebar : m.collapseSidebar;
  // Same markup as before this feature (title + aria-pressed); only its
  // place changes on the collapsed rail (the foot instead of the header).
  const collapseToggle = showCollapseCtrl ? (
    <Button
      variant="ghost"
      size="icon"
      className="h-8 w-8"
      ref={desktopToggleRef}
      onClick={() => toggleCollapsed(true)}
      title={collapseShortcut ? `${collapseLabel} (${collapseShortcut})` : collapseLabel}
      aria-label={collapseLabel}
      aria-pressed={collapsed}
      aria-keyshortcuts={collapseShortcut || undefined}
      data-testid="app-shell-collapse"
      testID="app-shell-collapse"
    >
      {collapsed ? (
        <PanelLeft className="h-4 w-4" />
      ) : (
        <PanelLeftClose className="h-4 w-4" />
      )}
    </Button>
  ) : null;

  const sidebarChrome = (opts: { mobile?: boolean }) => (
    <>
      <div
        className={cn(
          "flex h-14 shrink-0 items-center gap-2 border-b border-sidebar-border",
          collapsed && !opts.mobile ? "justify-center px-2" : "px-3",
        )}
      >
        <div className="min-w-0 flex-1">
          <SidebarBrand
            appName={appName}
            appLogo={appLogo}
            logo={logo}
            showLogo={resolved.showLogo !== false}
            showAppName={resolved.showAppName !== false}
            collapsed={collapsed && !opts.mobile}
          />
        </div>
        {opts.mobile ? (
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setMobileOpen(false)}
            aria-label={m.closeNavigation}
            data-testid="app-shell-mobile-close"
            testID="app-shell-mobile-close"
          >
            <X className="h-5 w-5" />
          </Button>
        ) : (
          // Expanded: collapse sits beside the logo. Collapsed: the rail's
          // header is the logo mark alone; expand moves to the rail's foot.
          !collapsed ? (
            <div className="flex shrink-0 items-center gap-0.5">
              {collapseToggle}
              {optionsControl}
            </div>
          ) : null
        )}
      </div>

      {collapsed && !opts.mobile ? (
        collapsedHeaderSlot ? (
          <div className="shrink-0 border-b border-sidebar-border p-2">
            {collapsedHeaderSlot}
          </div>
        ) : null
      ) : headerSlot ? (
        <div className="shrink-0 border-b border-sidebar-border">
          {headerSlot}
        </div>
      ) : null}

      <SidebarNav
        navItems={navItems}
        contextualNavItems={
          (
            opts.mobile
              ? sidebarMode !== "off"
              : sidebarMode === "sidebar" || sidebarMode === "section"
          )
            ? sidebarItems
            : undefined
        }
        nest={navStyle !== "page-tree" && (sidebarMode === "sidebar" || (opts.mobile && subNavOn))}
        tree={navStyle === "page-tree"}
        contextualNavLabel={sidebarAncestor?.label ?? derived?.current.label}
        subActive={subActive}
        secondaryNavItems={secondaryNavItems}
        secondaryNavLabel={secondaryNavLabel}
        showSecondary={showSecondary}
        collapsed={collapsed && !opts.mobile}
        density={density}
        onNavClick={opts.mobile ? () => setMobileOpen(false) : undefined}
        linkComponent={linkComponent}
        activePath={activePath}
        isActive={isActive}
      />

      {opts.mobile && headerLinkItems.length > 0 ? (
        // The top bar's links on a phone: a group at the foot of the drawer.
        <nav
          aria-label={m.headerNavigation}
          className="border-t border-sidebar-border px-2 py-2"
          data-testid="app-shell-header-items-drawer"
        >
          <ul className="space-y-0.5">
            {headerLinkItems.map((item) => (
              <li key={item.to + item.label}>
                <LinkComp
                  href={item.to}
                  onClick={() => setMobileOpen(false)}
                  aria-current={itemIsActive(item, activePath, isActive) ? "page" : undefined}
                  testID={`app-shell-header-drawer-item-${item.label}`}
                  className="flex min-h-11 items-center gap-3 rounded-md px-3 text-sm text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                >
                  <NavIcon item={item} className="h-4 w-4" />
                  <span className="truncate">{item.label}</span>
                </LinkComp>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}

      {(showFooterSlot ||
        showUser ||
        showTheme ||
        (collapsed && (optionsControl || collapseToggle))) &&
      !opts.mobile ? (
        <div className="mt-auto shrink-0 space-y-2 border-t border-sidebar-border p-2">
          {showFooterSlot && !collapsed ? footer : null}
          {showUser ? (
            <div
              className={cn(
                collapsed &&
                  "flex justify-center [&_[data-shell-user-detail]]:hidden",
              )}
            >
              {userSlot}
            </div>
          ) : null}
          <div
            className={cn(
              "flex items-center gap-1",
              collapsed ? "flex-col" : "justify-end",
            )}
          >
            {collapsed ? optionsControl : null}
            {showTheme ? (
              <ThemeToggle testId="app-shell-theme-toggle-desktop" />
            ) : null}
            {collapsed ? collapseToggle : null}
          </div>
        </div>
      ) : null}

      {opts.mobile && (showFooterSlot || showUser || showTheme) ? (
        <div className="mt-auto shrink-0 space-y-2 border-t border-sidebar-border p-3">
          {showFooterSlot ? footer : null}
          {showUser ? userSlot : null}
          {showTheme ? (
            <div className="flex justify-end">
              <ThemeToggle testId="app-shell-theme-toggle-mobile-drawer" />
            </div>
          ) : null}
        </div>
      ) : null}
    </>
  );

  return (
    <div
      data-slot="shell"
      data-density={density}
      data-navigation={navStyle}
      data-frame={frame}
      data-zone={derived?.zone}
      className={cn(
        "flex",
        topTabs && "md:flex-col",
        inset && "md:bg-sidebar",
        scrollWindow ? "min-h-screen" : "h-screen overflow-hidden",
        // Printed, the page is its content: no fixed height or clipping, so it runs onto more pages.
        "print:block print:h-auto print:min-h-0 print:overflow-visible",
      )}
    >
      {/* Desktop top bar (`navigation: "top-tabs"`): the brand, the top-level items as tabs and
          the account. Phones keep their own top bar, drawer and bottom bar. */}
      {topTabs ? (
        <div
          data-slot="shell-top-tabs"
          data-testid="app-shell-top-tabs"
          className={cn(
            "hidden h-14 shrink-0 items-center gap-4 bg-sidebar px-4 md:flex print:hidden",
            !inset && "border-b border-sidebar-border",
            scrollWindow && "sticky top-0 z-20",
          )}
        >
          <div className="shrink-0">
            <SidebarBrand
              appName={appName}
              appLogo={appLogo}
              logo={logo}
              showLogo={resolved.showLogo !== false}
              showAppName={resolved.showAppName !== false}
              collapsed={false}
            />
          </div>
          {headerSlot ? <div className="min-w-0 max-w-xs shrink-0">{headerSlot}</div> : null}
          <SubNavTabs
            items={showSecondary && secondaryNavItems ? [...navItems, ...secondaryNavItems] : navItems}
            activePath={activePath}
            isActive={isActive}
            linkComponent={linkComponent}
            label={m.primaryNavigation}
            className="h-full min-w-0 flex-1 self-end border-b-0"
          />
          {headerLinks ? <div className="flex shrink-0 items-center">{headerLinks}</div> : null}
          <div className="flex shrink-0 items-center gap-1">
            {optionsControl}
            {showTheme ? <ThemeToggle testId="app-shell-theme-toggle-top" /> : null}
            {showUser ? <div className="flex items-center [&_[data-shell-user-detail]]:hidden">{userSlot}</div> : null}
          </div>
        </div>
      ) : null}

      {/* Desktop sidebar (not printed: navigation is chrome) */}
      {hasSidebar ? (
        <aside
          className={cn(
            "hidden flex-col border-r border-sidebar-border bg-sidebar transition-[width] duration-200 motion-reduce:transition-none md:flex print:hidden",
            inset && "md:border-r-0",
            scrollWindow && "sticky top-0 h-screen",
            railClass,
            sidebarClassName,
          )}
          style={sidebarStyle}
          ref={sidebarRef}
          data-collapsed={collapsed || undefined}
          data-slot="shell-sidebar"
          data-testid="app-shell-sidebar"
        >
          {sidebarChrome({})}
        </aside>
      ) : null}

      {/* Phone drawer: genesis-ui's left Sheet, so Radix owns the modal (focus trap, Escape that
          closes only the topmost layer, scroll lock, the page behind hidden from assistive tech).
          Every row and button in it is at least 44px tall for a thumb. */}
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent
          side="left"
          showCloseButton={false}
          id="app-shell-mobile-nav"
          data-testid="app-shell-mobile-nav"
          aria-describedby={undefined}
          {...(drawerEverywhere ? {} : { overlayClassName: "md:hidden" })}
          className={cn(
            "flex w-72 max-sm:w-72 max-w-[85vw] flex-col gap-0 overflow-y-auto overscroll-contain border-sidebar-border bg-sidebar p-0 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] shadow-none sm:max-w-[85vw]",
            !drawerEverywhere && "md:hidden",
            "motion-reduce:data-[state=closed]:animate-none motion-reduce:data-[state=open]:animate-none",
            "[&_a]:min-h-11 [&_[role=link]]:min-h-11 [&_button]:min-h-11 [&_button]:min-w-11",
          )}
          onOpenAutoFocus={(event) => {
            // Start on the close button rather than the first link, so opening doesn't
            // look like a row was picked.
            const close = (event.currentTarget as HTMLElement | null)?.querySelector<HTMLElement>(
              '[data-testid="app-shell-mobile-close"]',
            );
            if (close) {
              event.preventDefault();
              close.focus();
            }
          }}
          onCloseAutoFocus={(event) => {
            // Radix hands focus back to whatever had it when the drawer opened, which is the
            // body in browsers where a tap doesn't focus a button (Safari). The menu button is
            // always the right place, including after a drawer link navigated: the link closed
            // the drawer, so its focus would otherwise be lost with it.
            // Except when the screen widened past md, which closed the drawer: the menu button
            // is in the hidden phone header then, and focusing it would drop focus on the body,
            // so the desktop sidebar's collapse toggle takes it when there is one.
            event.preventDefault();
            const wide = typeof window.matchMedia === "function" && window.matchMedia(DESKTOP_QUERY).matches;
            (wide && desktopToggleRef.current ? desktopToggleRef.current : mobileOpenButtonRef.current)?.focus();
          }}
        >
          <SheetTitle className="sr-only">{m.navigation}</SheetTitle>
          {sidebarChrome({ mobile: true })}
        </SheetContent>
      </Sheet>

      {/* Main content: the frame (flush, or an inset panel over the sidebar's colour) */}
      <div
        data-slot="shell-frame"
        data-frame={frame}
        className={cn(
          "flex min-w-0 flex-1 flex-col",
          !scrollWindow && "overflow-hidden",
          "print:overflow-visible",
          inset &&
            cn(
              "bg-background md:my-[var(--shell-frame-gap)] md:mr-[var(--shell-frame-gap)] md:min-h-0 md:rounded-[var(--shell-frame-radius)] md:border-[length:var(--shell-frame-border-width)] md:border-border md:shadow-[var(--shell-frame-shadow)]",
              (!hasSidebar || topTabs) && "md:ml-[var(--shell-frame-gap)]",
              topTabs && "md:mt-0",
              "print:m-0 print:rounded-none print:border-0 print:shadow-none",
            ),
        )}
      >
        <header
          data-slot="shell-header"
          className={cn(
            // Clears the notch and the side insets when the app runs edge to edge.
            "flex h-[calc(3.5rem+env(safe-area-inset-top))] items-center gap-3 border-b pt-[env(safe-area-inset-top)] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] print:hidden",
            !bottomBar && "md:hidden",
            scrollWindow && "sticky top-0 z-20 bg-background",
          )}
        >
          <Button
            ref={mobileOpenButtonRef}
            variant="ghost"
            size="icon"
            onClick={() => setMobileOpen(true)}
            aria-label={m.openNavigation}
            aria-expanded={mobileOpen}
            aria-controls="app-shell-mobile-nav"
            data-testid="app-shell-mobile-open"
            testID="app-shell-mobile-open"
          >
            <Menu className="h-5 w-5" />
          </Button>
          {mobileHeaderSlot ? (
            <div className="flex min-w-0 flex-1 items-center">{mobileHeaderSlot}</div>
          ) : (
            <span className="flex-1 truncate font-semibold">{appName}</span>
          )}
          {showTheme ? (
            <ThemeToggle testId="app-shell-theme-toggle-mobile-header" />
          ) : null}
        </header>

        <main
          data-slot="shell-main"
          // When the page scrolls inside <main> (not the window), the keyboard
          // has to be able to reach the scroller even on a page with nothing
          // focusable in it (WCAG 2.1.1; axe scrollable-region-focusable).
          tabIndex={scrollWindow ? undefined : 0}
          className={cn(
            "flex-1",
            !scrollWindow && "overflow-y-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
            showMobileBottom
              ? cn(
                  "pb-[calc(4rem+env(safe-area-inset-bottom))]",
                  // Focus scrolled into view stops above the bottom bar, not under it.
                  !scrollWindow && "scroll-pb-[calc(4rem+env(safe-area-inset-bottom))]",
                  !bottomBar && "md:pb-0 md:scroll-pb-0",
                )
              : "pb-0",
            "print:overflow-visible print:pb-0",
          )}
        >
          {headerLinks && !topTabs ? (
            // The top bar's links on a wide screen without a top bar of its own; phones have them in the drawer.
            <div className="hidden justify-end px-4 pt-3 sm:px-6 md:flex lg:px-8 print:hidden">{headerLinks}</div>
          ) : null}
          {contentParent ? (
            <div
              className="flex min-w-0 items-center px-4 pt-4 sm:px-6 sm:pt-6 lg:px-8 lg:pt-8 print:hidden"
              data-testid="app-shell-parent-nav"
            >
              {/* -ml-3 lines the arrow up with the content's left edge. */}
              <Button
                asChild
                variant="ghost"
                size="sm"
                className="-ml-3 min-w-0 max-w-full"
                testID="app-shell-parent-link"
              >
                <ParentLink
                  href={contentParent.href}
                  aria-label={`Back to ${contentParent.label}`}
                >
                  <ArrowLeft aria-hidden />
                  <span className="truncate">{contentParent.label}</span>
                </ParentLink>
              </Button>
            </div>
          ) : null}
          {/* Page header slot (<AppShellPageHeader>): above the tab row, on
              phones too. Empty and unstyled until a page mounts one. */}
          {hasPageHeader ? (
            <div
              ref={subNavChannel.setHeaderSlot}
              className={cn(
                "min-w-0 px-4 sm:px-6 lg:px-8",
                contentParent ? "pt-2 sm:pt-3 lg:pt-4" : "pt-4 sm:pt-6 lg:pt-8",
              )}
              data-testid="app-shell-page-header"
            />
          ) : null}
          {endOnPhone ? (
            <div
              ref={subNavChannel.setEndSlot}
              className={cn(
                "flex min-w-0 flex-wrap items-center justify-end gap-2 px-4 sm:px-6",
                contentParent || hasPageHeader ? "pt-2 sm:pt-3" : "pt-4 sm:pt-6",
              )}
              data-testid="app-shell-sub-nav-end-phone"
            />
          ) : null}
          {topChildren.length > 0 ? (
            <div
              className={cn(
                "hidden px-4 sm:px-6 md:block lg:px-8",
                !contentParent && !hasPageHeader && "pt-2 sm:pt-3 lg:pt-4",
              )}
            >
              <SubNavTabs
                items={topChildren}
                activePath={activePath}
                isActive={isActive}
                linkComponent={linkComponent}
                label={topHost?.label ?? m.primaryNavigation}
              />
            </div>
          ) : null}
          {subLayout.folded.length > 0 ? (
            <div
              className={cn("px-4 sm:px-6 lg:px-8", (!contentParent || hasPageHeader) && "pt-2 sm:pt-3 lg:pt-4")}
            >
              <SubNavBreadcrumb
                levels={subLayout.folded}
                activePath={activePath}
                isActive={isActive}
                linkComponent={linkComponent}
              />
            </div>
          ) : null}
          {primaryRow ? (
            <div
              className={cn(
                "px-4 sm:px-6 lg:px-8",
                // "bottom" tabs: phones use the bottom bar, unless the app turned it off.
                rowInBar && showMobileBottom && "hidden md:block",
                (!contentParent || hasPageHeader) && subLayout.folded.length === 0 && "pt-2 sm:pt-3 lg:pt-4",
              )}
            >
              <SubNavTabs
                items={primaryRow.items}
                activePath={activePath}
                isActive={isActive}
                linkComponent={linkComponent}
                label={primaryRow.label}
                end={
                  primaryRow === innermostRow && subNavChannel.hasEnd && !endOnPhone ? (
                    <div ref={subNavChannel.setEndSlot} className="flex items-center" />
                  ) : undefined
                }
              />
            </div>
          ) : null}
          {secondaryRow ? (
            <div className="px-4 pt-2 sm:px-6 lg:px-8">
              {/* A second tabbed level: a quieter row on a wide screen, a segmented control on a phone. */}
              <SubNavTabs
                variant="secondary"
                items={secondaryRow.items}
                activePath={activePath}
                isActive={isActive}
                linkComponent={linkComponent}
                label={secondaryRow.label}
                className="hidden md:flex"
                end={
                  subNavChannel.hasEnd && !endOnPhone ? (
                    <div ref={subNavChannel.setEndSlot} className="flex items-center" />
                  ) : undefined
                }
              />
              <SubNavSegmented
                items={secondaryRow.items}
                activePath={activePath}
                isActive={isActive}
                linkComponent={linkComponent}
                label={secondaryRow.label}
                className="md:hidden"
              />
            </div>
          ) : null}
          <div
            className={cn(
              "min-w-0",
              contentPadding && "p-4 sm:p-6 lg:p-8",
              contentPadding && (contentParent || hasPageHeader) && !showTabs && "pt-2 sm:pt-3 lg:pt-4",
              // A list level: its list beside the page on a wide screen.
              listLevel && "md:flex md:items-start md:gap-8",
            )}
          >
            {listLevel ? (
              <SubNavList
                items={listLevel.items}
                activePath={activePath}
                isActive={isActive}
                linkComponent={linkComponent}
                label={listLevel.label}
                className="hidden w-56 shrink-0 md:block"
              />
            ) : null}
            {/* One wrapper either way, so a list showing or not never remounts the page. */}
            <div className={listLevel ? "min-w-0 flex-1" : "contents"}>
              {listLevel ? (
                listItemActive ? (
                  // A phone shows the list's item on its own, with the way back to the list.
                  listLevel.href ? (
                    <div className="mb-3 md:hidden">
                      <LinkComp
                        href={listLevel.href}
                        className="-ml-1 inline-flex min-h-11 items-center gap-1 text-sm font-medium text-muted-foreground hover:text-foreground"
                        testID="app-shell-sub-nav-list-back"
                      >
                        <ArrowLeft className="h-4 w-4" aria-hidden />
                        {listLevel.label}
                      </LinkComp>
                    </div>
                  ) : null
                ) : (
                  // A phone on the list level's own page: the list itself.
                  <SubNavList
                    items={listLevel.items}
                    activePath={activePath}
                    isActive={isActive}
                    linkComponent={linkComponent}
                    label={listLevel.label}
                    variant="page"
                    className="mb-4 md:hidden"
                  />
                )
              ) : null}
              <SubNavContext.Provider value={subNavChannel.channel}>
                {children}
              </SubNavContext.Provider>
              {/* A hub level's own page: its title and intro (the page) first, then a card per child. */}
              {showHub && hubLevel ? (
                <SubNavHub items={hubLevel.items} linkComponent={linkComponent} label={hubLevel.label} className="mt-6" />
              ) : null}
            </div>
          </div>
        </main>

        {showMobileBottom ? (
          <nav
            data-slot="shell-mobile-nav"
            // Padded above the home indicator and inside the side insets in landscape.
            className={cn(
              "fixed bottom-0 left-0 right-0 z-30 flex border-t bg-background pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] print:hidden",
              bottomBar ? "md:justify-center md:[&>*]:max-w-32" : "md:hidden",
            )}
            aria-label={m.primaryNavigation}
            data-testid="app-shell-mobile-bottom-nav"
          >
            {backTarget ? (
              <LinkComp
                href={backTarget.href}
                aria-label={`Back to ${backTarget.label}`}
                className="flex flex-1 flex-col items-center gap-1 py-2 text-xs font-medium text-muted-foreground transition-colors"
                testID="app-shell-mobile-back"
              >
                <ArrowLeft className="h-5 w-5" aria-hidden />
                <span className="max-w-full truncate px-0.5">{backTarget.label}</span>
              </LinkComp>
            ) : null}
            {bottomShown.map((item) => {
              const active = bottomItemActive(item);
              return (
                <LinkComp
                  key={item.to + item.label}
                  href={item.to}
                  title={item.label}
                  // Named by its content, not an aria-label: the visible label
                  // is then always part of the name (WCAG 2.5.3), with the
                  // count read after it.
                  aria-current={active && !bottomNotCurrent ? "page" : undefined}
                  className={cn(
                    "flex flex-1 flex-col items-center gap-1 py-2 text-xs font-medium transition-colors",
                    active ? "text-primary-text" : "text-muted-foreground",
                  )}
                >
                  {subNavOn && item.badge != null ? (
                    <span className="relative">
                      <NavIcon item={item} className="h-5 w-5" />
                      {/* Anchored to the icon's right edge and growing right,
                          so a word badge ("New") never covers the icon. */}
                      <span
                        className="absolute -top-1.5 left-full -ml-1 inline-flex h-4 min-w-4 items-center justify-center whitespace-nowrap rounded-full bg-primary px-1 text-[10px] font-semibold leading-none text-primary-foreground ring-2 ring-background"
                        aria-hidden
                      >
                        {item.badge}
                      </span>
                    </span>
                  ) : (
                    <NavIcon item={item} className="h-5 w-5" />
                  )}
                  <span className="max-w-full truncate px-0.5">
                    {item.label}
                    {subNavOn && item.badge != null ? (
                      <span className="sr-only"> ({item.badge})</span>
                    ) : null}
                  </span>
                </LinkComp>
              );
            })}
            {bottomOverflows ? (
              <button
                type="button"
                onClick={() => setMoreOpen(true)}
                aria-haspopup="dialog"
                aria-expanded={moreOpen}
                // The visible "More" can't show which page is current, so the name says so.
                aria-label={moreActive && !bottomNotCurrent ? m.moreCurrent : undefined}
                className={cn(
                  "flex flex-1 flex-col items-center gap-1 py-2 text-xs font-medium transition-colors",
                  moreActive ? "text-primary-text" : "text-muted-foreground",
                )}
                data-testid="app-shell-mobile-more"
              >
                <Ellipsis className="h-5 w-5" aria-hidden />
                <span className="max-w-full truncate px-0.5">{m.more}</span>
              </button>
            ) : null}
          </nav>
        ) : null}
        {dock != null ? (
          <div
            className={cn(
              "pointer-events-none fixed right-0 z-40 pr-[env(safe-area-inset-right)] print:hidden",
              // Clear of the phone's bottom bar: the same 4rem the page keeps free below it.
              showMobileBottom
                ? cn("bottom-[calc(4rem+env(safe-area-inset-bottom))]", !bottomBar && "md:bottom-0")
                : "bottom-[env(safe-area-inset-bottom)] md:bottom-0",
            )}
            data-testid="app-shell-dock"
          >
            {dock}
          </div>
        ) : null}
        {bottomOverflows ? (
          <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
            <SheetContent
              side="bottom"
              className={cn("pb-[calc(1.5rem+env(safe-area-inset-bottom))]", !bottomBar && "md:hidden")}
              {...(bottomBar ? {} : { overlayClassName: "md:hidden" })}
              data-testid="app-shell-mobile-more-sheet"
            >
              <SheetTitle>{m.more}</SheetTitle>
              <SheetDescription className="sr-only">{m.moreDescription}</SheetDescription>
              <ul className="-mx-2 space-y-0.5">
                {bottomMore.map((item) => {
                  const active = bottomItemActive(item);
                  return (
                    <li key={item.to + item.label}>
                      <LinkComp
                        href={item.to}
                        onClick={() => setMoreOpen(false)}
                        aria-current={active && !bottomNotCurrent ? "page" : undefined}
                        className={cn(
                          "flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors",
                          active
                            ? "bg-accent text-primary-text"
                            : "text-foreground hover:bg-accent hover:text-accent-foreground",
                        )}
                      >
                        <NavIcon item={item} className="h-5 w-5 shrink-0" />
                        <span className="min-w-0 flex-1 truncate">{item.label}</span>
                        {item.badge != null ? (
                          <Badge variant="secondary" className="shrink-0">
                            {item.badge}
                          </Badge>
                        ) : null}
                      </LinkComp>
                    </li>
                  );
                })}
              </ul>
            </SheetContent>
          </Sheet>
        ) : null}
      </div>
    </div>
  );
}

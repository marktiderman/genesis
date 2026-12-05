/**
 * `<SiteEditor>`: the visual editor for a genesis-sites site.
 *
 *   <SiteEditor siteId="riverside" store={store} brand={brand} />
 *
 * Puck runs the canvas, drag and drop, the fields and the history; every
 * panel around it is Genesis UI. The canvas is an iframe drawn by each
 * section's own renderer with the site's stylesheet and the brand's theme;
 * "Preview" runs the real `/web` request handler. Drafts autosave by
 * compare-and-swap; publishing runs the checks first, and holds the canvas
 * and the autosaves while it runs. `readOnly` opens a site to look at only.
 */
import * as React from "react";
import { Puck, createUsePuck, type Data, type Permissions } from "@puckeditor/core";
import { Monitor, Redo2, Smartphone, Tablet, Undo2 } from "lucide-react";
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
import { Alert, AlertDescription, AlertTitle } from "@marktiderman/genesis-ui/alert";
import { Button } from "@marktiderman/genesis-ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@marktiderman/genesis-ui/dialog";
import { Spinner } from "@marktiderman/genesis-ui/spinner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@marktiderman/genesis-ui/tabs";
import { cn } from "@marktiderman/genesis-ui/utils";
import { genesisBrand } from "@marktiderman/genesis-design-system";
import type { FormsResolver, ResolvedForm } from "../core/forms";
import { migratePage, migrateSite } from "../core/migrate";
import { PageDoc, SiteDoc, type MenuItem, type Redirect, type PageKind, type PageMeta, type Release, type ReleaseMeta } from "../core/schemas";
import type { SiteCheckLevels, SiteIssue } from "../core/a11y";
import { brandDisplayName, siteTheme, stableHash, themeCss, type BrandInput } from "../core/theme";
import type { ReservedPaths } from "../core/urls";
import { AssetPicker } from "./asset-picker";
import { scrollCanvasTo } from "./canvas-dom";
import { Autosaver, type AutosaveState } from "./autosave";
import { createEditorConfig, friendlyIssue, type CanvasMetadata } from "./config";
import { countTypes, fromEditorData, h1SectionId, placeholderSnapshot, toEditorData, type EditorData, type FromItemOptions } from "./data";
import { EditorLockContext, genesisOverrides } from "./overrides";
import { isLandingPage, landingDirectory } from "../core/landing";
import { LandingPanel } from "./landing-panel";
import { PagesPanel, menuItemProblems, type NewPageRequest } from "./pages-panel";
import { redirectDestinations, type RedirectDestination } from "../core/redirects";
import { RedirectsPanel } from "./redirects-panel";
import { SearchPanel } from "./search-panel";
import { loadSiteCss, renderPreview, styleText } from "./preview";
import { PublishPanel } from "./publish-panel";
import { EditorServicesContext, type EditorAssets, type EditorServices, type FormOption, type PickedImage } from "./services";
import { LandingDirectoryError, checkSite, pathProblems, createLandingPage, moveLandingPage, movePageInList, publishSite, renamePage, setLandingDirectory, type EditorSiteStore } from "./site-actions";

const usePuck = createUsePuck();

/** Hashes of what each draft may hold once only our own publish has touched it (`resync`). */
interface PublishedDrafts {
  site: string[];
  page: string[];
}

export interface SiteEditorProps {
  siteId: string;
  /** Any `SiteStore`: the Supabase one signed in as the editor, or the memory store. */
  store: EditorSiteStore;
  /** The site's brand: the canvas theme, and what a publish checks contrast against. */
  brand: BrandInput;
  /** Resolves form embeds' slugs, for the canvas and preview, and checks each one exists before a publish. */
  forms?: FormsResolver;
  /** The forms a form section can show, for its picker; without it, the form's slug is typed in. */
  listForms?: () => Promise<readonly FormOption[]>;
  /**
   * The publish checks the app chooses: sample pictures left in a section
   * (`sampleImages`) and form sections naming no form the host has
   * (`missingForms`). Each blocks, warns or is off; left out, it warns.
   */
  checks?: SiteCheckLevels;
  /** The asset library and upload, beside the store's `putAsset`. */
  assets?: EditorAssets;
  /** After each publish. */
  onPublish?: (release: Release) => void;
  /** The host's page for the brand's fonts, colours and logo; the Pages tab links to it. */
  brandSettingsHref?: string;
  /**
   * Whether anything isn't saved yet (waiting, saving, a conflict, a failed save, or a change that
   * can't be saved until it's fixed). Block your app's own navigation while it's true: closing the
   * tab is already guarded, and unmounting the editor saves what it can but can't ask.
   */
  onDirtyChange?: (dirty: boolean) => void;
  /**
   * The page the editor has open, each time it opens another or the open page's path changes
   * (`{ id, path }`): for the host's own panels about the page, since the editor switches pages
   * without the host's route changing.
   */
  onPageChange?: (page: { id: string; path: string }) => void;
  /** Paths the site can't use (default: the store's own rule). */
  reserved?: ReservedPaths;
  /** Where new landing pages go on a site that hasn't chosen (`site.landing` unset); default `/go`. */
  landingDirectory?: string;
  /**
   * Places the host app publishes on the site's address that a redirect can go to, listed in the
   * Redirects picker after the site's own pages and landing pages: `{ group: "Forms", label:
   * "Feedback", path: "/f/feedback" }`. A `path` is a site path or a full URL.
   */
  destinations?: readonly RedirectDestination[];
  /** A link to the host's preview route for a page path (opens in a new tab). */
  previewUrl?: (path: string) => string;
  /** Milliseconds after the last change before a save (default 800). */
  autosaveDelay?: number;
  /** The page to open first (default: the home page). */
  initialPageId?: string;
  /**
   * The URL of the package's site stylesheet (`@marktiderman/genesis-sites/sites.css`, for example
   * Vite's `?url` import, or `/_gs/sites.<hash>.css` where `handleSiteRequest` is mounted). Without it
   * the canvas loads the stylesheet from the renderer's bundled assets, a larger download.
   */
  siteStylesheet?: string;
  /**
   * View only: the canvas, fields and SEO can't be changed, there is no Add, no
   * page actions, no Publish and no Roll back, and nothing is ever saved. For
   * someone who may see the drafts but not edit them.
   */
  readOnly?: boolean;
  className?: string;
}

interface OpenPage {
  id: string;
  path: string;
  kind: PageKind;
  data: EditorData;
  placeholders: Map<string, string>;
}

type Viewport = "desktop" | "tablet" | "phone";
/** The width each device draws the page at; the canvas scales it down to fit the space it has. */
const VIEWPORTS: Record<Viewport, { width: number; label: string }> = {
  desktop: { width: 1280, label: "Desktop" },
  tablet: { width: 768, label: "Tablet" },
  phone: { width: 390, label: "Phone" },
};

/**
 * The canvas at the chosen device's width. Puck's own canvas (which sizes and zooms the frame) isn't
 * part of its composable API, so the frame is drawn here at the device's width and scaled down
 * to the space beside the panels: a desktop page lays out as on a desktop, not at the ~700px left.
 */
function SizedCanvas({ viewport, children }: { viewport: Viewport; children: React.ReactNode }) {
  const outer = React.useRef<HTMLDivElement>(null);
  const [box, setBox] = React.useState<{ width: number; height: number } | null>(null);
  React.useLayoutEffect(() => {
    const el = outer.current;
    if (!el) return;
    const measure = () => setBox({ width: el.clientWidth, height: el.clientHeight });
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const width = VIEWPORTS[viewport].width;
  const gutter = 16;
  const scale = box && box.width > 0 ? Math.min(1, (box.width - gutter * 2) / width) : 1;
  // Puck draws each section's toolbar inside the frame: keep it at its own size when the frame is scaled.
  React.useEffect(() => {
    const doc = outer.current?.querySelector("iframe")?.contentDocument;
    doc?.documentElement?.style.setProperty("--gs-canvas-unzoom", String(1 / scale));
  });
  return (
    <div ref={outer} className="absolute inset-0 overflow-hidden" data-gs-viewport={viewport} data-gs-canvas-scale={scale.toFixed(3)}>
      <div
        style={{
          width,
          height: box ? Math.max(0, box.height - gutter) / scale : "100%",
          transform: scale === 1 ? undefined : `scale(${scale})`,
          transformOrigin: "top left",
          marginLeft: box ? Math.max(gutter, (box.width - width * scale) / 2) : undefined,
          marginTop: gutter / 2,
        }}
        className="bg-background shadow-sm"
      >
        {children}
      </div>
    </div>
  );
}

const token = (name: string) => `hsl(var(--${name}))`;
/**
 * Puck's own panels (the outline, list fields) on the app's theme tokens, light or dark: Puck
 * ships light colours, so in a dark app its selected row drew white text on white.
 */
const PUCK_THEME = {
  "--puck-color-surface": token("background"),
  "--puck-color-surface-muted": token("muted"),
  "--puck-color-surface-subtle": token("muted"),
  "--puck-color-surface-inverse": token("foreground"),
  "--puck-color-border": token("border"),
  "--puck-color-border-hover": token("muted-foreground"),
  "--puck-color-border-muted": token("border"),
  "--puck-color-border-inverse": token("muted-foreground"),
  "--puck-color-text": token("foreground"),
  "--puck-color-text-secondary": token("muted-foreground"),
  "--puck-color-text-muted": token("muted-foreground"),
  "--puck-color-text-subtle": token("muted-foreground"),
  "--puck-color-text-inverse": token("background"),
  "--puck-color-interactive": token("primary"),
  "--puck-color-interactive-hover": token("primary"),
  "--puck-color-interactive-active": token("primary"),
  "--puck-color-interactive-subtle": token("accent"),
  "--puck-color-interactive-soft": token("accent"),
  "--puck-color-interactive-soft-hover": token("accent"),
  "--puck-color-interactive-neutral-hover": token("accent"),
  "--puck-color-focus-ring": token("ring"),
  "--puck-color-selection-border": token("ring"),
} as React.CSSProperties;

const LOCKED: Permissions = { drag: false, duplicate: false, delete: false, edit: false, insert: false };
const UNLOCKED: Permissions = { drag: true, duplicate: true, delete: true, edit: true, insert: true };

/** Save what is waiting, then stop: unmounting can't wait, so this is best effort. */
function saveAndDispose(saver: Autosaver<unknown> | null) {
  if (!saver) return;
  if (!saver.dirty) return saver.dispose();
  saver.resume();
  saver
    .flush()
    .catch((err: unknown) => console.warn("[genesis-sites/editor] closed with changes that couldn't be saved.", err))
    .finally(() => saver.dispose());
}

type SaveStatus = AutosaveState<unknown>["status"] | "invalid";

const SAVE_LABEL: Record<SaveStatus, string> = {
  saved: "All changes saved",
  pending: "Unsaved changes",
  saving: "Saving…",
  conflict: "Someone else saved: choose a version",
  error: "Couldn't save; retrying",
  invalid: "Not saved: fix the problem shown",
};

function worst(...states: (AutosaveState<unknown> | null)[]): AutosaveState<unknown>["status"] {
  const order: AutosaveState<unknown>["status"][] = ["conflict", "error", "saving", "pending", "saved"];
  for (const s of order) if (states.some((x) => x?.status === s)) return s;
  return "saved";
}

/**
 * The site's stylesheet and theme in the canvas iframe. The returned override changes identity
 * when the stylesheet, theme, scheme or language does, and Puck then remounts the frame's root,
 * which is when the effect below runs again (so it depends on `document` only).
 */
function useCanvasFrame(css: string | null, href: string | undefined, theme: string, dark: boolean, lang: string) {
  return React.useCallback(
    ({ children, document }: { children: React.ReactNode; document?: Document }) => {
      // eslint-disable-next-line react-hooks/rules-of-hooks
      React.useEffect(() => {
        if (!document) return;
        const nodes: HTMLElement[] = [];
        if (href) {
          const link = document.createElement("link");
          link.rel = "stylesheet";
          link.href = href;
          link.dataset.gsSiteCss = "";
          nodes.push(link);
        } else if (css) {
          const site = document.createElement("style");
          site.dataset.gsSiteCss = "";
          site.textContent = styleText(css);
          nodes.push(site);
        }
        const vars = document.createElement("style");
        vars.dataset.gsTheme = "";
        // Raised above the host app's own :root variables, which Puck copies into the frame (and may copy again later).
        vars.textContent = styleText(
          theme.replace(/:root/g, "html:root") +
            // The section toolbar stays its own size when the canvas scales the frame down (SizedCanvas).
            '\n[class*="DraggableComponent-actions"]{transform:scale(var(--gs-canvas-unzoom,1))!important;transform-origin:top right}' +
            // A section's toolbar sits above it; room above the first section (the header) keeps it off the header's buttons.
            "\n[data-puck-entry]{padding-top:calc(52px * var(--gs-canvas-unzoom,1))}",
        );
        nodes.push(vars);
        for (const n of nodes) document.head.appendChild(n);
        // Puck copies the host app's stylesheets into the frame (its own canvas styles are among them) and copies
        // them again as they change; the site's styles stay last, so the canvas draws what publishes.
        const keepLast = new MutationObserver(() => {
          const last = document.head.lastElementChild;
          if (last && !nodes.includes(last as HTMLElement)) for (const n of nodes) document.head.appendChild(n);
        });
        keepLast.observe(document.head, { childList: true });
        const html = document.documentElement;
        html.lang = lang;
        html.dataset.gsSite = "";
        html.classList.toggle("dark", dark);
        document.body.classList.add("bg-background", "font-sans", "text-foreground", "antialiased");
        return () => {
          keepLast.disconnect();
          for (const n of nodes) n.remove();
        };
      }, [document]);
      return <>{children}</>;
    },
    [css, href, theme, dark, lang],
  );
}

type PageHistory = { histories: { state: Record<string, unknown>; id?: string }[]; index: number };

/** Keeps the open page's undo history, so switching pages and back doesn't lose it. */
function HistoryKeeper({ pageId, store }: { pageId: string; store: Map<string, PageHistory> }) {
  const histories = usePuck((s) => s.history.histories);
  const index = usePuck((s) => s.history.index);
  React.useEffect(() => {
    store.set(pageId, { histories: histories as PageHistory["histories"], index });
  }, [pageId, store, histories, index]);
  return null;
}

/**
 * The history a page reopens with: the one it had, when its current state is
 * still the page as opened (a reload or a publish's migration starts afresh).
 */
function initialHistoryFor(store: Map<string, PageHistory>, pageId: string, data: unknown, options: FromItemOptions): PageHistory | undefined {
  const kept = store.get(pageId);
  const current = kept?.histories[kept.index]?.state as { data?: unknown } | undefined;
  if (!kept || !current?.data) return undefined;
  // Compared as saved documents: the editor's copy and the reloaded one differ in key order and defaults.
  const saved = (d: unknown) => stableJson(fromEditorData(d as never, options));
  return saved(current.data) === saved(data) ? kept : undefined;
}

function stableJson(value: unknown): string {
  return JSON.stringify(value, (_k, v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b))) : v));
}

function Toolbar({ siteName, pageTitle, titleId, saveStatus, mode, viewport, onViewport, onPreview }: { siteName: string; pageTitle: string; titleId: string; saveStatus: SaveStatus; mode: "edit" | "publishing" | "view"; viewport: Viewport; onViewport(v: Viewport): void; onPreview(): void }) {
  const history = usePuck((s) => s.history);
  const dispatch = usePuck((s) => s.dispatch);
  const choose = (v: Viewport) => {
    onViewport(v);
    dispatch({ type: "setUi", ui: (ui) => ({ viewports: { ...ui.viewports, current: { width: VIEWPORTS[v].width, height: "auto" } } }), recordHistory: false });
  };
  return (
    <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-background px-3 py-2">
      <div className="flex min-w-0 flex-col">
        <span className="truncate text-xs text-muted-foreground">{siteName}</span>
        <span id={titleId} tabIndex={-1} className="truncate text-sm font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring">
          {pageTitle}
        </span>
      </div>
      <div className="flex items-center gap-1" role="toolbar" aria-label="Editor">
        <Button type="button" size="icon" variant="ghost" aria-label="Undo" title="Undo (Ctrl+Z)" disabled={mode !== "edit" || !history.hasPast} onClick={() => history.back()}>
          <Undo2 className="h-4 w-4" />
        </Button>
        <Button type="button" size="icon" variant="ghost" aria-label="Redo" title="Redo (Ctrl+Shift+Z)" disabled={mode !== "edit" || !history.hasFuture} onClick={() => history.forward()}>
          <Redo2 className="h-4 w-4" />
        </Button>
        <span className="mx-1 h-6 w-px bg-border" aria-hidden />
        {(["desktop", "tablet", "phone"] as const).map((v) => {
          const Icon = v === "desktop" ? Monitor : v === "tablet" ? Tablet : Smartphone;
          return (
            <Button key={v} type="button" size="icon" variant={viewport === v ? "secondary" : "ghost"} aria-label={`${VIEWPORTS[v].label} width`} aria-pressed={viewport === v} onClick={() => choose(v)}>
              <Icon className="h-4 w-4" />
            </Button>
          );
        })}
      </div>
      <div className="flex items-center gap-2">
        <span role="status" className={cn("text-xs", saveStatus === "conflict" || saveStatus === "error" || saveStatus === "invalid" ? "text-destructive" : "text-muted-foreground")}>
          {mode === "view" ? "View only" : mode === "publishing" ? "Publishing…" : SAVE_LABEL[saveStatus]}
        </span>
        <Button type="button" size="sm" variant="outline" onClick={onPreview}>
          Preview
        </Button>
      </div>
    </header>
  );
}

/** Selects the footer's first section (from the Pages panel's "Edit the footer"). */
function useSelectFooter() {
  const dispatch = usePuck((s) => s.dispatch);
  const getSelectorForId = usePuck((s) => s.getSelectorForId);
  const footer = usePuck((s) => (s.appState.data.root.props as EditorData["root"]["props"] | undefined)?.footer);
  return () => {
    const first = footer?.[0];
    const selector = first ? getSelectorForId(first.props.id) : undefined;
    if (selector) dispatch({ type: "setUi", ui: { itemSelector: selector, rightSideBarVisible: true } });
  };
}

/** After "Show" opened another page: select the section it was for, and bring it into view. */
function PendingShow({ pending }: { pending: React.MutableRefObject<string | null> }) {
  const dispatch = usePuck((s) => s.dispatch);
  const getSelectorForId = usePuck((s) => s.getSelectorForId);
  React.useEffect(() => {
    const id = pending.current;
    if (!id) return;
    const selector = getSelectorForId(id);
    if (!selector) return;
    pending.current = null;
    dispatch({ type: "setUi", ui: { itemSelector: selector, rightSideBarVisible: true } });
    scrollCanvasTo(id);
  });
  return null;
}

/** Selecting a section on the canvas opens its fields. */
function SelectionWatcher({ onSelect }: { onSelect(): void }) {
  const selected = usePuck((s) => s.selectedItem?.props.id as string | undefined);
  React.useEffect(() => {
    if (selected) onSelect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected]);
  return null;
}

function PagesTab(props: Omit<React.ComponentProps<typeof PagesPanel>, "onEditFooter"> & { onFooter(): void }) {
  const selectFooter = useSelectFooter();
  return (
    <PagesPanel
      {...props}
      onEditFooter={() => {
        selectFooter();
        props.onFooter();
      }}
    />
  );
}

/**
 * The visual editor.
 *
 * @stability Beta
 */
export function SiteEditor({ siteId, store, brand, forms, listForms, checks, assets, onPublish, brandSettingsHref, reserved, landingDirectory: defaultLanding, destinations, previewUrl, autosaveDelay, initialPageId, siteStylesheet, readOnly = false, onDirtyChange, onPageChange, className }: SiteEditorProps) {
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [site, setSite] = React.useState<SiteDoc | null>(null);
  const [pages, setPages] = React.useState<PageMeta[]>([]);
  const [open, setOpen] = React.useState<OpenPage | null>(null);
  const [editorKey, setEditorKey] = React.useState(0);
  const histories = React.useRef(new Map<string, PageHistory>()).current;
  const [siteState, setSiteState] = React.useState<AutosaveState<SiteDoc> | null>(null);
  const [pageState, setPageState] = React.useState<AutosaveState<PageDoc> | null>(null);
  const [invalid, setInvalid] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [notice, setNotice] = React.useState<{ tone: "error" | "info"; text: string } | null>(null);
  const [css, setCss] = React.useState<string | null>(null);
  const [h1Id, setH1Id] = React.useState<string | null>(null);
  const [formMap, setFormMap] = React.useState<ReadonlyMap<string, ResolvedForm | null>>(new Map());
  const [issues, setIssues] = React.useState<SiteIssue[] | null>(null);
  const [checking, setChecking] = React.useState(false);
  const [publishing, setPublishing] = React.useState(false);
  const [releases, setReleases] = React.useState<ReleaseMeta[]>([]);
  const [liveId, setLiveId] = React.useState<string | null>(null);
  /** The pages in the live release, for the landing pages' Published/Draft state. */
  const [liveIds, setLiveIds] = React.useState<ReadonlySet<string> | null>(null);
  const [leftTab, setLeftTab] = React.useState(readOnly ? "outline" : "add");
  const [rightTab, setRightTab] = React.useState("edit");
  const [viewport, setViewport] = React.useState<Viewport>("desktop");
  const [picker, setPicker] = React.useState<{ current?: PickedImage; altElsewhere?: boolean; resolve(v: PickedImage | null): void } | null>(null);
  const [preview, setPreview] = React.useState<{ mode: "preview" | "live"; path: string; html: string | null; note?: string } | null>(null);

  /** A section a check's "Show" asked for on another page: selected once that page is open. */
  const pendingShow = React.useRef<string | null>(null);
  const siteSaver = React.useRef<Autosaver<SiteDoc> | null>(null);
  const pageSaver = React.useRef<Autosaver<PageDoc> | null>(null);
  /** The page `pageSaver` saves: a change from an editor still showing another page is never fed to it. */
  const pageSaverFor = React.useRef<string | null>(null);
  const counts = React.useRef<ReadonlyMap<string, number>>(new Map());
  const focusTitle = React.useRef(false);
  const titleId = React.useId();
  const [announcement, setAnnouncement] = React.useState("");
  /** The menu as typed, while it has a link that can't be saved yet (null: the saved menu). */
  const [menuDraft, setMenuDraft] = React.useState<MenuItem[] | null>(null);

  // Nothing changes on the canvas while a publish runs, or ever in view-only mode.
  const locked = readOnly || publishing;
  const lockedRef = React.useRef(locked);
  lockedRef.current = locked;

  const kind = open?.kind ?? "page";
  const editor = React.useMemo(() => createEditorConfig({ kind, counts: () => counts.current, readOnly: () => lockedRef.current }), [kind]);
  // Slot props of every registered section, whatever the page kind, for reading and writing documents.
  const slotKeys = React.useMemo(() => createEditorConfig().slotKeys, []);
  const theme = React.useMemo(() => {
    try {
      return siteTheme(brand, site?.theme ?? {});
    } catch (err) {
      console.error("[genesis-sites/editor] the brand can't make a theme; the canvas uses Genesis's default.", err);
      return siteTheme({ ...genesisBrand, name: brandDisplayName(brand) }, site?.theme ?? {});
    }
  }, [brand, site?.theme]);
  const iframe = useCanvasFrame(css, siteStylesheet, themeCss(theme), theme.colorScheme === "dark", site?.lang ?? "en");

  // ── Loading ───────────────────────────────────────────────────────────────
  const loadPage = React.useCallback(
    async (pageId: string, siteDoc: SiteDoc) => {
      const draft = await store.getPageDraft(pageId);
      if (!draft) throw new Error("That page no longer exists, or you can't edit it.");
      // Edits made to the page being left while this one loaded: save them before letting go of its saver.
      const previous = pageSaver.current;
      if (previous) {
        try {
          await previous.flush();
        } catch (err) {
          throw new Error(`The page you're leaving has a change that isn't saved: ${(err as Error).message}`);
        }
        previous.dispose();
      }
      const saver = readOnly ? null : new Autosaver<PageDoc>({ rev: draft.rev, save: (rev, doc) => store.savePageDraft(pageId, rev, doc), delay: autosaveDelay ?? 800, onState: setPageState }, draft.doc);
      pageSaver.current = saver;
      pageSaverFor.current = pageId;
      setPageState(saver?.current ?? null);
      const placeholders = placeholderSnapshot(draft.doc.content);
      placeholderSnapshot(siteDoc.header, placeholders);
      placeholderSnapshot(siteDoc.footer, placeholders);
      const data = toEditorData(draft.doc, siteDoc, slotKeys);
      counts.current = countTypes(data);
      setH1Id(h1SectionId(data.content));
      setInvalid(null);
      setOpen({ id: pageId, path: draft.path, kind: draft.kind, data, placeholders });
      setEditorKey((k) => k + 1);
    },
    [store, autosaveDelay, slotKeys, readOnly],
  );

  const refreshPublishing = React.useCallback(async () => {
    const [list, live] = await Promise.all([store.listReleases(siteId), store.getLive(siteId)]);
    setReleases(list);
    setLiveId(live?.id ?? null);
    setLiveIds(new Set(live?.snapshot.pages.map((p) => p.id) ?? []));
  }, [store, siteId]);

  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const draft = await store.getDraft(siteId);
        if (!draft) throw new Error(`There's no site "${siteId}", or you can't edit it.`);
        const list = await store.listPages(siteId);
        if (cancelled) return;
        siteSaver.current?.dispose();
        const saver = readOnly ? null : new Autosaver<SiteDoc>({ rev: draft.rev, save: (rev, doc) => store.saveSiteDraft(siteId, rev, doc), delay: autosaveDelay ?? 800, onState: setSiteState }, draft.site);
        siteSaver.current = saver;
        setSiteState(saver?.current ?? null);
        setSite(draft.site);
        setPages(list);
        const first = list.find((p) => p.id === initialPageId) ?? list.find((p) => p.path === "/") ?? list[0];
        if (first) await loadPage(first.id, draft.site);
        await refreshPublishing();
      } catch (err) {
        if (!cancelled) setLoadError((err as Error).message);
      }
    })();
    if (!siteStylesheet) loadSiteCss().then(setCss, (err: unknown) => console.error("[genesis-sites/editor] the site stylesheet didn't load; the canvas is unstyled.", err));
    return () => {
      cancelled = true;
      // Leaving (or switching site) mid-edit: what is waiting still goes to the store.
      saveAndDispose(siteSaver.current as Autosaver<unknown> | null);
      saveAndDispose(pageSaver.current as Autosaver<unknown> | null);
      siteSaver.current = null;
      pageSaver.current = null;
    };
    // Reload only for another site, store or mode.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [siteId, store, readOnly]);

  // Nothing unsaved is lost by closing the tab without being asked.
  const menuInvalid = menuDraft !== null && !menuDraft.every((i) => menuItemProblems(i).length === 0);
  React.useEffect(() => {
    const guard = (e: BeforeUnloadEvent) => {
      if (siteSaver.current?.dirty || pageSaver.current?.dirty || invalid || menuInvalid) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [invalid, menuInvalid]);

  // Tell the host when there are unsaved changes, so it can ask before a route change.
  const dirty = !readOnly && (worst(siteState, pageState) !== "saved" || Boolean(invalid) || menuInvalid);
  const dirtyReported = React.useRef(false);
  const onDirtyChangeRef = React.useRef(onDirtyChange);
  onDirtyChangeRef.current = onDirtyChange;
  React.useEffect(() => {
    if (dirty === dirtyReported.current) return;
    dirtyReported.current = dirty;
    onDirtyChangeRef.current?.(dirty);
  }, [dirty]);

  const onPageChangeRef = React.useRef(onPageChange);
  onPageChangeRef.current = onPageChange;
  const openId = open?.id;
  const openPath = open?.path;
  React.useEffect(() => {
    if (openId !== undefined && openPath !== undefined) onPageChangeRef.current?.({ id: openId, path: openPath });
  }, [openId, openPath]);

  // Forms on the page, for the canvas.
  const formSlugs = React.useMemo(() => {
    const slugs = new Set<string>();
    for (const item of open?.data.content ?? []) if (item.type.startsWith("form-embed") && typeof item.props.form === "string") slugs.add(item.props.form);
    return [...slugs].sort().join(",");
  }, [open]);
  React.useEffect(() => {
    if (!forms || !formSlugs) return;
    let cancelled = false;
    Promise.all(formSlugs.split(",").map(async (slug) => [slug, await Promise.resolve(forms(slug, { siteId, pagePath: open?.path ?? "/", mode: "preview" })).catch(() => null)] as const)).then((entries) => {
      if (!cancelled) setFormMap(new Map(entries));
    });
    return () => {
      cancelled = true;
    };
  }, [forms, formSlugs, siteId, open?.path]);

  // ── Changes ───────────────────────────────────────────────────────────────
  const onChange = React.useCallback(
    (data: Data) => {
      // An editor still showing the page being left (between a page switch and the remount) saves nothing.
      if (!open || !site || readOnly || pageSaverFor.current !== open.id) return;
      const editorData = data as unknown as EditorData;
      counts.current = countTypes(editorData);
      setH1Id(h1SectionId(editorData.content ?? []));
      const result = fromEditorData(data as never, { slotKeys: slotKeys, placeholders: open.placeholders });
      const page = PageDoc.safeParse(result.page);
      const current = siteSaver.current?.latest ?? site;
      const nextSite = SiteDoc.safeParse({ ...current, header: result.header, footer: result.footer });
      const problems = [
        ...(page.success ? [] : page.error.issues.map((i) => (i.path.join(".") === "root.props.title" ? "The page needs a title." : friendlyIssue(i as never)))),
        ...(nextSite.success ? [] : nextSite.error.issues.map((i) => `Site ${friendlyIssue(i as never)}`)),
      ];
      setInvalid(problems.length ? problems.join(" ") : null);
      if (page.success) {
        // The parsed document, so what is stored has the schema's key order and an unchanged page compares equal.
        pageSaver.current?.update(page.data);
        const title = page.data.root.props.title;
        setPages((list) => (list.some((p) => p.id === open.id && p.title !== title) ? list.map((p) => (p.id === open.id ? { ...p, title } : p)) : list));
      }
      if (nextSite.success && (stableHash(current.header) !== stableHash(nextSite.data.header) || stableHash(current.footer) !== stableHash(nextSite.data.footer))) {
        siteSaver.current?.update(nextSite.data);
        setSite(nextSite.data);
      }
    },
    [open, site, slotKeys, readOnly],
  );

  const onNavChange = React.useCallback(
    (nav: MenuItem[]) => {
      const current = siteSaver.current?.latest ?? site;
      if (!current || readOnly) return;
      const next = SiteDoc.safeParse({ ...current, nav });
      if (!next.success) return setNotice({ tone: "error", text: `The menu can't be saved: ${next.error.issues[0]?.message ?? "invalid"}` });
      siteSaver.current?.update(next.data);
      setSite(next.data);
    },
    [site, readOnly],
  );

  /** The Redirects section's change: saved with the site, or why it can't be. */
  const onRedirectsChange = React.useCallback(
    (redirects: Redirect[]): string | null => {
      const current = siteSaver.current?.latest ?? site;
      if (!current || readOnly) return "This site can't be changed here.";
      const next = SiteDoc.safeParse({ ...current, redirects });
      if (!next.success) return `The redirects can't be saved: ${next.error.issues[0]?.message ?? "invalid"}`;
      siteSaver.current?.update(next.data);
      setSite(next.data);
      return null;
    },
    [site, readOnly],
  );

  /** The Search and sharing section's change: saved with the site, or why it can't be. */
  const onSeoChange = React.useCallback(
    (seo: SiteDoc["seo"]): string | null => {
      const current = siteSaver.current?.latest ?? site;
      if (!current || readOnly) return "This site can't be changed here.";
      const next = SiteDoc.safeParse({ ...current, seo });
      if (!next.success) return `The settings can't be saved: ${next.error.issues[0]?.message ?? "invalid"}`;
      siteSaver.current?.update(next.data);
      setSite(next.data);
      return null;
    },
    [site, readOnly],
  );

  /** The menu editor's every edit: kept as typed, and saved whenever every link is valid. */
  const onMenuEdit = React.useCallback(
    (items: MenuItem[]) => {
      // The menu stays as typed (a space after a word survives); the saved copy is trimmed.
      setMenuDraft(items);
      if (items.every((i) => menuItemProblems(i).length === 0)) onNavChange(items.map((i) => ({ label: i.label.trim(), href: i.href.trim() })));
    },
    [onNavChange],
  );

  /** Save everything now; false (with a notice) when something can't be. */
  const flushAll = React.useCallback(async (): Promise<boolean> => {
    if (invalid) {
      setNotice({ tone: "error", text: `Fix this first: ${invalid}` });
      return false;
    }
    if (menuInvalid) {
      setNotice({ tone: "error", text: "Fix the menu first: a link there can't be saved yet." });
      return false;
    }
    try {
      await Promise.all([pageSaver.current?.flush(), siteSaver.current?.flush()]);
      return true;
    } catch (err) {
      setNotice({ tone: "error", text: (err as Error).message });
      return false;
    }
  }, [invalid, menuInvalid]);

  /**
   * The store moved documents on (a move, a create, a publish, someone else's save): take its
   * documents and revisions, and redraw the canvas when what it shows changed. Callers save
   * everything first; a document that still has unsaved changes keeps its old revision, so its
   * next save meets a conflict instead of overwriting what the store has.
   *
   * `published`: after our own publish, the hashes of what each draft may hold if only the publish
   * touched it (the draft as it was, or migrated). A document with unsaved changes then saves them on
   * the new revision only when the store's draft is one of those; anything else is someone else's
   * save, so it keeps its old revision and its next save meets the conflict.
   */
  const resync = React.useCallback(async (options: { published?: PublishedDrafts } = {}) => {
    const [draft, list] = await Promise.all([store.getDraft(siteId), store.listPages(siteId)]);
    setPages(list);
    let redraw = false;
    let siteDoc = siteSaver.current?.latest ?? site;
    // Our own publish moved the revisions on with the content we saved: edits made meanwhile save on top.
    if (draft && siteSaver.current?.dirty && options.published?.site.includes(stableHash(draft.site))) siteSaver.current.rebase(draft.rev);
    if (draft && siteSaver.current && !siteSaver.current.dirty) {
      const ours = siteSaver.current.latest;
      // Key order differs once the store has parsed a document: compare by content.
      redraw = stableHash([ours?.header, ours?.footer]) !== stableHash([draft.site.header, draft.site.footer]);
      siteSaver.current.rebase(draft.rev, draft.site);
      setSite(draft.site);
      setMenuDraft(null);
      siteDoc = draft.site;
    }
    let pageDoc = pageSaver.current?.latest ?? null;
    if (open && pageSaver.current && pageSaverFor.current === open.id) {
      const p = await store.getPageDraft(open.id);
      if (p && pageSaver.current.dirty) {
        if (options.published?.page.includes(stableHash(p.doc))) pageSaver.current.rebase(p.rev);
      } else if (p && !pageSaver.current.dirty) {
        if (stableHash(p.doc) !== stableHash(pageSaver.current.latest)) redraw = true;
        pageSaver.current.rebase(p.rev, p.doc);
        pageDoc = p.doc;
      }
      if (p && p.path !== open.path) setOpen((o) => (o ? { ...o, path: p.path } : o));
    }
    if (redraw && open && pageDoc && siteDoc) {
      const data = toEditorData(pageDoc, siteDoc, slotKeys);
      const placeholders = placeholderSnapshot([...pageDoc.content, ...siteDoc.header, ...siteDoc.footer]);
      setOpen((o) => (o ? { ...o, data, placeholders } : o));
      setEditorKey((k) => k + 1);
    }
    return { draft, list };
  }, [store, siteId, open, site, slotKeys]);

  const runCheck = React.useCallback(async () => {
    if (!(await flushAll())) return;
    setChecking(true);
    try {
      const result = await checkSite(store, siteId, { brand, ...(reserved ? { reserved } : {}), ...(forms ? { forms } : {}), ...(listForms ? { listForms } : {}), ...(checks ? { checks } : {}) });
      setIssues(result.issues);
    } catch (err) {
      setIssues([{ severity: "error", code: "check-failed", message: `The checks couldn't run: ${(err as Error).message}` }]);
    } finally {
      setChecking(false);
    }
  }, [flushAll, store, siteId, brand, reserved, forms, listForms, checks]);

  // Re-check a moment after the drafts settle, while the Publish tab is open.
  const settled = worst(siteState, pageState) === "saved" && !invalid;
  React.useEffect(() => {
    if (rightTab !== "publish" || !settled) return;
    const t = setTimeout(() => void runCheck(), 600);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rightTab, settled, siteState?.rev, pageState?.rev]);

  // ── Pages ─────────────────────────────────────────────────────────────────
  const openPage = async (pageId: string) => {
    if (pageId === open?.id) return;
    if (!(await flushAll())) return;
    setBusy(true);
    try {
      focusTitle.current = true;
      await loadPage(pageId, siteSaver.current?.latest ?? site!);
    } catch (err) {
      setNotice({ tone: "error", text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  /**
   * A store operation that moves a revision on (add, move or delete a page): the panels and
   * canvas are inert meanwhile, so no edit lands on the revision being replaced.
   */
  const holding = async <T,>(fn: () => Promise<T>): Promise<T> => {
    setBusy(true);
    try {
      return await fn();
    } finally {
      setBusy(false);
    }
  };

  const createPage = (request: NewPageRequest) => holding(() => createPageNow(request));
  const createPageNow = async (request: NewPageRequest) => {
    if (!(await flushAll())) throw new Error("Save your changes first.");
    const problems = pathProblems(request.path, pages, { ...(reserved ? { reserved } : {}), notFoundPage: request.template.id === "not-found" });
    if (problems.length) throw new Error(problems.join(" "));
    const doc = request.template.doc({ title: request.title, brand });
    const meta = await store.createPage(siteId, { path: request.path, kind: request.template.kind, doc });
    const { draft } = await resync();
    let menuNote = "";
    if (request.addToMenu && draft) {
      const nav = [...draft.site.nav, { label: request.title.slice(0, 40), href: request.path }];
      if (nav.length <= 12) {
        onNavChange(nav);
        await siteSaver.current?.flush().catch(() => undefined);
      } else menuNote = " The menu is full (12 links), so it isn't in the menu.";
    }
    focusTitle.current = true;
    await loadPage(meta.id, siteSaver.current?.latest ?? draft?.site ?? site!);
    setNotice({ tone: "info", text: `Added ${request.title} at ${request.path}.${menuNote}` });
  };

  const rename = (pageId: string, path: string) => holding(() => renameNow(pageId, path));
  const renameNow = async (pageId: string, path: string) => {
    if (!(await flushAll())) throw new Error("Save your changes first.");
    const before = pages.find((p) => p.id === pageId)?.path;
    const moved = await renamePage(store, pageId, path, reserved ? { reserved } : {});
    const { draft } = await resync();
    // Menu links to the old address follow the page.
    if (draft && before && draft.site.nav.some((n) => n.href === before)) onNavChange(draft.site.nav.map((n) => (n.href === before ? { ...n, href: moved.path } : n)));
    setNotice({ tone: "info", text: `Moved to ${moved.path}. ${before} now redirects there.` });
  };

  const remove = async (pageId: string) => {
    if (!(await flushAll())) return;
    setBusy(true);
    try {
      const gone = pages.find((p) => p.id === pageId);
      await store.deletePage(pageId);
      const { draft, list } = await resync();
      if (draft && gone && draft.site.nav.some((n) => n.href === gone.path)) onNavChange(draft.site.nav.filter((n) => n.href !== gone.path));
      focusTitle.current = true;
      if (pageId === open?.id) {
        const home = list.find((p) => p.path === "/") ?? list[0];
        if (home && draft) await loadPage(home.id, siteSaver.current?.latest ?? draft.site);
      } else focusPageTitle();
      setNotice({ tone: "info", text: `Deleted ${gone?.title ?? "the page"}.` });
    } catch (err) {
      setNotice({ tone: "error", text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  // ── Landing pages ───────────────────────────────────────────────────────────
  const createLanding = (request: { title: string; slug: string }) =>
    holding(async () => {
      if (!(await flushAll())) throw new Error("Save your changes first.");
      const meta = await createLandingPage(store, siteId, { ...request, brand, ...(reserved ? { reserved } : {}), ...(defaultLanding ? { defaultDirectory: defaultLanding } : {}) });
      const { draft } = await resync();
      focusTitle.current = true;
      await loadPage(meta.id, siteSaver.current?.latest ?? draft?.site ?? site!);
      setNotice({ tone: "info", text: `Added the landing page ${request.title} at ${meta.path}.` });
    });

  const moveLanding = (pageId: string, slug: string) =>
    holding(async () => {
      if (!(await flushAll())) throw new Error("Save your changes first.");
      const before = pages.find((p) => p.id === pageId)?.path;
      const moved = await moveLandingPage(store, pageId, slug, { ...(reserved ? { reserved } : {}), ...(defaultLanding ? { defaultDirectory: defaultLanding } : {}) });
      const { draft } = await resync();
      if (draft && before && draft.site.nav.some((n) => n.href === before)) onNavChange(draft.site.nav.map((n) => (n.href === before ? { ...n, href: moved.path } : n)));
      setNotice({ tone: "info", text: `Moved to ${moved.path}. ${before} now redirects there.` });
    });

  const changeLandingDirectory = (directory: string, movePages: boolean) =>
    holding(async () => {
      if (!(await flushAll())) throw new Error("Save your changes first.");
      const before = new Map(pages.map((p) => [p.id, p.path]));
      let result: Awaited<ReturnType<typeof setLandingDirectory>>;
      // Menu links to a moved page follow it, even when the change stopped partway.
      const followMoves = (moved: readonly PageMeta[]) => {
        const draft = siteSaver.current?.latest ?? null;
        const to = new Map(moved.map((m) => [before.get(m.id), m.path]));
        if (draft && draft.nav.some((n) => to.has(n.href))) onNavChange(draft.nav.map((n) => (to.has(n.href) ? { ...n, href: to.get(n.href)! } : n)));
      };
      try {
        result = await setLandingDirectory(store, siteId, directory, { movePages, ...(reserved ? { reserved } : {}), ...(defaultLanding ? { defaultDirectory: defaultLanding } : {}) });
      } catch (err) {
        // Moves that landed before the failure moved paths and revisions on: take what the store has.
        await resync().catch(() => undefined);
        if (err instanceof LandingDirectoryError) followMoves(err.moved);
        throw err;
      }
      await resync().catch((err: unknown) => setNotice({ tone: "error", text: `Couldn't reload the pages; reload the editor before editing: ${(err as Error).message}` }));
      followMoves(result.moved);
      setNotice({ tone: "info", text: `New landing pages go in ${directory}.${result.moved.length ? ` Moved ${result.moved.length} landing page${result.moved.length === 1 ? "" : "s"}; their old addresses redirect.` : ""}` });
    });

  const reorder = async (pageId: string, by: -1 | 1) => {
    try {
      setPages(await movePageInList(store, siteId, pageId, by, { within: (p) => !isLandingPage(p) }));
    } catch (err) {
      setNotice({ tone: "error", text: (err as Error).message });
    }
  };

  // ── Publishing ────────────────────────────────────────────────────────────
  /**
   * What the drafts may hold after our publish, if nobody else saves meanwhile: each draft as the
   * store has it now, or migrated (a publish re-saves migrated drafts). Read only while the store
   * still has what this editor last saved (the same revision), so another editor's save is never
   * taken for ours.
   */
  const publishedDrafts = async (): Promise<PublishedDrafts> => {
    const pageId = open && pageSaverFor.current === open.id ? open.id : null;
    const [draft, page] = await Promise.all([store.getDraft(siteId), pageId ? store.getPageDraft(pageId) : null]);
    const siteRev = siteSaver.current?.current.rev;
    const pageRev = pageSaver.current?.current.rev;
    return {
      site: draft && draft.rev === siteRev ? [stableHash(draft.site), stableHash(migrateSite(draft.site).site)] : [],
      page: page && page.rev === pageRev ? [stableHash(page.doc), stableHash(migratePage(page.doc).doc)] : [],
    };
  };

  const publish = async (note: string): Promise<boolean> => {
    if (readOnly) return false;
    // The canvas locks first, so nothing typed now misses the flush or lands mid-publish.
    lockedRef.current = true;
    setPublishing(true);
    const savers = [siteSaver.current, pageSaver.current] as (Autosaver<unknown> | null)[];
    let held = false;
    let published: PublishedDrafts = { site: [], page: [] };
    try {
      if (!(await flushAll())) return false;
      // A store's publish re-saves migrated drafts on their revisions: no autosave may race it.
      for (const s of savers) s?.pause();
      held = true;
      published = await publishedDrafts();
      const result = await publishSite(store, siteId, { brand, note, ...(reserved ? { reserved } : {}), ...(forms ? { forms } : {}), ...(listForms ? { listForms } : {}), ...(checks ? { checks } : {}) });
      if ("blocked" in result) {
        setIssues(result.blocked);
        setNotice({ tone: "error", text: "Not published: fix the problems the checks list." });
        return false;
      }
      await refreshPublishing();
      setNotice({ tone: "info", text: `Published release ${result.release.number}.` });
      onPublish?.(result.release);
      return true;
    } catch (err) {
      setNotice({ tone: "error", text: `Publishing failed: ${(err as Error).message}` });
      return false;
    } finally {
      // Adopt the revisions the publish left (it may have re-saved drafts, even if it then failed), then save
      // anything that collected meanwhile on them.
      if (held) await resync({ published }).catch((err: unknown) => console.error("[genesis-sites/editor] couldn't reload the drafts after publishing.", err));
      for (const s of savers) s?.resume();
      setPublishing(false);
    }
  };

  const rollback = async (releaseId: string) => {
    if (readOnly) return;
    try {
      const release = await store.rollback(siteId, releaseId);
      await refreshPublishing();
      setNotice({ tone: "info", text: `The live site is release ${release.number} again.` });
    } catch (err) {
      setNotice({ tone: "error", text: `Rolling back failed: ${(err as Error).message}` });
    }
  };

  const showPreview = async (mode: "preview" | "live") => {
    if (!open) return;
    if (mode === "preview" && !(await flushAll())) return;
    setPreview({ mode, path: open.path, html: null });
    try {
      const result = await renderPreview({ store, siteId, brand, path: open.path, mode, ...(forms ? { forms } : {}) });
      setPreview({
        mode,
        path: open.path,
        html: result.html,
        ...(result.html ? {} : { note: result.location ? `This address redirects to ${result.location}.` : mode === "live" ? "This page isn't on the live site." : "This page couldn't be drawn." }),
      });
    } catch (err) {
      setPreview({ mode, path: open.path, html: null, note: `The preview failed: ${(err as Error).message}` });
    }
  };

  // ── Conflicts ─────────────────────────────────────────────────────────────
  const conflict = pageState?.status === "conflict" ? "page" : siteState?.status === "conflict" ? "site" : null;
  const resolveConflict = async (choice: "reload" | "overwrite") => {
    if (!open || !site) return;
    if (choice === "overwrite") {
      const saver = conflict === "page" ? pageSaver.current : siteSaver.current;
      await (saver as Autosaver<unknown> | null)?.overwrite().catch((err: Error) => setNotice({ tone: "error", text: err.message }));
      return;
    }
    if (conflict === "site") {
      const theirs = siteSaver.current?.reload();
      if (theirs) {
        setSite(theirs);
        setMenuDraft(null);
        const page = pageSaver.current?.latest;
        if (page) {
          const placeholders = placeholderSnapshot(page.content);
          placeholderSnapshot(theirs.header, placeholders);
          placeholderSnapshot(theirs.footer, placeholders);
          setOpen({ ...open, data: toEditorData(page, theirs, slotKeys), placeholders });
        }
        setEditorKey((k) => k + 1);
      }
    } else {
      const theirs = pageSaver.current?.reload();
      if (theirs) {
        const siteDoc = siteSaver.current?.latest ?? site;
        setPages((list) => list.map((p) => (p.id === open.id ? { ...p, title: theirs.root.props.title } : p)));
        setOpen({ ...open, data: toEditorData(theirs, siteDoc, slotKeys), placeholders: placeholderSnapshot([...theirs.content, ...siteDoc.header, ...siteDoc.footer]) });
        setEditorKey((k) => k + 1);
      }
    }
  };

  // ── Focus and announcements ───────────────────────────────────────────────
  /** After a page opens or goes, focus lands on the page's name in the toolbar, not on nothing. */
  function focusPageTitle() {
    requestAnimationFrame(() => document.getElementById(titleId)?.focus());
  }
  // A remounted canvas starts at Puck's default width, so the viewport buttons do too.
  React.useEffect(() => setViewport("desktop"), [editorKey]);
  React.useEffect(() => {
    if (!focusTitle.current) return;
    focusTitle.current = false;
    focusPageTitle();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editorKey]);
  const announce = React.useCallback((message: string) => {
    // Cleared first so the same message twice is announced twice.
    setAnnouncement("");
    requestAnimationFrame(() => setAnnouncement(message));
  }, []);

  /**
   * Puck deletes the selected section on Delete or Backspace unless focus is in a text field. In the
   * side panels focus is often on a button, radio or switch: those keys must not remove a section there.
   */
  const keepDeleteInPanel = (e: React.KeyboardEvent) => {
    if (e.key !== "Delete" && e.key !== "Backspace") return;
    const target = e.target as HTMLElement;
    const textEntry = target.closest("textarea, [contenteditable=''], [contenteditable='true']") || (target instanceof HTMLInputElement && !["button", "checkbox", "radio", "submit", "reset", "file", "range", "color"].includes(target.type));
    // Puck skips its delete when the event is already handled (defaultPrevented); on a button or radio these keys do nothing else.
    if (!textEntry) e.preventDefault();
  };

  // ── Services for fields ───────────────────────────────────────────────────
  const services = React.useMemo<EditorServices>(
    () => ({
      siteId,
      store,
      ...(assets ? { assets } : {}),
      ...(listForms ? { listForms } : {}),
      pickImage: (opts) => new Promise((resolve) => setPicker({ ...(opts?.current ? { current: opts.current } : {}), ...(opts?.altElsewhere ? { altElsewhere: true } : {}), resolve })),
    }),
    [siteId, store, assets, listForms],
  );

  const metadata = React.useMemo<CanvasMetadata>(
    () => ({
      site: { name: site?.name ?? "", lang: site?.lang ?? "en", nav: site?.nav ?? [], ...(brand && "logo" in brand && brand.logo ? { logo: { src: brand.logo.src, alt: brand.logo.alt?.trim() || brandDisplayName(brand) } } : {}) },
      pagePath: open?.path ?? "/",
      forms: Object.fromEntries(formMap),
      h1Id,
      placeholders: Object.fromEntries(open?.placeholders ?? []),
    }),
    [site?.name, site?.lang, site?.nav, brand, open?.path, open?.placeholders, formMap, h1Id],
  );

  const overrides = React.useMemo(() => genesisOverrides(editor.components, { iframe: iframe as never }, { announce }), [editor.components, iframe, announce]);
  // Puck merges these into what it has, so both states are passed in full.
  const permissions = locked ? LOCKED : UNLOCKED;

  if (loadError) {
    return (
      <Alert variant="destructive" className={className}>
        <AlertTitle>The editor couldn't open this site</AlertTitle>
        <AlertDescription>{loadError}</AlertDescription>
      </Alert>
    );
  }
  if (!site || !open) {
    return (
      <div className={cn("flex h-full min-h-64 items-center justify-center gap-2 text-sm text-muted-foreground", className)} role="status">
        <Spinner /> Opening the editor…
      </div>
    );
  }

  const saveStatus: SaveStatus = invalid || menuInvalid ? "invalid" : worst(siteState, pageState);
  const pageMeta = pages.find((p) => p.id === open.id);
  const pageTitle = pageMeta?.title ?? open.data.root.props.title;
  const blockedReason = invalid ? `Fix this first: ${invalid}` : conflict ? "Choose a version in the conflict first." : null;

  return (
    <EditorServicesContext.Provider value={services}>
      <EditorLockContext.Provider value={locked}>
      <div className={cn("flex h-full min-h-0 flex-col bg-background text-foreground", className)} style={PUCK_THEME} data-gs-editor="">
        <Puck
          key={editorKey}
          config={editor.config}
          data={open.data as unknown as Data}
          {...(() => {
            const kept = initialHistoryFor(histories, open.id, open.data, { slotKeys, placeholders: open.placeholders });
            return kept ? { initialHistory: { histories: kept.histories as [{ state: Record<string, unknown> }, ...{ state: Record<string, unknown> }[]], index: kept.index, appendData: false as const } } : {};
          })()}
          onChange={onChange}
          permissions={permissions}
          overrides={overrides}
          metadata={metadata as unknown as Record<string, unknown>}
          iframe={{ enabled: true, waitForStyles: true }}
          viewports={[
            { width: 390, label: "Phone", icon: "Smartphone" },
            { width: 768, label: "Tablet", icon: "Tablet" },
            { width: 1280, label: "Desktop", icon: "Monitor" },
          ]}
          headerTitle={site.name}
        >
          <div className="flex h-full min-h-0 flex-col">
          <SelectionWatcher onSelect={() => setRightTab("edit")} />
          <HistoryKeeper pageId={open.id} store={histories} />
          <PendingShow pending={pendingShow} />
          <p role="status" className="sr-only">
            {announcement}
          </p>
          <Toolbar siteName={site.name} pageTitle={`${pageTitle} (${open.path})`} titleId={titleId} saveStatus={saveStatus} mode={readOnly ? "view" : publishing ? "publishing" : "edit"} viewport={viewport} onViewport={setViewport} onPreview={() => void showPreview("preview")} />
          {readOnly ? (
            <p role="note" className="border-b border-border bg-muted px-3 py-2 text-sm" data-gs-view-only="">
              View only: you can look through this site's pages, but not change or publish them.
            </p>
          ) : null}
          {notice || invalid ? (
            <div className="flex flex-col gap-2 border-b border-border px-3 py-2">
              {invalid ? (
                <p role="alert" className="text-sm text-destructive">
                  Not saved yet: {invalid}
                </p>
              ) : null}
              {notice ? (
                <div role={notice.tone === "error" ? "alert" : "status"} className={cn("flex items-center justify-between gap-2 text-sm", notice.tone === "error" ? "text-destructive" : "text-foreground")}>
                  <span>{notice.text}</span>
                  <Button type="button" size="sm" variant="ghost" onClick={() => setNotice(null)} aria-label="Dismiss">
                    Dismiss
                  </Button>
                </div>
              ) : null}
            </div>
          ) : null}
          {/* On a phone the panels stack above and below the canvas at their own height and the
              column scrolls, so the canvas never covers their tabs; side by side from lg. */}
          <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto lg:grid-cols-[17rem_minmax(0,1fr)_20rem] lg:overflow-visible" inert={busy || undefined} aria-busy={busy || undefined}>
            <aside className="flex max-h-[45vh] flex-col border-b border-border lg:max-h-none lg:min-h-0 lg:border-b-0 lg:border-r" aria-label="Sections and pages" onKeyDown={keepDeleteInPanel}>
              <Tabs defaultValue="add" value={leftTab} onValueChange={setLeftTab} className="flex min-h-0 flex-1 flex-col">
                <TabsList className={cn("m-2 grid", readOnly ? "grid-cols-2" : "grid-cols-3")}>
                  {readOnly ? null : <TabsTrigger value="add">Add</TabsTrigger>}
                  <TabsTrigger value="outline">Outline</TabsTrigger>
                  <TabsTrigger value="pages">Pages</TabsTrigger>
                </TabsList>
                {readOnly ? null : (
                  <TabsContent value="add" className="mt-0 min-h-0 flex-1 overflow-y-auto px-2 pb-4" data-gs-drawer="">
                    <p className="px-1 pb-2 text-xs text-muted-foreground">{publishing ? "Publishing: sections can be added again in a moment." : "Drag a section onto the page, or press Add to put it at the end."}</p>
                    <Puck.Components />
                  </TabsContent>
                )}
                <TabsContent value="outline" className="mt-0 min-h-0 flex-1 overflow-y-auto px-2 pb-4">
                  <Puck.Outline />
                </TabsContent>
                <TabsContent value="pages" className="mt-0 min-h-0 flex-1 overflow-y-auto">
                  <PagesTab
                    pages={pages}
                    currentId={open.id}
                    nav={menuDraft ?? site.nav}
                    reserved={reserved}
                    canReorder={Boolean(store.reorderPages)}
                    busy={busy || publishing}
                    readOnly={readOnly}
                    onOpen={(id) => void openPage(id)}
                    onCreate={createPage}
                    onRename={rename}
                    onDelete={remove}
                    onReorder={reorder}
                    onNavChange={onMenuEdit}
                    onFooter={() => setRightTab("edit")}
                    brandSettingsHref={brandSettingsHref}
                    landing={
                      <LandingPanel
                        pages={pages}
                        directory={landingDirectory(site, defaultLanding)}
                        liveIds={liveIds}
                        currentId={open.id}
                        reserved={reserved}
                        busy={busy || publishing}
                        readOnly={readOnly}
                        onOpen={(id) => void openPage(id)}
                        onCreate={createLanding}
                        onMove={moveLanding}
                        onDelete={remove}
                        onSetDirectory={changeLandingDirectory}
                      />
                    }
                    redirects={
                      <RedirectsPanel
                        redirects={site.redirects}
                        pages={pages}
                        destinations={redirectDestinations(pages, destinations)}
                        reserved={reserved}
                        busy={busy || publishing}
                        readOnly={readOnly}
                        onChange={onRedirectsChange}
                      />
                    }
                    search={<SearchPanel seo={site.seo} pages={pages} busy={busy || publishing} readOnly={readOnly} onChange={onSeoChange} />}
                  />
                </TabsContent>
              </Tabs>
            </aside>
            {/* A region, not <main>: the editor sits inside the host app's own main landmark. */}
            <section className="relative min-h-[28rem] min-w-0 bg-muted" aria-label="Page canvas" data-gs-canvas="">
              <SizedCanvas viewport={viewport}>
                <Puck.Preview />
              </SizedCanvas>
            </section>
            <aside className="flex flex-col border-t border-border lg:min-h-0 lg:border-l lg:border-t-0" aria-label="Section settings and publishing" onKeyDown={keepDeleteInPanel}>
              <Tabs defaultValue="edit" value={rightTab} onValueChange={setRightTab} className="flex min-h-0 flex-1 flex-col">
                <TabsList className="m-2 grid grid-cols-2">
                  <TabsTrigger value="edit">Edit</TabsTrigger>
                  <TabsTrigger value="publish">{readOnly ? "Releases" : "Publish"}</TabsTrigger>
                </TabsList>
                <TabsContent value="edit" className="mt-0 min-h-0 flex-1 overflow-y-auto px-2 pb-4" data-gs-fields="">
                  <Puck.Fields />
                </TabsContent>
                <TabsContent value="publish" className="mt-0 min-h-0 flex-1 overflow-y-auto">
                  <PublishPanel
                    pagePath={open.path}
                    pageKind={open.kind}
                    pageTitle={pageTitle}
                    siteName={site.name}
                    issues={issues}
                    checking={checking}
                    publishing={publishing}
                    blockedReason={blockedReason}
                    releases={releases}
                    liveReleaseId={liveId}
                    brandHash={theme.brandHash}
                    previewUrl={previewUrl}
                    currentPageId={open.id}
                    readOnly={readOnly}
                    onCheck={() => void runCheck()}
                    onPublish={publish}
                    onRollback={rollback}
                    onPreview={(mode) => void showPreview(mode)}
                    onOpenPage={(id, sectionId) => {
                      pendingShow.current = sectionId ?? null;
                      void openPage(id);
                    }}
                    onShowSection={(id) => {
                      setRightTab("edit");
                      scrollCanvasTo(id);
                    }}
                  />
                </TabsContent>
              </Tabs>
            </aside>
          </div>
          </div>
        </Puck>

        <AssetPicker
          open={picker !== null}
          siteId={siteId}
          store={store}
          assets={assets}
          current={picker?.current}
          altElsewhere={picker?.altElsewhere}
          onDone={(image) => {
            picker?.resolve(image);
            setPicker(null);
          }}
        />

        <AlertDialog open={conflict !== null}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{conflict === "page" ? "Someone else saved this page" : "Someone else saved the site's header, footer or menu"}</AlertDialogTitle>
              <AlertDialogDescription>
                Their changes reached the server while you were editing. Load their version (your unsaved changes here are dropped), or keep yours (theirs are replaced).
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel onClick={() => void resolveConflict("reload")}>Load their version</AlertDialogCancel>
              <AlertDialogAction onClick={() => void resolveConflict("overwrite")}>Keep mine</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        <Dialog open={preview !== null} onOpenChange={(o) => (o ? null : setPreview(null))}>
          <DialogContent className="flex h-[90vh] w-[95vw] max-w-6xl flex-col sm:max-w-6xl">
            <DialogHeader>
              <DialogTitle>{preview?.mode === "live" ? `Live: ${preview.path}` : `Preview: ${preview?.path}`}</DialogTitle>
              <DialogDescription>{preview?.mode === "live" ? "What visitors get now, from the published release." : "Your drafts, drawn by the same renderer the live site uses."}</DialogDescription>
            </DialogHeader>
            {preview?.html ? (
              <iframe title={`${preview.mode === "live" ? "Live page" : "Preview"} of ${preview.path}`} srcDoc={preview.html} sandbox="" className="min-h-0 w-full flex-1 rounded-md border border-border bg-background" />
            ) : preview?.note ? (
              <p className="text-sm">{preview.note}</p>
            ) : (
              <div role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
                <Spinner /> Drawing the page…
              </div>
            )}
          </DialogContent>
        </Dialog>
      </div>
      </EditorLockContext.Provider>
    </EditorServicesContext.Provider>
  );
}

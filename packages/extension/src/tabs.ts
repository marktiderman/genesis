import { getChrome, type Tab } from "./chrome";

/**
 * Tabs and their addresses, for the service worker and the side panel. Only
 * a tab's URL is read, never its page: Chrome gives it with the `tabs`
 * permission, or with host access to the sites the patterns name. With host
 * access only, a tab on any other site has no address here: it counts as
 * not matching, and as an active tab whose address is `null`.
 */

/**
 * Which addresses count: a Chrome match pattern
 * (`https://example.com/*`, `*://*.example.com/items/*`, `<all_urls>`;
 * scheme and host in any case) or a RegExp. A RegExp matches anywhere in the
 * URL, as `RegExp.test` does: anchor it (`/^https:\/\/example\.com\//`) so
 * an address that only mentions the site elsewhere doesn't count.
 */
export type UrlPattern = string | RegExp;

const noop = () => undefined;

/** Whether `url` matches any of `patterns` (Chrome match patterns or RegExps). */
export function matchesUrl(
  url: string,
  patterns: UrlPattern | readonly UrlPattern[],
): boolean {
  const list = Array.isArray(patterns) ? patterns : [patterns as UrlPattern];
  return list.some((pattern) =>
    typeof pattern === "string"
      ? matchPattern(pattern, url)
      : new RegExp(pattern.source, pattern.flags.replace(/[gy]/g, "")).test(
          url,
        ),
  );
}

function matchPattern(pattern: string, url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  const scheme = parsed.protocol.slice(0, -1);
  if (pattern === "<all_urls>")
    return ["http", "https", "ws", "wss", "ftp", "file"].includes(scheme);
  const found = /^(\*|[a-z][a-z0-9+.-]*):\/\/([^/]*)(\/.*)$/i.exec(pattern);
  if (!found) return false;
  const [, scheme0, host0, wantPath] = found as unknown as [
    string,
    string,
    string,
    string,
  ];
  // Schemes and hosts aren't case-sensitive (URL has lowercased the address's).
  const wantScheme = scheme0.toLowerCase();
  const wantHost = host0.toLowerCase();
  if (
    wantScheme === "*"
      ? !["http", "https"].includes(scheme)
      : wantScheme !== scheme
  )
    return false;
  const host = parsed.hostname;
  // A pattern with a port matches only that port (the scheme's default when
  // the address has none); without one, or with `:*`, any port, as in Chrome.
  const port = /:(\d+|\*)$/.exec(wantHost)?.[1];
  if (port !== undefined && port !== "*") {
    const defaults: Record<string, string> = {
      http: "80",
      https: "443",
      ws: "80",
      wss: "443",
      ftp: "21",
    };
    if (Number(parsed.port || defaults[scheme] || NaN) !== Number(port))
      return false;
  }
  if (wantHost !== "*" && !wantHost.startsWith("*:")) {
    const hostOnly = wantHost.replace(/:(\d+|\*)$/, "");
    if (hostOnly.startsWith("*.")) {
      const base = hostOnly.slice(2);
      if (host !== base && !host.endsWith(`.${base}`)) return false;
    } else if (host !== hostOnly) return false;
  }
  return glob(wantPath).test(parsed.pathname + parsed.search);
}

function glob(path: string): RegExp {
  const body = path
    .split("*")
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*");
  return new RegExp(`^${body}$`);
}

export interface SidePanelOnOptions {
  /** The side panel page for matching tabs. Omit to use the manifest's `side_panel.default_path`. */
  path?: string;
}

/**
 * Show the side panel only on tabs whose address matches `patterns`: turn it
 * off for every other tab, and on for each matching one, following each tab
 * as it navigates (single-page navigation included) and as tabs are switched.
 * Call it at the top of the service worker, so its listeners are in place
 * whenever the worker wakes. Returns a function that stops following tabs.
 *
 * Chrome 114+ (`chrome.sidePanel.setOptions` with a `tabId`). Needs the
 * `sidePanel` permission, and `tabs` (or host access to the matching sites)
 * so Chrome tells it each tab's address.
 *
 * With `syncSidePanel("side")`, the toolbar icon opens the side panel on a
 * matching tab and does nothing on another one, because Chrome has no side
 * panel there. `openSurface(tab, { mode: "side" })` on another tab falls back
 * to the floating panel. A tab keeps the path `openSurface` gave it until it
 * leaves the matching addresses (or, with `path`, until the service worker
 * starts again and sets every matching tab afresh): pass what a side panel
 * must have through `chrome.storage.session`, as `openSurface` advises.
 */
export function sidePanelOn(
  patterns: UrlPattern | readonly UrlPattern[],
  options: SidePanelOnOptions = {},
): () => void {
  const api = getChrome();
  const { sidePanel, tabs } = api;
  if (!sidePanel?.setOptions || !tabs) return noop;
  const setOptions = sidePanel.setOptions.bind(sidePanel);
  // The manifest's side panel is on for every tab until told otherwise.
  setOptions({ enabled: false }).catch(noop);
  // What each tab was last set to: a tab is only touched when that changes,
  // so a path openSurface set for it (its params) is kept.
  const shown = new Map<number, boolean>();
  // A tab whose address Chrome doesn't give (a site outside host access)
  // doesn't match: a tab that leaves for one loses its side panel.
  const apply = (tabId: number | undefined, url: string | undefined) => {
    if (tabId === undefined) return;
    const enabled = !!url && matchesUrl(url, patterns);
    if (shown.get(tabId) === enabled) return;
    shown.set(tabId, enabled);
    setOptions(
      enabled && options.path
        ? { tabId, enabled, path: options.path }
        : { tabId, enabled },
    ).catch(noop);
  };
  const onUpdated = (tabId: number, changeInfo: { url?: string }, tab?: Tab) =>
    apply(tabId, changeInfo.url ?? tab?.url);
  const onRemoved = (tabId: number) => void shown.delete(tabId);
  const onActivated = ({ tabId }: { tabId: number }) =>
    void tabs
      .get(tabId)
      .then((tab) => apply(tabId, tab.url))
      .catch(noop);
  tabs.onUpdated.addListener(onUpdated);
  tabs.onActivated.addListener(onActivated);
  tabs.onRemoved?.addListener(onRemoved);
  tabs
    .query({})
    .then((all) => all.forEach((tab) => apply(tab.id, tab.url)))
    .catch(noop);
  return () => {
    tabs.onUpdated.removeListener(onUpdated);
    tabs.onActivated.removeListener(onActivated);
    tabs.onRemoved?.removeListener(onRemoved);
  };
}

/** The active tab of a window and its address. */
export interface ActiveTab {
  tabId: number;
  windowId: number;
  /** `null` when Chrome doesn't give this tab's address (a site outside host access). */
  url: string | null;
}

/**
 * Call `listener` with the active tab's address now, and again whenever it
 * changes: the tab navigates (single-page navigation included: Chrome reports
 * every address change), or another tab is switched to. For the side panel
 * (which belongs to one window: by default the window this page is in), and
 * the service worker with a `windowId`. Reads only the address. Needs the
 * `tabs` permission, or host access to the sites whose addresses it should
 * see; the active tab on any other site is reported with `url: null`, so a
 * page never acts on the previous tab's address. Returns a function that
 * stops listening.
 *
 * The floating panel and top bar have `surface.onPageChanged` instead.
 */
export function onActiveTabUrl(
  listener: (tab: ActiveTab) => void,
  { windowId }: { windowId?: number } = {},
): () => void {
  const api = getChrome();
  const tabs = api.tabs;
  if (!tabs) return noop;
  let stopped = false;
  let win: number | undefined = windowId;
  let last = "";
  const emit = (tab: Tab) => {
    if (stopped || tab.id === undefined) return;
    const url = tab.url || null;
    if (win !== undefined && tab.windowId !== undefined && tab.windowId !== win)
      return;
    const key = `${tab.id} ${url}`;
    if (key === last) return;
    last = key;
    listener({
      tabId: tab.id,
      windowId: tab.windowId ?? win ?? -1,
      url,
    });
  };
  const ready = (
    win !== undefined
      ? Promise.resolve(win)
      : (api.windows?.getCurrent().then((w) => w.id) ??
        Promise.resolve(undefined))
  )
    .then((id) => {
      win = id;
      return tabs.query(
        id !== undefined
          ? { active: true, windowId: id }
          : { active: true, currentWindow: true },
      );
    })
    .then(([tab]) => tab && emit(tab))
    .catch(noop);
  const onUpdated = (tabId: number, changeInfo: { url?: string }, tab: Tab) => {
    if (!tab?.active) return;
    // Without the address (a site outside host access) it's reported as null.
    const url = changeInfo.url ?? tab.url;
    void ready.then(() => emit({ ...tab, id: tabId, url }));
  };
  const onActivated = (info: { tabId: number; windowId: number }) =>
    void ready.then(() => {
      if (win !== undefined && info.windowId !== win) return;
      return tabs
        .get(info.tabId)
        .then((tab) =>
          emit({ ...tab, id: info.tabId, windowId: info.windowId }),
        )
        .catch(noop);
    });
  tabs.onUpdated.addListener(onUpdated);
  tabs.onActivated.addListener(onActivated);
  return () => {
    stopped = true;
    tabs.onUpdated.removeListener(onUpdated);
    tabs.onActivated.removeListener(onActivated);
  };
}

import type {
  ChromeLike,
  MessageListener,
  MessageSender,
  Port,
  StorageArea,
  StorageChange,
  Tab,
} from "../chrome";
import { matchesUrl, type UrlPattern } from "../tabs";

/**
 * A working fake of the extension APIs this package uses, for unit tests in
 * Node (vitest, happy-dom): storage that fires onChanged, messaging between
 * listeners with a sender you choose, scripting that runs the injected
 * function in the current document, the side panel (and its per-tab
 * options), tabs you open, navigate and switch between, permissions,
 * commands, `chrome.identity`'s web auth flow, and native hosts you script.
 *
 *   const fake = installChromeFake();
 *   fake.nativeHost("com.acme.helper", (message, reply) => reply({ type: "done" }));
 *   ...
 *   fake.uninstall();
 */

export interface NativeHostScript {
  (
    message: Record<string, unknown>,
    reply: (message: unknown) => void,
    port: { disconnect(): void },
  ): void;
}

export interface ChromeFake extends ChromeLike {
  /** Deliver a message to the onMessage listeners as if from `sender`; resolves with the answer. */
  deliver(message: unknown, sender: MessageSender): Promise<unknown>;
  /** The sender for this extension's own page at `path`. */
  pageSender(path?: string): MessageSender;
  /** The sender for this extension's content script in tab `tabId`. */
  contentSender(tabId: number, url?: string): MessageSender;
  /** Script a native messaging host. */
  nativeHost(name: string, script: NativeHostScript): void;
  /** What the side panel was asked to do. */
  sidePanelCalls: {
    open: unknown[];
    behavior: { openPanelOnActionClick?: boolean };
    /** Every `setOptions` call, in order. */
    options: SidePanelOptions[];
  };
  /** The side panel's options as Chrome would apply them to `tabId`: its own over the global ones. */
  sidePanelFor(tabId: number): { enabled: boolean; path?: string };
  /** Open a tab (active in its window unless `active: false`): fires onCreated, onActivated if active, then onUpdated as it loads. */
  openTab(tab: { url: string; windowId?: number; active?: boolean }): Tab;
  /** Navigate a tab, as a page load or a single-page app's pushState would: fires onUpdated with the url. */
  navigate(tabId: number, url: string): void;
  /** Close a tab: fires onRemoved. */
  closeTab(tabId: number): void;
  /** Switch to a tab: fires onActivated. */
  activate(tabId: number): void;
  /** Script `chrome.identity.launchWebAuthFlow`: answer with the address the flow comes back to (or undefined: cancelled). */
  webAuthFlow(
    script: (details: {
      url: string;
      interactive?: boolean;
    }) => string | undefined | Promise<string | undefined>,
  ): void;
  granted: Set<string>;
  uninstall(): void;
}

export interface SidePanelOptions {
  path?: string;
  enabled?: boolean;
  tabId?: number;
}

function storageArea(
  name: string,
  fire: (changes: Record<string, StorageChange>, area: string) => void,
): StorageArea & { accessLevel: string } {
  const data = new Map<string, unknown>();
  const copy = (v: unknown) =>
    v === undefined ? undefined : structuredClone(v);
  return {
    // Chrome's default for each area; content scripts aren't modelled.
    accessLevel:
      name === "session"
        ? "TRUSTED_CONTEXTS"
        : "TRUSTED_AND_UNTRUSTED_CONTEXTS",
    async setAccessLevel({ accessLevel }) {
      this.accessLevel = accessLevel;
    },
    async get(keys) {
      const list =
        keys == null ? [...data.keys()] : Array.isArray(keys) ? keys : [keys];
      return Object.fromEntries(
        list.filter((k) => data.has(k)).map((k) => [k, copy(data.get(k))]),
      );
    },
    async set(items) {
      const changes: Record<string, StorageChange> = {};
      for (const [k, v] of Object.entries(items)) {
        // Like Chrome: writing the value a key already has is no change.
        if (data.has(k) && JSON.stringify(data.get(k)) === JSON.stringify(v))
          continue;
        changes[k] = { oldValue: copy(data.get(k)), newValue: copy(v) };
        data.set(k, copy(v));
      }
      fire(changes, name);
    },
    async remove(keys) {
      const changes: Record<string, StorageChange> = {};
      for (const k of Array.isArray(keys) ? keys : [keys]) {
        if (!data.has(k)) continue;
        changes[k] = { oldValue: copy(data.get(k)) };
        data.delete(k);
      }
      fire(changes, name);
    },
  };
}

function listeners<L extends (...args: never[]) => unknown>() {
  const set = new Set<L>();
  return {
    set,
    event: {
      addListener: (l: L) => void set.add(l),
      removeListener: (l: L) => void set.delete(l),
    },
  };
}

export interface ChromeFakeOptions {
  id?: string;
  /**
   * Model an extension with host access to only these sites and no `tabs`
   * permission: a tab on any other site has no `url` (in `tabs.get`,
   * `tabs.query` and the events), as in Chrome. Default: every address.
   */
  hostAccess?: UrlPattern[];
}

// Chrome's match pattern grammar: a host is `*`, `*.` and a name, or a name
// (no other `*`), with an optional `:port` or `:*`; only file:// may omit it.
function validPattern(pattern: string): boolean {
  if (pattern === "<all_urls>") return true;
  const found = /^(\*|[a-z][a-z0-9+.-]*):\/\/([^/]*)\/.*$/i.exec(pattern);
  if (!found) return false;
  const [, scheme, host] = found as unknown as [string, string, string];
  if (host === "") return scheme.toLowerCase() === "file";
  return /^(\*|(\*\.)?[^*:]+)(:(\d+|\*))?$/.test(host);
}

export function installChromeFake({
  id = "testextensionid",
  hostAccess,
}: ChromeFakeOptions = {}): ChromeFake {
  const base = `chrome-extension://${id}/`;
  const onMessage = listeners<MessageListener>();
  const onChanged =
    listeners<(changes: Record<string, StorageChange>, area: string) => void>();
  const fire = (changes: Record<string, StorageChange>, area: string) => {
    if (Object.keys(changes).length)
      for (const l of onChanged.set) l(changes, area);
  };
  const hosts = new Map<string, NativeHostScript>();
  const granted = new Set<string>();
  const sidePanelCalls: ChromeFake["sidePanelCalls"] = {
    open: [],
    behavior: {},
    options: [],
  };
  type TabUpdated = (
    tabId: number,
    changeInfo: { url?: string; status?: string },
    tab: Tab,
  ) => void;
  const onUpdated = listeners<TabUpdated>();
  const onActivated =
    listeners<(info: { tabId: number; windowId: number }) => void>();
  const onCreated = listeners<(tab: Tab) => void>();
  const onRemoved = listeners<(tabId: number) => void>();
  const tabs = new Map<number, Tab>();
  // A tab as the extension sees it: no address for a site outside its access.
  const seen = (tab: Tab): Tab => {
    const copy = { ...tab };
    if (hostAccess && (!copy.url || !matchesUrl(copy.url, hostAccess)))
      delete copy.url;
    return copy;
  };
  let nextTab = 1;
  let webAuthFlow:
    | ((details: {
        url: string;
        interactive?: boolean;
      }) => string | undefined | Promise<string | undefined>)
    | null = null;
  // onUpdated for a new address: without access, Chrome leaves `url` out.
  const updated = (tab: Tab, status?: string) => {
    const view = seen(tab);
    const changeInfo: { url?: string; status?: string } = {};
    if (view.url) changeInfo.url = view.url;
    if (status) changeInfo.status = status;
    for (const l of onUpdated.set) l(tab.id!, changeInfo, view);
  };
  const activate = (tabId: number) => {
    const tab = tabs.get(tabId);
    if (!tab) throw new Error(`no tab ${tabId}`);
    for (const other of tabs.values())
      if (other.windowId === tab.windowId) other.active = other.id === tabId;
    for (const l of onActivated.set) l({ tabId, windowId: tab.windowId! });
  };

  const deliver = (message: unknown, sender: MessageSender) =>
    new Promise<unknown>((resolve) => {
      let answered = false;
      let waiting = false;
      const sendResponse = (r?: unknown) => {
        if (answered) return;
        answered = true;
        resolve(r);
      };
      for (const listener of onMessage.set) {
        if (listener(structuredClone(message), sender, sendResponse) === true)
          waiting = true;
      }
      if (!waiting && !answered) resolve(undefined);
    });

  const fake: ChromeFake = {
    runtime: {
      id,
      getURL: (path) => base + path.replace(/^\//, ""),
      // From an extension page by default. Like Chrome, it fails when
      // nothing is listening at all.
      sendMessage: (message) =>
        onMessage.set.size
          ? deliver(message, { id, url: `${base}page.html` })
          : Promise.reject(
              new Error(
                "Could not establish connection. Receiving end does not exist.",
              ),
            ),
      onMessage: onMessage.event,
      connectNative(name) {
        const script = hosts.get(name);
        const fromHost = listeners<(m: unknown) => void>();
        const disconnected = listeners<() => void>();
        let open = true;
        const end = () => {
          if (!open) return;
          open = false;
          queueMicrotask(() => disconnected.set.forEach((l) => l()));
        };
        const port: Port = {
          postMessage(message) {
            if (!open)
              throw new Error("Attempting to use a disconnected port object");
            if (!script) return end();
            queueMicrotask(() =>
              script(
                structuredClone(message) as Record<string, unknown>,
                (reply) =>
                  open &&
                  fromHost.set.forEach((l) => l(structuredClone(reply))),
                { disconnect: end },
              ),
            );
          },
          disconnect() {
            open = false; // the extension's side: no onDisconnect for its own disconnect
          },
          onMessage: fromHost.event,
          onDisconnect: disconnected.event,
        };
        return port;
      },
    },
    storage: {
      local: storageArea("local", fire),
      session: storageArea("session", fire),
      onChanged: onChanged.event,
    },
    scripting: {
      async executeScript({ func, args }) {
        // Like Chrome: the function goes as source, so one that leans on
        // anything outside itself fails here too, and the arguments are copied.
        const run = new Function(`return (${func.toString()})`)() as (
          ...a: unknown[]
        ) => unknown;
        return [{ result: await run(...structuredClone(args || [])) }] as never;
      },
    },
    sidePanel: {
      async open(options) {
        sidePanelCalls.open.push(options);
      },
      async close() {},
      async setPanelBehavior(behavior) {
        sidePanelCalls.behavior = { ...behavior };
      },
      async getPanelBehavior() {
        return { ...sidePanelCalls.behavior };
      },
      async setOptions(options) {
        sidePanelCalls.options.push({ ...options });
      },
    },
    tabs: {
      async get(tabId) {
        const tab = tabs.get(tabId);
        if (!tab) throw new Error(`No tab with id: ${tabId}.`);
        return seen(tab);
      },
      async query({ active, windowId, currentWindow, url: patterns }) {
        // As Chrome: every pattern must be valid; an empty list filters nothing.
        const list = patterns === undefined ? [] : [patterns].flat();
        for (const p of list)
          if (!validPattern(p)) throw new Error(`Invalid url pattern '${p}'`);
        const url = list.length ? list : undefined;
        return [...tabs.values()].map(seen).filter(
          (t) =>
            (active === undefined || t.active === active) &&
            (windowId === undefined || t.windowId === windowId) &&
            (!currentWindow || t.windowId === 1) &&
            // As Chrome: a tab whose address it can't read never matches.
            (url === undefined || (!!t.url && matchesUrl(t.url, url))),
        );
      },
      onUpdated: onUpdated.event,
      onActivated: onActivated.event,
      onCreated: onCreated.event,
      onRemoved: onRemoved.event,
    },
    identity: {
      getRedirectURL: (path = "") =>
        `https://${id}.chromiumapp.org/${path.replace(/^\//, "")}`,
      async launchWebAuthFlow(details) {
        if (!webAuthFlow) throw new Error("The user did not approve access.");
        return webAuthFlow(structuredClone(details));
      },
    },
    windows: {
      async getCurrent() {
        return { id: 1 };
      },
      async create() {
        return {};
      },
    },
    permissions: {
      async contains({ origins = [], permissions = [] }) {
        return [...origins, ...permissions].every((p) => granted.has(p));
      },
      async request({ origins = [], permissions = [] }) {
        for (const p of [...origins, ...permissions]) granted.add(p);
        return true;
      },
      async remove({ origins = [], permissions = [] }) {
        for (const p of [...origins, ...permissions]) granted.delete(p);
        return true;
      },
    },
    commands: {
      async getAll() {
        return [{ name: "_execute_action", shortcut: "Alt+Shift+S" }];
      },
    },
    deliver,
    pageSender: (path = "page.html") => ({ id, url: base + path }),
    contentSender: (tabId, url = "https://example.com/") => ({
      id,
      url,
      tab: { id: tabId, url, windowId: 1 },
    }),
    nativeHost: (name, script) => void hosts.set(name, script),
    sidePanelCalls,
    sidePanelFor(tabId) {
      let enabled = true;
      let path: string | undefined;
      // A tab's own options win over the global ones, whatever the order.
      const calls = sidePanelCalls.options;
      for (const o of [
        ...calls.filter((c) => c.tabId === undefined),
        ...calls.filter((c) => c.tabId === tabId),
      ]) {
        if (o.enabled !== undefined) enabled = o.enabled;
        if (o.path !== undefined) path = o.path;
      }
      return path === undefined ? { enabled } : { enabled, path };
    },
    openTab({ url, windowId = 1, active = true }) {
      const tab: Tab = { id: nextTab++, url, windowId, active: false };
      tabs.set(tab.id!, tab);
      // As Chrome: created, then switched to, then its address loads.
      for (const l of onCreated.set) l(seen(tab));
      if (active) activate(tab.id!);
      updated(tab, "loading");
      return { ...tab };
    },
    navigate(tabId, url) {
      const tab = tabs.get(tabId);
      if (!tab) throw new Error(`no tab ${tabId}`);
      tab.url = url;
      updated(tab);
    },
    closeTab(tabId) {
      const tab = tabs.get(tabId);
      if (!tab) throw new Error(`no tab ${tabId}`);
      tabs.delete(tabId);
      for (const l of onRemoved.set) l(tabId);
    },
    activate,
    webAuthFlow: (script) => void (webAuthFlow = script),
    granted,
    uninstall() {
      delete (globalThis as { chrome?: unknown }).chrome;
    },
  };
  (globalThis as { chrome?: unknown }).chrome = fake;
  return fake;
}

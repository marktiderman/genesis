"use client";

import { useMemo, useState, type ReactNode } from "react";
import { defineResource } from "@marktiderman/genesis-core";
import {
  defineView,
  resolveSiteLists,
  siteCounts,
  type SiteDefinition,
  type SiteList,
  type SiteManifest,
  type SiteVisibility,
} from "@marktiderman/genesis-core/resource-view";
import { EyeOff, FolderTree, List, Table2, Wrench } from "lucide-react";
import { fillMessage, useUiMessages } from "../../../messages";
import { Badge } from "../../ui/badge";
import { Button } from "../../ui/button";
import { ResourceView } from "../resource-view/ResourceView";
import { toggleSiteVisibility, useStoredSiteVisibility } from "./visibility";

/** A tab of Site contents. */
export type SiteContentsTab = "lists" | "defaults" | "system" | "hidden";

export interface SiteContentsProps {
  /** The generated manifest: `import site from "virtual:genesis/site"` (genesis-cli's `genesisRegistry()`). */
  manifest: SiteManifest;
  /** The app's crafted layer (`defineSite`). */
  site?: SiteDefinition | undefined;
  /**
   * An admin's choices, by list id (`true` hides). Pass it with `onVisibilityChange` to keep them
   * where the app keeps settings (a tenant setting, say). Without it they are kept in this browser.
   */
  visibility?: SiteVisibility | undefined;
  onVisibilityChange?: ((next: SiteVisibility) => void) | undefined;
  /** Whether the viewer may hide and show lists. Default true. */
  canManage?: boolean | undefined;
  /** How many rows each list holds, by list id, when the app counts them. */
  items?: Readonly<Record<string, number>> | undefined;
  /** Opens a list (its menu entry, or the app's page for a default list). Rows open nothing without it. */
  onOpen?: ((list: SiteList) => void) | undefined;
  /** In the header: Site settings, say. */
  toolbar?: ReactNode;
  /** The tab it opens on. Default `lists`. */
  defaultTab?: SiteContentsTab | undefined;
  title?: string | undefined;
  subtitle?: string | undefined;
  className?: string | undefined;
}

type Row = {
  id: string;
  title: string;
  kind: SiteList["kind"];
  feature: string;
  opensAt: string;
  table: string;
  items: number | null;
  description: string;
  visibility: "shown" | "admin" | "code";
};

const contentsResource = defineResource<Row>()({
  name: "genesis_site_contents",
  key: "id",
  labelField: "title",
  fields: [
    { name: "id", type: "string" },
    { name: "title", type: "string" },
    { name: "kind", type: "string", enumValues: ["list", "default", "system"] },
    { name: "feature", type: "string" },
    { name: "opensAt", type: "string" },
    { name: "table", type: "string" },
    { name: "items", type: "number", nullable: true },
    { name: "description", type: "string" },
    { name: "visibility", type: "string", enumValues: ["shown", "admin", "code"] },
  ],
} as never);

const ICONS = { list: List, default: Table2, system: Wrench } as const;

/**
 * Site contents: every list the app has, the way a SharePoint site shows its contents. The lists
 * come from the code (the generated manifest), named and grouped by the app (`defineSite`), and an
 * admin hides or shows each one here, a row's menu or many at once. Tabs: the app's lists, tables
 * with no view yet (each still a list, through `toDefaultView`), system tables, and what's hidden.
 *
 * ```tsx
 * import manifest from "virtual:genesis/site";
 * <SiteContents manifest={manifest} site={site} visibility={saved} onVisibilityChange={save} onOpen={(l) => navigate(l.menu?.[0]?.path ?? `/lists/${l.id}`)} />
 * ```
 *
 * Hiding is presentation: a hidden list stays in the app and its menus, and access is unchanged.
 *
 * @stability Beta
 */
export function SiteContents({
  manifest,
  site,
  visibility: controlled,
  onVisibilityChange,
  canManage = true,
  items,
  onOpen,
  toolbar,
  defaultTab = "lists",
  title,
  subtitle,
  className,
}: SiteContentsProps) {
  const m = useUiMessages().site;
  const [stored, setStored] = useStoredSiteVisibility();
  const visibility = controlled ?? stored;
  const setVisibility = (next: SiteVisibility) => {
    if (onVisibilityChange) onVisibilityChange(next);
    if (controlled === undefined) setStored(next);
  };
  const [tab, setTab] = useState<SiteContentsTab>(defaultTab);
  // The code's own choice for each list, to tell an admin's choice from it.
  const codeHidden = useMemo(() => new Map(resolveSiteLists(manifest, site).map((l) => [l.id, l.hidden])), [manifest, site]);
  const lists = useMemo(() => resolveSiteLists(manifest, site, visibility), [manifest, site, visibility]);
  const byId = useMemo(() => new Map(lists.map((l) => [l.id, l])), [lists]);
  const counts = siteCounts(lists);

  const view = useMemo(
    () =>
      defineView(contentsResource as never, {
        copy: { title: title ?? m.contents, noun: "list" },
        fields: {
          title: { label: m.name },
          kind: { label: m.kind, labels: { list: m.kindList, default: m.kindDefault, system: m.kindSystem }, tones: { list: "success", default: "info", system: "muted" } },
          feature: { label: m.feature },
          opensAt: { label: m.opensAt },
          table: { label: m.table },
          items: { label: m.items },
          description: { label: m.about },
          visibility: { label: m.visibility, labels: { shown: m.shown, admin: m.hiddenByAdmin, code: m.hiddenByCode }, tones: { shown: "success", admin: "warning", code: "muted" } },
        },
        columns: {
          default: [
            "title",
            ...(tab === "hidden" ? ["visibility"] : []),
            ...(tab === "lists" || tab === "hidden" ? ["kind"] : []),
            "feature",
            ...(tab === "lists" ? ["opensAt"] : ["table"]),
            ...(items ? ["items"] : []),
          ],
        },
        form: [],
        actions: canManage
          ? [
              { name: "hide", label: m.hide, icon: "eye-off", can: (row: Row) => (row.visibility === "shown" ? true : m.alreadyHidden), bulk: { label: m.hideMany } },
              { name: "show", label: m.show, icon: "eye", can: (row: Row) => (row.visibility !== "shown" ? true : m.alreadyShown), bulk: { label: m.showMany } },
            ]
          : [],
      } as never),
    [m, tab, items, canManage, title],
  );

  const shown = lists.filter((l) =>
    tab === "hidden" ? l.hidden && l.kind !== "system" : tab === "system" ? l.kind === "system" : !l.hidden && l.kind === (tab === "lists" ? "list" : "default"),
  );
  const rows: Row[] = shown.map((l) => ({
    id: l.id,
    title: l.title,
    kind: l.kind,
    feature: l.feature?.title ?? "",
    opensAt: l.menu?.[0]?.path ?? l.routes?.[0] ?? "",
    table: l.table ?? "",
    items: items?.[l.id] ?? null,
    description: l.description ?? "",
    visibility: !l.hidden ? "shown" : l.visibilityBy === "admin" ? "admin" : "code",
  }));

  const act = (name: string, row: Record<string, unknown>) => {
    const list = byId.get(String(row.id));
    if (!list || (name !== "hide" && name !== "show")) return;
    setVisibility(toggleSiteVisibility(visibility, list, name === "hide", codeHidden.get(list.id) ?? false));
  };

  const tabs: { id: SiteContentsTab; label: string; count: number }[] = [
    { id: "lists", label: m.lists, count: counts.lists },
    { id: "defaults", label: m.defaults, count: counts.defaults },
    { id: "system", label: m.system, count: counts.system },
    { id: "hidden", label: m.hidden, count: counts.hidden },
  ];
  const tabBar = (
    <div data-slot="site-contents-tabs" className="flex w-fit max-w-full items-center overflow-x-auto rounded-lg border" role="group" aria-label={m.contents}>
      {tabs.map((t) => (
        <Button
          key={t.id}
          type="button"
          variant={t.id === tab ? "default" : "ghost"}
          size="sm"
          className="h-8 gap-1.5 rounded-none"
          aria-pressed={t.id === tab}
          onClick={() => setTab(t.id)}
          testID={`site-contents-tab-${t.id}`}
        >
          {t.id === "hidden" ? <EyeOff className="h-3.5 w-3.5" aria-hidden /> : null}
          {t.label}
          <span className="text-[10px] tabular-nums opacity-70">{t.count.toLocaleString()}</span>
        </Button>
      ))}
    </div>
  );

  return (
    <ResourceView
      view={view as never}
      rows={rows as never}
      title={title ?? m.contents}
      subtitle={subtitle ?? fillMessage(m.contentsAbout, { lists: counts.lists, defaults: counts.defaults, system: counts.system })}
      icon={FolderTree}
      mode="table"
      export={false}
      rowActions={canManage}
      refusals="hide"
      onAction={act}
      emptyMessage={m.empty}
      // The tabs sit where a view's segments do; the filter row shows for them.
      filterSlot={<span hidden />}
      slotProps={{ filters: { leading: tabBar } }}
      cells={{
        title: (row: Row) => {
          const list = byId.get(row.id);
          const Icon = ICONS[row.kind];
          return (
            <span className="flex min-w-0 items-center gap-2" title={row.description || undefined}>
              <Icon className={row.kind === "list" ? "h-4 w-4 shrink-0 text-primary" : "h-4 w-4 shrink-0 text-muted-foreground"} aria-hidden />
              {onOpen && list ? (
                <Button variant="link" className="h-auto truncate p-0 font-medium" onClick={() => onOpen(list)} testID={`site-contents-open-${row.id}`}>
                  {row.title}
                </Button>
              ) : (
                <span className="truncate font-medium">{row.title}</span>
              )}
              {list?.group ? <Badge variant="outline">{list.group}</Badge> : null}
              {list?.feature?.status && list.feature.status !== "live" ? <Badge variant="secondary">{list.feature.status}</Badge> : null}
            </span>
          );
        },
        feature: (row: Row) => {
          const list = byId.get(row.id);
          if (!row.feature) return <span className="text-muted-foreground">—</span>;
          return list?.feature?.confidence === "heuristic" ? (
            <span className="text-muted-foreground" title={m.guessed}>
              {row.feature}?
            </span>
          ) : (
            row.feature
          );
        },
        opensAt: (row: Row) => (row.opensAt ? <code className="text-xs text-muted-foreground">{row.opensAt}</code> : <span className="text-muted-foreground">—</span>),
        table: (row: Row) => (row.table ? <code className="text-xs text-muted-foreground">{row.table}</code> : <span className="text-muted-foreground">—</span>),
        items: (row: Row) => <span className="tabular-nums">{row.items ?? "—"}</span>,
      }}
      detail="none"
      toolbar={toolbar}
      {...(className ? { className } : {})}
    />
  );
}

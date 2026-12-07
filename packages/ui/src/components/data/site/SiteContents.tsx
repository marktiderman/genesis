"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { defineResource } from "@marktiderman/genesis-core";
import {
  defineView,
  listHiddenChange,
  resolveSiteLists,
  siteCounts,
  type SiteDefinition,
  type SiteList,
  type SiteManifest,
} from "@marktiderman/genesis-core/resource-view";
import { EyeOff, FolderTree, List, Table2, Wrench } from "lucide-react";
import { fillMessage, useUiMessages } from "../../../messages";
import { Badge } from "../../ui/badge";
import { Button } from "../../ui/button";
import { ResourceView } from "../resource-view/ResourceView";
import { Chip } from "../../resource/chip";
import { Switch } from "../../ui/switch";

/** A tab of Site contents: what's on, or what's off. */
export type SiteContentsTab = "active" | "hidden";

export interface SiteContentsProps {
  /** The generated manifest: `import manifest from "virtual:genesis/site"` (genesis-cli's `genesisRegistry()`). */
  manifest: SiteManifest;
  /** The crafted layer: genesis.config.json's `site` (`import { siteDefinition } from "virtual:genesis/site"`). */
  site?: SiteDefinition | undefined;
  /**
   * Saves switches: list id to `true` (off), `false` (on) or `null` (back to its default). The
   * virtual module's `setListsHidden` in `vite dev`; without it (a build) the switches are read-only.
   * Pass the new `site` back in once it resolves.
   */
  onHiddenChange?: ((changes: Record<string, boolean | null>) => unknown) | null | undefined;
  /** How many rows each list holds, by list id, when the app counts them. */
  items?: Readonly<Record<string, number>> | undefined;
  /** Opens a list (its menu entry, or the app's page for a default list). Rows open nothing without it. */
  onOpen?: ((list: SiteList) => void) | undefined;
  /** In the header: Site settings, say. */
  toolbar?: ReactNode;
  /** The tab it opens on. Default `active`. */
  defaultTab?: SiteContentsTab | undefined;
  title?: string | undefined;
  subtitle?: string | undefined;
  className?: string | undefined;
}

type Row = {
  id: string;
  title: string;
  on: boolean;
  kind: SiteList["kind"];
  feature: string;
  opensAt: string;
  table: string;
  items: number | null;
  description: string;
};

const contentsResource = defineResource<Row>()({
  name: "genesis_site_contents",
  key: "id",
  labelField: "title",
  fields: [
    { name: "id", type: "string" },
    { name: "title", type: "string" },
    { name: "on", type: "boolean" },
    { name: "kind", type: "string", enumValues: ["list", "default", "system"] },
    { name: "feature", type: "string" },
    { name: "opensAt", type: "string" },
    { name: "table", type: "string" },
    { name: "items", type: "number", nullable: true },
    { name: "description", type: "string" },
  ],
} as never);

const ICONS = { list: List, default: Table2, system: Wrench } as const;
type KindFilter = "all" | SiteList["kind"];

/**
 * Site contents: every list the app has, the way a SharePoint site shows its contents. The lists
 * come from the code (the generated manifest); the crafted layer (genesis.config.json's `site`)
 * names, groups and turns them on and off. Active shows what's on, Hidden what's off (system tables
 * start there); a switch on each row, or many rows at once, moves a list between them and saves to
 * the crafted layer.
 *
 * ```tsx
 * import manifest, { siteDefinition, setListsHidden } from "virtual:genesis/site";
 * <SiteContents manifest={manifest} site={site} onHiddenChange={setListsHidden && (async (c) => setSite(await setListsHidden(c)))} />
 * ```
 *
 * Off is presentation: a hidden list stays in the app and its menus, and access is unchanged.
 *
 * @stability Beta
 */
export function SiteContents({ manifest, site, onHiddenChange, items, onOpen, toolbar, defaultTab = "active", title, subtitle, className }: SiteContentsProps) {
  const m = useUiMessages().site;
  const canManage = !!onHiddenChange;
  const [tab, setTab] = useState<SiteContentsTab>(defaultTab);
  const [kindFilter, setKindFilter] = useState<KindFilter>("all");
  // Switches already flipped, shown at once while the save runs; the new `site` replaces them.
  const [pending, setPending] = useState<Readonly<Record<string, boolean>>>({});
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setPending({}), [site]);
  const resolved = useMemo(() => resolveSiteLists(manifest, site), [manifest, site]);
  const lists = useMemo(() => resolved.map((l) => (l.id in pending ? { ...l, hidden: pending[l.id]! } : l)), [resolved, pending]);
  const byId = useMemo(() => new Map(lists.map((l) => [l.id, l])), [lists]);
  const counts = siteCounts(lists);

  const setHidden = async (targets: readonly SiteList[], hidden: boolean) => {
    if (!onHiddenChange || !targets.length) return;
    const changes = Object.fromEntries(targets.map((l) => [l.id, listHiddenChange(l, hidden)]));
    setPending((p) => ({ ...p, ...Object.fromEntries(targets.map((l) => [l.id, hidden])) }));
    setError(null);
    try {
      await onHiddenChange(changes);
    } catch (err) {
      setPending((p) => Object.fromEntries(Object.entries(p).filter(([id]) => !(id in changes))));
      setError(fillMessage(m.saveFailed, { error: (err as Error).message }));
    }
  };

  const view = useMemo(
    () =>
      defineView(contentsResource as never, {
        copy: { title: title ?? m.contents, noun: "list" },
        fields: {
          title: { label: m.name },
          on: { label: m.on },
          kind: { label: m.kind, labels: { list: m.kindList, default: m.kindDefault, system: m.kindSystem }, tones: { list: "success", default: "info", system: "muted" } },
          feature: { label: m.feature },
          opensAt: { label: m.opensAt },
          table: { label: m.table },
          items: { label: m.items },
          description: { label: m.about },
        },
        columns: { default: ["on", "title", "kind", "feature", "opensAt", ...(items ? ["items"] : [])] },
        form: [],
        actions: canManage
          ? [
              { name: "hide", label: m.hide, icon: "eye-off", can: (row: Row) => (row.on ? true : m.alreadyHidden), bulk: { label: m.hideMany } },
              { name: "show", label: m.show, icon: "eye", can: (row: Row) => (!row.on ? true : m.alreadyShown), bulk: { label: m.showMany } },
            ]
          : [],
      } as never),
    [m, items, canManage, title],
  );

  const shown = lists.filter((l) => (tab === "hidden" ? l.hidden : !l.hidden) && (kindFilter === "all" || l.kind === kindFilter));
  const rows: Row[] = shown.map((l) => ({
    id: l.id,
    title: l.title,
    on: !l.hidden,
    kind: l.kind,
    feature: l.feature?.title ?? "",
    opensAt: l.menu?.[0]?.path ?? l.routes?.[0] ?? (l.table ? l.table : ""),
    table: l.table ?? "",
    items: items?.[l.id] ?? null,
    description: l.description ?? "",
  }));

  const act = async (name: string, row: Record<string, unknown> | readonly Record<string, unknown>[]) => {
    if (name !== "hide" && name !== "show") return;
    const targets = (Array.isArray(row) ? row : [row]).map((r) => byId.get(String((r as Row).id))).filter((l): l is SiteList => !!l);
    await setHidden(targets, name === "hide");
  };

  const inTab = lists.filter((l) => (tab === "hidden" ? l.hidden : !l.hidden));
  const kinds: { id: KindFilter; label: string; count: number }[] = [
    { id: "all", label: m.allKinds, count: inTab.length },
    { id: "list", label: m.lists, count: inTab.filter((l) => l.kind === "list").length },
    { id: "default", label: m.defaults, count: inTab.filter((l) => l.kind === "default").length },
    { id: "system", label: m.system, count: inTab.filter((l) => l.kind === "system").length },
  ];
  const tabs: { id: SiteContentsTab; label: string; count: number }[] = [
    { id: "active", label: m.active, count: counts.active },
    { id: "hidden", label: m.hidden, count: counts.hidden },
  ];
  const tabBar = (
    <div className="flex flex-wrap items-center gap-2">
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
      <div data-slot="site-contents-kinds" className="flex flex-wrap items-center gap-1" role="group" aria-label={m.kind}>
        {kinds.map((k) => (
          <Chip key={k.id} tone={k.id === kindFilter ? "info" : "muted"} selected={k.id === kindFilter} onSelectedChange={() => setKindFilter(k.id)} testID={`site-contents-kind-${k.id}`}>
            {k.label} <span className="tabular-nums opacity-70">{k.count.toLocaleString()}</span>
          </Chip>
        ))}
      </div>
      {error ? (
        <span role="alert" className="text-sm text-destructive">
          {error}
        </span>
      ) : null}
    </div>
  );

  return (
    <ResourceView
      view={view as never}
      rows={rows as never}
      title={title ?? m.contents}
      subtitle={subtitle ?? `${fillMessage(m.contentsAbout, { active: counts.active, hidden: counts.hidden })}${canManage ? "" : ` ${m.readOnly}`}`}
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
        on: (row: Row) => {
          const list = byId.get(row.id);
          return (
            <span className="flex items-center" onClick={(e) => e.stopPropagation()}>
              <Switch
                checked={row.on}
                disabled={!canManage || !list}
                aria-label={fillMessage(m.switchLabel, { title: row.title })}
                onCheckedChange={(on) => list && void setHidden([list], !on)}
                data-testid={`site-contents-switch-${row.id}`}
              />
            </span>
          );
        },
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
              {list && list.hidden !== list.hiddenByDefault ? null : list?.hiddenByDefault ? (
                <span className="text-xs text-muted-foreground">{m.offByDefault}</span>
              ) : null}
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

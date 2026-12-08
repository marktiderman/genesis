"use client";

import { useMemo, useState, type ReactNode } from "react";
import { defineResource } from "@marktiderman/genesis-core";
import {
  defineView,
  EMPTY_SITE_MANIFEST,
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

/** Which lists the visibility editor shows: every one, what's shown, or what's hidden. */
export type SiteContentsTab = "all" | "active" | "hidden";

export interface SiteContentsProps {
  /** The generated manifest, from `useSite()` (genesis-cli's `virtual:genesis/site`); `null` while it loads. */
  manifest: SiteManifest | null;
  /** Why the site didn't load (`useSite().error`), shown in place of the lists. */
  error?: string | null | undefined;
  /** The crafted layer: genesis.config.json's `site` (`import { siteDefinition } from "virtual:genesis/site"`). */
  site?: SiteDefinition | undefined;
  /**
   * Saves the visibility editor: list id to `true` (hidden), `false` (shown) or `null` (back to its
   * default), every change in one call. The virtual module's `setListsHidden` in `vite dev`; without
   * it (a build) there is no Edit visibility. Pass the new `site` back in once it resolves.
   */
  onHiddenChange?: ((changes: Record<string, boolean | null>) => unknown) | null | undefined;
  /** How many rows each list holds, by list id, when the app counts them. */
  items?: Readonly<Record<string, number>> | undefined;
  /** Opens a list (its menu entry, or the app's page for a default list). Rows open nothing without it. */
  onOpen?: ((list: SiteList) => void) | undefined;
  /** In the header: Site settings, say. */
  toolbar?: ReactNode;
  /** Open in the visibility editor (Site settings' "See hidden lists"), on this tab. */
  defaultEditing?: SiteContentsTab | boolean | undefined;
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
 * names, groups and shows or hides them. It shows the lists that are shown, and nothing to change;
 * Edit visibility opens an editor over every list, shown and hidden (system tables start hidden),
 * with a switch on each and many at once, saved together.
 *
 * ```tsx
 * const { manifest, site, save, error } = useSite(); // createSiteStore(loadSite, setListsHidden)
 * <SiteContents manifest={manifest} error={error} site={site} onHiddenChange={save} onOpen={(list) => navigate(`/site-contents/${list.id}`)} />
 * ```
 *
 * Hidden is presentation: a hidden list stays in the app and its menus, and access is unchanged.
 *
 * @stability Beta
 */
export function SiteContents({ manifest: loaded, error: loadError, site, onHiddenChange, items, onOpen, toolbar, defaultEditing, title, subtitle, className }: SiteContentsProps) {
  const manifest = loaded ?? EMPTY_SITE_MANIFEST;
  const m = useUiMessages().site;
  const canManage = !!onHiddenChange;
  const [editing, setEditing] = useState(canManage && !!defaultEditing);
  const [tab, setTab] = useState<SiteContentsTab>(typeof defaultEditing === "string" ? defaultEditing : "all");
  const [kindFilter, setKindFilter] = useState<KindFilter>("all");
  // The editor's unsaved choices: list id to hidden.
  const [draft, setDraft] = useState<Readonly<Record<string, boolean>>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const resolved = useMemo(() => resolveSiteLists(manifest, site), [manifest, site]);
  const saved = useMemo(() => new Map(resolved.map((l) => [l.id, l])), [resolved]);
  const lists = useMemo(() => (editing ? resolved.map((l) => (l.id in draft ? { ...l, hidden: draft[l.id]! } : l)) : resolved), [resolved, draft, editing]);
  const byId = useMemo(() => new Map(lists.map((l) => [l.id, l])), [lists]);
  const counts = siteCounts(lists);
  const changed = Object.entries(draft).filter(([id, hidden]) => saved.get(id)?.hidden !== hidden);

  const stage = (targets: readonly SiteList[], hidden: boolean) => setDraft((d) => ({ ...d, ...Object.fromEntries(targets.map((l) => [l.id, hidden])) }));
  const startEditing = () => {
    setDraft({});
    setError(null);
    setTab("all");
    setEditing(true);
  };
  const cancel = () => {
    setDraft({});
    setError(null);
    setEditing(false);
  };
  const save = async () => {
    if (!onHiddenChange) return;
    if (!changed.length) return cancel();
    setSaving(true);
    setError(null);
    try {
      await onHiddenChange(Object.fromEntries(changed.map(([id, hidden]) => [id, listHiddenChange(saved.get(id)!, hidden)])));
      cancel();
    } catch (err) {
      setError(fillMessage(m.saveFailed, { error: (err as Error).message }));
    } finally {
      setSaving(false);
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
        columns: { default: [...(editing ? ["on"] : []), "title", "kind", "feature", "opensAt", ...(items ? ["items"] : [])] },
        form: [],
        actions: editing
          ? [
              { name: "hide", label: m.hide, icon: "eye-off", can: (row: Row) => (row.on ? true : m.alreadyHidden), bulk: { label: m.hideMany } },
              { name: "show", label: m.show, icon: "eye", can: (row: Row) => (!row.on ? true : m.alreadyShown), bulk: { label: m.showMany } },
            ]
          : [],
      } as never),
    [m, items, editing, title],
  );

  // The editor's tabs go by what's saved, so a row switched there stays put until Save.
  const savedHidden = (l: SiteList) => saved.get(l.id)?.hidden ?? l.hidden;
  const inTab = lists.filter((l) => (!editing ? !l.hidden : tab === "all" ? true : tab === "hidden" ? savedHidden(l) : !savedHidden(l)));
  const shown = inTab.filter((l) => kindFilter === "all" || l.kind === kindFilter);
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
    stage(targets, name === "hide");
  };

  const kinds: { id: KindFilter; label: string; count: number }[] = [
    { id: "all", label: m.allKinds, count: inTab.length },
    { id: "list", label: m.lists, count: inTab.filter((l) => l.kind === "list").length },
    { id: "default", label: m.defaults, count: inTab.filter((l) => l.kind === "default").length },
    { id: "system", label: m.system, count: inTab.filter((l) => l.kind === "system").length },
  ];
  const tabs: { id: SiteContentsTab; label: string; count: number }[] = [
    { id: "all", label: m.allLists, count: lists.length },
    { id: "active", label: m.active, count: lists.filter((l) => !savedHidden(l)).length },
    { id: "hidden", label: m.hidden, count: lists.filter(savedHidden).length },
  ];
  const tabBar = (
    <div className="flex flex-wrap items-center gap-2">
      {editing ? (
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
      ) : null}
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
      subtitle={
        editing
          ? fillMessage(changed.length === 1 ? m.editingAboutOne : m.editingAbout, { changes: changed.length })
          : (subtitle ?? `${fillMessage(m.contentsAbout, { active: counts.active, hidden: counts.hidden })}${canManage ? "" : ` ${m.readOnly}`}`)
      }
      icon={FolderTree}
      mode="table"
      export={false}
      rowActions={editing}
      refusals="hide"
      onAction={act}
      emptyMessage={loadError ?? (loaded ? m.empty : m.loading)}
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
                disabled={!list || saving}
                aria-label={fillMessage(m.switchLabel, { title: row.title })}
                onCheckedChange={(on) => list && stage([list], !on)}
                data-testid={`site-contents-switch-${row.id}`}
              />
            </span>
          );
        },
        title: (row: Row) => {
          const list = byId.get(row.id);
          const Icon = ICONS[row.kind];
          return (
            <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1" title={row.description || undefined}>
              <Icon className={row.kind === "list" ? "h-4 w-4 shrink-0 text-primary" : "h-4 w-4 shrink-0 text-muted-foreground"} aria-hidden />
              {onOpen && list ? (
                <Button variant="link" className="h-auto max-w-full truncate p-0 font-medium" onClick={() => onOpen(list)} testID={`site-contents-open-${row.id}`}>
                  {row.title}
                </Button>
              ) : (
                <span className="truncate font-medium">{row.title}</span>
              )}
              {list?.group ? <Badge variant="outline">{list.group}</Badge> : null}
              {editing && list?.hiddenByDefault && list.hidden ? <span className="text-xs text-muted-foreground">{m.offByDefault}</span> : null}
              {editing && list && list.hidden !== saved.get(list.id)?.hidden ? <Badge variant="secondary">{m.unsaved}</Badge> : null}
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
      toolbar={
        editing ? (
          <span className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={cancel} disabled={saving} testID="site-contents-cancel">
              {m.cancel}
            </Button>
            <Button size="sm" onClick={() => void save()} disabled={saving} testID="site-contents-save">
              {saving ? m.saving : m.save}
            </Button>
          </span>
        ) : (
          <span className="flex items-center gap-2">
            {canManage ? (
              <Button variant="outline" size="sm" onClick={startEditing} testID="site-contents-edit-visibility">
                <EyeOff className="mr-2 h-4 w-4" aria-hidden />
                {m.editVisibility}
              </Button>
            ) : null}
            {toolbar}
          </span>
        )
      }
      {...(className ? { className } : {})}
    />
  );
}
